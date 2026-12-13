import type { CellStyle, SheetNode, SheetTab } from '../types/sheet';
import { expandRangeRefs, makeCellKey, parseCellRef } from '../utils/coords';
import { countCheckboxesInRaw } from '../utils/markdown';

export type EvalPrimitive = number | string | boolean;

export interface FormulaContext {
  nodes: Record<string, SheetNode>;
  nodeId: string;
  tabId: string;
  currentCellKey: string;
  visited?: Set<string>;
}

interface Token {
  type: 'number' | 'string' | 'ident' | 'op' | 'lparen' | 'rparen' | 'comma' | 'colon' | 'bang';
  value: string;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon', value: ch });
      i++;
      continue;
    }
    if (ch === '!') {
      tokens.push({ type: 'bang', value: ch });
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = '';
      i++;
      while (i < expr.length && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < expr.length) {
          i++;
        }
        str += expr[i];
        i++;
      }
      i++; // skip closing quote
      // If single-quoted followed by '!', treat as sheet name identifier
      if (quote === "'" && expr[i] === '!') {
        tokens.push({ type: 'ident', value: str });
      } else {
        tokens.push({ type: 'string', value: str });
      }
      continue;
    }

    // Two-char comparison ops
    const two = expr.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '<>' || two === '!=') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    if ('+-*/^=<>'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (/\d/.test(ch) || (ch === '.' && /\d/.test(expr[i + 1] || ''))) {
      let num = '';
      while (i < expr.length && /[\d.]/.test(expr[i])) {
        num += expr[i++];
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }

    if (/[A-Za-z_$]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[A-Za-z0-9_$.]/.test(expr[i])) {
        ident += expr[i++];
      }
      tokens.push({ type: 'ident', value: ident });
      continue;
    }

    throw new Error(`Unexpected token: ${ch}`);
  }

  return tokens;
}

function isFormulaError(v: unknown): v is string {
  return typeof v === 'string' && /^#[A-Z0-9/!?]+$/.test(v);
}

function toNumber(v: EvalPrimitive): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const trimmed = v.trim();
  if (trimmed === '') return 0;
  const cleaned = trimmed.replace(/[$,%]/g, '');
  const n = Number(cleaned);
  return Number.isNaN(n) ? NaN : n;
}

function resolveTab(node: SheetNode | undefined, tabNameOrId?: string): SheetTab | undefined {
  if (!node) return undefined;
  if (!tabNameOrId) {
    return node.tabs.find((t) => t.id === node.activeTabId) || node.tabs[0];
  }
  return (
    node.tabs.find((t) => t.name.toLowerCase() === tabNameOrId.toLowerCase()) ||
    node.tabs.find((t) => t.id === tabNameOrId)
  );
}

export function evaluateCellValue(
  ctx: FormulaContext,
  targetNodeId = ctx.nodeId,
  targetTabId = ctx.tabId,
  targetCellKey = ctx.currentCellKey
): EvalPrimitive {
  const visitKey = `${targetNodeId}|${targetTabId}|${targetCellKey}`;
  const visited = ctx.visited ? new Set(ctx.visited) : new Set<string>();
  if (visited.has(visitKey)) {
    return '#CYCLE!';
  }
  visited.add(visitKey);

  const node = ctx.nodes[targetNodeId];
  const tab = resolveTab(node, targetTabId);
  if (!tab) return '#REF!';

  const cell = tab.cells[targetCellKey];
  const sourceText = cell ? (cell.raw !== '' ? cell.raw : cell.title || '') : '';
  if (!cell || sourceText === '') return '';

  const raw = sourceText.trim();
  if (!raw.startsWith('=')) {
    const num = Number(raw);
    if (raw !== '' && !Number.isNaN(num) && !/^0\d+/.test(raw)) {
      return num;
    }
    return sourceText;
  }

  try {
    const tokens = tokenize(raw.slice(1));
    return evaluateTokens(tokens, {
      nodes: ctx.nodes,
      nodeId: targetNodeId,
      tabId: targetTabId,
      currentCellKey: targetCellKey,
      visited,
    });
  } catch {
    return '#ERROR!';
  }
}

type ArgValue = EvalPrimitive | EvalPrimitive[];

