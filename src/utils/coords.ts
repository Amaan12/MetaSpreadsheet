import type { CellCoord, MergeRange, SelectionRange } from '../types/sheet';

export function colIndexToLetter(col: number): string {
  let n = col;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToColIndex(letters: string): number {
  const upper = letters.toUpperCase();
  let col = 0;
  for (let i = 0; i < upper.length; i++) {
    col = col * 26 + (upper.charCodeAt(i) - 64);
  }
  return col - 1;
}

export function makeCellKey(row: number, col: number): string {
  return `${row}:${col}`;
}

export function parseCellKey(key: string): CellCoord {
  const [r, c] = key.split(':').map(Number);
  return { row: r || 0, col: c || 0 };
}

export function formatCellRef(row: number, col: number): string {
  return `${colIndexToLetter(col)}${row + 1}`;
}

export function parseCellRef(ref: string): CellCoord | null {
  const match = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(ref.trim());
  if (!match) return null;
  const col = letterToColIndex(match[1]);
  const row = parseInt(match[2], 10) - 1;
  if (row < 0 || col < 0) return null;
  return { row, col };
}

export function normalizeSelection(sel: SelectionRange): {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
} {
  return {
    minRow: Math.min(sel.anchor.row, sel.focus.row),
    maxRow: Math.max(sel.anchor.row, sel.focus.row),
    minCol: Math.min(sel.anchor.col, sel.focus.col),
    maxCol: Math.max(sel.anchor.col, sel.focus.col),
  };
}

export function formatSelectionRef(sel: SelectionRange): string {
  const { minRow, maxRow, minCol, maxCol } = normalizeSelection(sel);
  const start = formatCellRef(minRow, minCol);
  if (minRow === maxRow && minCol === maxCol) return start;
  return `${start}:${formatCellRef(maxRow, maxCol)}`;
}

export function expandRangeRefs(startRef: string, endRef: string): CellCoord[] {
  const a = parseCellRef(startRef);
  const b = parseCellRef(endRef);
  if (!a || !b) return [];
  const minR = Math.min(a.row, b.row);
  const maxR = Math.max(a.row, b.row);
  const minC = Math.min(a.col, b.col);
  const maxC = Math.max(a.col, b.col);
  const coords: CellCoord[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      coords.push({ row: r, col: c });
    }
  }
  return coords;
}

export function findMergeAt(merges: MergeRange[], row: number, col: number): MergeRange | undefined {
  return merges.find(
    (m) => row >= m.startRow && row <= m.endRow && col >= m.startCol && col <= m.endCol
  );
}

export function getFirstLinePreview(raw: string, maxLen = 40): string {
  const clean = raw
    .split(/\r?\n/)[0]
    .replace(/^#+\s*/, '')
    .replace(/^[-*]\s*\[[ xX]\]\s*/, '')
    .replace(/^[-*]\s+/, '')
    .trim();
  if (!clean) return '';
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}
