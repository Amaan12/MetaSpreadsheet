import type { CellDropdownConfig, CellStyle, SelectionRange, SheetTab } from '../types/sheet';
import { makeCellKey, normalizeSelection } from './coords';

export interface ClipboardCellItem {
  title?: string;
  raw: string;
  style?: CellStyle;
  dropdown?: CellDropdownConfig;
  subSheetNodeId?: string;
}

export interface InternalClipboardPayload {
  tsv: string;
  cells: ClipboardCellItem[][];
  isCut: boolean;
  sourceNodeId: string;
  sourceTabId: string;
  sourceRange: {
    minRow: number;
    maxRow: number;
    minCol: number;
    maxCol: number;
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function serializeRangeToClipboard(
  tab: SheetTab,
  nodeId: string,
  selection: SelectionRange,
  isCut: boolean
): { tsv: string; html: string; payload: InternalClipboardPayload } {
  const norm = normalizeSelection(selection);
  const tsvLines: string[] = [];
  const htmlRows: string[] = [];
  const cells: ClipboardCellItem[][] = [];

  for (let r = norm.minRow; r <= norm.maxRow; r++) {
    const tsvRow: string[] = [];
    const htmlCells: string[] = [];
    const cellRow: ClipboardCellItem[] = [];

    for (let c = norm.minCol; c <= norm.maxCol; c++) {
      const cell = tab.cells[makeCellKey(r, c)];
      const title = cell?.title;
      const body = cell?.raw ?? '';
      const raw = title ? (body ? `${title}\n${body}` : title) : body;
      const style = cell?.style;

      cellRow.push({
        title,
        raw: body,
        style: style ? JSON.parse(JSON.stringify(style)) : undefined,
        dropdown: cell?.dropdown ? JSON.parse(JSON.stringify(cell.dropdown)) : undefined,
        subSheetNodeId: cell?.subSheetNodeId,
      });

      const needsQuote = raw.includes('\n') || raw.includes('\r') || raw.includes('\t') || raw.includes('"');
      tsvRow.push(needsQuote ? `"${raw.replace(/"/g, '""')}"` : raw);

      const cssParts: string[] = [];
      if (style?.bold) cssParts.push('font-weight:bold');
      if (style?.italic) cssParts.push('font-style:italic');
      if (style?.color) cssParts.push(`color:${style.color}`);
      if (style?.bg) cssParts.push(`background-color:${style.bg}`);
      const styleAttr = cssParts.length ? ` style="${cssParts.join(';')}"` : '';
      const htmlBody = escapeHtml(raw).replace(/\r?\n/g, '<br>');
      htmlCells.push(`<td${styleAttr}>${htmlBody}</td>`);
    }

    cells.push(cellRow);
    tsvLines.push(tsvRow.join('\t'));
    htmlRows.push(`<tr>${htmlCells.join('')}</tr>`);
  }

  const tsv = tsvLines.join('\n');
  const html = `<table><tbody>${htmlRows.join('')}</tbody></table>`;

  return {
    tsv,
    html,
    payload: {
      tsv,
      cells,
      isCut,
      sourceNodeId: nodeId,
      sourceTabId: tab.id,
      sourceRange: norm,
    },
  };
}

export function parseTsv(tsv: string): string[][] {
  if (!tsv) return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < tsv.length; i++) {
    const ch = tsv[i];
    if (inQuotes) {
      if (ch === '"' && tsv[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === '\t') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && tsv[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '' || rows.length === 0) {
    rows.push(row);
  }
  return rows;
}

export function parseHtmlTableToMatrix(html: string): string[][] | null {
  if (!html || typeof DOMParser === 'undefined' || !html.includes('<tr')) return null;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const trs = Array.from(doc.querySelectorAll('table tr'));
    if (trs.length === 0) return null;

    const matrix: string[][] = [];
    for (const tr of trs) {
      const tds = Array.from(tr.querySelectorAll('td, th'));
      if (tds.length === 0) continue;
      const row: string[] = [];
      for (const td of tds) {
        const clone = td.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
        clone.querySelectorAll('p, div, li').forEach((el, idx) => {
          if (idx > 0 && el.previousSibling) {
            el.before('\n');
          }
        });
        row.push((clone.textContent || '').replace(/\u00A0/g, ' '));
      }
      matrix.push(row);
    }
    return matrix.length > 0 ? matrix : null;
  } catch {
    return null;
  }
}