function flattenArgs(args: ArgValue[]): EvalPrimitive[] {
  const out: EvalPrimitive[] = [];
  for (const a of args) {
    if (Array.isArray(a)) out.push(...a);
    else out.push(a);
  }
  return out;
}

function getNumericArgs(args: ArgValue[]): number[] {
  const flat = flattenArgs(args);
  const nums: number[] = [];
  for (const item of flat) {
    if (item === '' || typeof item === 'boolean') continue;
    const n = typeof item === 'number' ? item : Number(String(item).trim());
    if (!Number.isNaN(n)) nums.push(n);
  }
  return nums;
}

function evaluateTokens(tokens: Token[], ctx: FormulaContext): EvalPrimitive {
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseComparison(): ArgValue {
    let left = parseAdditive();
    while (
      peek()?.type === 'op' &&
      ['=', '<>', '!=', '<', '<=', '>', '>='].includes(peek()!.value)
    ) {
      const op = consume().value;
      const right = parseAdditive();
      const l = Array.isArray(left) ? left[0] ?? '' : left;
      const r = Array.isArray(right) ? right[0] ?? '' : right;
      switch (op) {
        case '=':
          left = l === r;
          break;
        case '<>':
        case '!=':
          left = l !== r;
          break;
        case '<':
          left = toNumber(l) < toNumber(r);
          break;
        case '<=':
          left = toNumber(l) <= toNumber(r);
          break;
        case '>':
          left = toNumber(l) > toNumber(r);
          break;
        case '>=':
          left = toNumber(l) >= toNumber(r);
          break;
      }
    }
    return left;
  }

  function parseAdditive(): ArgValue {
    let left = parseMultiplicative();
    while (peek()?.type === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
      const op = consume().value;
      const right = parseMultiplicative();
      const l = Array.isArray(left) ? left[0] ?? 0 : left;
      const r = Array.isArray(right) ? right[0] ?? 0 : right;
      if (isFormulaError(l)) return l;
      if (isFormulaError(r)) return r;
      const ln = toNumber(l);
      const rn = toNumber(r);
      left = op === '+' ? ln + rn : ln - rn;
    }
    return left;
  }

  function parseMultiplicative(): ArgValue {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek()!.value === '*' || peek()!.value === '/')) {
      const op = consume().value;
      const right = parsePower();
      const l = Array.isArray(left) ? left[0] ?? 0 : left;
      const r = Array.isArray(right) ? right[0] ?? 0 : right;
      if (isFormulaError(l)) return l;
      if (isFormulaError(r)) return r;
      const ln = toNumber(l);
      const rn = toNumber(r);
      if (op === '/' && rn === 0) return '#DIV/0!';
      left = op === '*' ? ln * rn : ln / rn;
    }
    return left;
  }

  function parsePower(): ArgValue {
    let left = parseUnary();
    while (peek()?.type === 'op' && peek()!.value === '^') {
      consume();
      const right = parseUnary();
      const l = Array.isArray(left) ? left[0] ?? 0 : left;
      const r = Array.isArray(right) ? right[0] ?? 0 : right;
      if (isFormulaError(l)) return l;
      if (isFormulaError(r)) return r;
      left = Math.pow(toNumber(l), toNumber(r));
    }
    return left;
  }

  function parseUnary(): ArgValue {
    if (peek()?.type === 'op' && peek()!.value === '-') {
      consume();
      const val = parseUnary();
      const v = Array.isArray(val) ? val[0] ?? 0 : val;
      if (isFormulaError(v)) return v;
      return -toNumber(v);
    }
    if (peek()?.type === 'op' && peek()!.value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function readCellOrRange(sheetName: string | undefined, firstIdent: string): ArgValue {
    const node = ctx.nodes[ctx.nodeId];
    const targetTab = sheetName ? resolveTab(node, sheetName) : resolveTab(node, ctx.tabId);
    if (!targetTab) return '#REF!';

    if (peek()?.type === 'colon') {
      consume();
      const second = consume();
      if (!second || second.type !== 'ident') return '#REF!';
      const coords = expandRangeRefs(firstIdent, second.value);
      return coords.map((c) =>
        evaluateCellValue(ctx, ctx.nodeId, targetTab.id, makeCellKey(c.row, c.col))
      );
    }

    const coord = parseCellRef(firstIdent);
    if (!coord) return '#NAME?';
    return evaluateCellValue(ctx, ctx.nodeId, targetTab.id, makeCellKey(coord.row, coord.col));
  }

  function parsePrimary(): ArgValue {
    const tok = peek();
    if (!tok) return '';

    if (tok.type === 'number') {
      consume();
      return Number(tok.value);
    }
    if (tok.type === 'string') {
      consume();
      return tok.value;
    }
    if (tok.type === 'lparen') {
      consume();
      const val = parseComparison();
      if (peek()?.type === 'rparen') consume();
      return val;
    }

    if (tok.type === 'ident') {
      consume();
      const upper = tok.value.toUpperCase();

      if (upper === 'TRUE') return true;
      if (upper === 'FALSE') return false;

      // Cross-tab reference e.g. Sheet2!A1 or Sheet2!A1:B5
      if (peek()?.type === 'bang') {
        consume();
        const refTok = consume();
        if (!refTok || refTok.type !== 'ident') return '#REF!';
        return readCellOrRange(tok.value, refTok.value);
      }

      // Function call
      if (peek()?.type === 'lparen') {
        consume();
        const args: ArgValue[] = [];
        if (peek()?.type !== 'rparen') {
          while (pos < tokens.length) {
            args.push(parseComparison());
            if (peek()?.type === 'comma') {
              consume();
            } else {
              break;
            }
          }
        }
        if (peek()?.type === 'rparen') consume();
        return callFunction(upper, args, ctx);
      }

      return readCellOrRange(undefined, tok.value);
    }

    throw new Error('Syntax error');
  }

  const res = parseComparison();
  return Array.isArray(res) ? (res[0] ?? '') : res;
}

function getSubSheetForArgs(
  args: ArgValue[],
  ctx: FormulaContext
): { subNode: SheetNode | undefined; remainingArgs: ArgValue[] } {
  const currentNode = ctx.nodes[ctx.nodeId];
  const currentTab = resolveTab(currentNode, ctx.tabId);

  // If first arg is a cell ref string like "B2", inspect that cell's subSheet
  if (args.length > 0 && typeof args[0] === 'string' && parseCellRef(args[0])) {
    const coord = parseCellRef(args[0])!;
    const cell = currentTab?.cells[makeCellKey(coord.row, coord.col)];
    const subNode = cell?.subSheetNodeId ? ctx.nodes[cell.subSheetNodeId] : undefined;
    return { subNode, remainingArgs: args.slice(1) };
  }

  const selfCell = currentTab?.cells[ctx.currentCellKey];
  const subNode = selfCell?.subSheetNodeId ? ctx.nodes[selfCell.subSheetNodeId] : undefined;
  return { subNode, remainingArgs: args };
}

function callFunction(name: string, args: ArgValue[], ctx: FormulaContext): EvalPrimitive {
  switch (name) {
    case 'SUM': {
      const nums = getNumericArgs(args);
      return nums.reduce((acc, n) => acc + n, 0);
    }
    case 'AVERAGE':
    case 'AVG': {
      const nums = getNumericArgs(args);
      if (nums.length === 0) return '#DIV/0!';
      return nums.reduce((acc, n) => acc + n, 0) / nums.length;
    }
    case 'COUNT': {
      return getNumericArgs(args).length;
    }
    case 'COUNTA': {
      return flattenArgs(args).filter((v) => v !== '').length;
    }
    case 'MIN': {
      const nums = getNumericArgs(args);
      return nums.length ? Math.min(...nums) : 0;
    }
    case 'MAX': {
      const nums = getNumericArgs(args);
      return nums.length ? Math.max(...nums) : 0;
    }
    case 'ROUND': {
      const flat = flattenArgs(args);
      const val = toNumber(flat[0] ?? 0);
      const digits = toNumber(flat[1] ?? 0);
      const factor = Math.pow(10, digits);
      return Math.round(val * factor) / factor;
    }
    case 'ABS': {
      const flat = flattenArgs(args);
      return Math.abs(toNumber(flat[0] ?? 0));
    }
    case 'IF': {
      const cond = Array.isArray(args[0]) ? args[0][0] : args[0];
      const truthy = Boolean(cond && cond !== 'FALSE' && cond !== 0);
      const branch = truthy ? args[1] : args[2];
      return Array.isArray(branch) ? (branch[0] ?? '') : (branch ?? '');
    }
    case 'AND': {
      return flattenArgs(args).every((v) => Boolean(v && v !== 0 && v !== 'FALSE'));
    }
    case 'OR': {
      return flattenArgs(args).some((v) => Boolean(v && v !== 0 && v !== 'FALSE'));
    }
    case 'NOT': {
      const v = flattenArgs(args)[0];
      return !Boolean(v && v !== 0 && v !== 'FALSE');
    }
    case 'CONCAT':
    case 'CONCATENATE': {
      return flattenArgs(args)
        .map((v) => String(v))
        .join('');
    }
    case 'LEN': {
      const v = flattenArgs(args)[0] ?? '';
      return String(v).length;
    }
    case 'UPPER': {
      return String(flattenArgs(args)[0] ?? '').toUpperCase();
    }
    case 'LOWER': {
      return String(flattenArgs(args)[0] ?? '').toLowerCase();
    }
    case 'TRIM': {
      return String(flattenArgs(args)[0] ?? '').trim();
    }
    case 'TODAY': {
      return new Date().toISOString().slice(0, 10);
    }
    case 'NOW': {
      return new Date().toLocaleString();
    }

    // Meta-Spreadsheet Rollup Functions
    case 'SUBCOUNT': {
      const { subNode } = getSubSheetForArgs(args, ctx);
      if (!subNode) return 0;
      let count = 0;
      for (const tab of subNode.tabs) {
        for (const cell of Object.values(tab.cells)) {
          if (cell.raw.trim() !== '' || cell.subSheetNodeId) count++;
        }
      }
      return count;
    }

    case 'SUBSUM': {
      const { subNode, remainingArgs } = getSubSheetForArgs(args, ctx);
      if (!subNode) return 0;
      const rangeStr = String(remainingArgs[0] ?? '');
      const tab = subNode.tabs.find((t) => t.id === subNode.activeTabId) || subNode.tabs[0];
      if (!tab) return 0;

      if (rangeStr.includes(':')) {
        const [a, b] = rangeStr.split(':');
        const coords = expandRangeRefs(a, b);
        let sum = 0;
        for (const c of coords) {
          const val = evaluateCellValue(ctx, subNode.id, tab.id, makeCellKey(c.row, c.col));
          const n = typeof val === 'number' ? val : Number(String(val).trim());
          if (!Number.isNaN(n) && val !== '') sum += n;
        }
        return sum;
      }

      // If no range given, sum all numeric cells on active tab
      let sum = 0;
      for (const key of Object.keys(tab.cells)) {
        const val = evaluateCellValue(ctx, subNode.id, tab.id, key);
        const n = typeof val === 'number' ? val : Number(String(val).trim());
        if (!Number.isNaN(n) && val !== '') sum += n;
      }
      return sum;
    }

    case 'SUBTASKS': {
      const { subNode } = getSubSheetForArgs(args, ctx);
      if (!subNode) return '0/0';
      let done = 0;
      let total = 0;
      for (const tab of subNode.tabs) {
        for (const cell of Object.values(tab.cells)) {
          const stats = countCheckboxesInRaw(cell.raw);
          done += stats.done;
          total += stats.total;
        }
      }
      return `${done}/${total}`;
    }

    case 'SUBSHEETS': {
      const { subNode } = getSubSheetForArgs(args, ctx);
      if (!subNode) return 0;
      let count = 0;
      for (const tab of subNode.tabs) {
        for (const cell of Object.values(tab.cells)) {
          if (cell.subSheetNodeId) count++;
        }
      }
      return count;
    }

    default:
      return '#NAME?';
  }
}

export function formatEvaluatedValue(value: EvalPrimitive, style?: CellStyle): string {
  if (value === '') return '';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'string') return value;

  const fmt = style?.numberFormat || 'auto';
  const decimals = style?.decimals;

  if (fmt === 'currency') {
    const d = decimals ?? 2;
    return value.toLocaleString(undefined, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }

  if (fmt === 'percent') {
    const d = decimals ?? 0;
    return `${(value * 100).toFixed(d)}%`;
  }

  if (fmt === 'number' || decimals !== undefined) {
    const d = decimals ?? 2;
    return value.toLocaleString(undefined, {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }

  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
}
