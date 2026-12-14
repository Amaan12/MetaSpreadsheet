import type { CellData, MergeRange } from '../types/sheet';
import { findMergeAt, makeCellKey, parseCellKey } from './coords';

export interface CellOverflowBounds {
  overflowLeftPx: number;
  overflowRightPx: number;
}

const DEFAULT_OVERFLOW_BOUNDS: CellOverflowBounds = {
  overflowLeftPx: 0,
  overflowRightPx: 0,
};

/**
 * Determines whether a cell has visible content (title, note preview/badge,
 * dropdown chip, or non-empty sub-sheet) that blocks adjacent overflowing text.
 * Background fill or borders alone do not block overflow (matching Google Sheets).
 */
export function isCellContentNonEmpty(
  cell: CellData | undefined,
  hasVisibleSubSheet: (subSheetNodeId?: string) => boolean
): boolean {
  if (!cell) return false;
  if ((cell.title ?? '') !== '') return true;
  if (cell.raw.trim() !== '') return true;
  if (cell.dropdown && cell.dropdown.options.length > 0) return true;
  if (cell.subSheetNodeId && hasVisibleSubSheet(cell.subSheetNodeId)) return true;
  return false;
}

/**
 * Precomputes how many pixels each non-empty `overflow`-wrapped cell may extend
 * leftward and rightward before hitting the edge of the first non-empty neighbor
 * cell (or the sheet edge).
 */
export function computeSheetOverflowBounds({
  cells,
  merges,
  colCount,
  colWidths,
  colLefts,
  totalColsWidth,
  hasVisibleSubSheet,
}: {
  cells: Record<string, CellData>;
  merges: MergeRange[];
  colCount: number;
  colWidths: number[];
  colLefts: number[];
  totalColsWidth: number;
  hasVisibleSubSheet: (subSheetNodeId?: string) => boolean;
}): Record<string, CellOverflowBounds> {
  const result: Record<string, CellOverflowBounds> = {};
  if (colCount <= 0) return result;

  // Row -> set of blocked column indices (expanded across merged rectangles)
  const blockedColsByRow = new Map<number, Set<number>>();
  const markBlocked = (r: number, c: number) => {
    let rowSet = blockedColsByRow.get(r);
    if (!rowSet) {
      rowSet = new Set<number>();
      blockedColsByRow.set(r, rowSet);
    }
    rowSet.add(c);
  };

  const overflowCandidates: Array<{
    key: string;
    startRow: number;
    endRow: number;
    startCol: number;
    endCol: number;
  }> = [];

  for (const [key, cell] of Object.entries(cells)) {
    if (!isCellContentNonEmpty(cell, hasVisibleSubSheet)) continue;
    const { row, col } = parseCellKey(key);
    if (row < 0 || col < 0 || col >= colCount) continue;

    const merge = findMergeAt(merges, row, col);
    if (merge && (merge.startRow !== row || merge.startCol !== col)) {
      // Only the origin cell of a merge renders and owns the merged region's content
      continue;
    }

    const startRow = merge ? merge.startRow : row;
    const endRow = merge ? merge.endRow : row;
    const startCol = merge ? merge.startCol : col;
    const endCol = merge ? Math.min(colCount - 1, merge.endCol) : col;

    for (let rr = startRow; rr <= endRow; rr++) {
      for (let cc = startCol; cc <= endCol; cc++) {
        markBlocked(rr, cc);
      }
    }

    const wrapMode = cell.style?.wrap || 'overflow';
    const hasDropdown = Boolean(cell.dropdown && cell.dropdown.options.length > 0);
    if (wrapMode === 'overflow' && !hasDropdown) {
      overflowCandidates.push({ key, startRow, endRow, startCol, endCol });
    }
  }

  for (const cand of overflowCandidates) {
    const { key, startRow, endRow, startCol, endCol } = cand;
    const cellLeftX = colLefts[startCol] ?? 0;
    const cellRightX = (colLefts[endCol] ?? 0) + (colWidths[endCol] ?? 0);

    let leftBoundaryX = 0;
    for (let c = startCol - 1; c >= 0; c--) {
      let blocked = false;
      for (let rr = startRow; rr <= endRow; rr++) {
        if (blockedColsByRow.get(rr)?.has(c)) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        leftBoundaryX = (colLefts[c] ?? 0) + (colWidths[c] ?? 0);
        break;
      }
    }

    let rightBoundaryX = totalColsWidth;
    for (let c = endCol + 1; c < colCount; c++) {
      let blocked = false;
      for (let rr = startRow; rr <= endRow; rr++) {
        if (blockedColsByRow.get(rr)?.has(c)) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        rightBoundaryX = colLefts[c] ?? totalColsWidth;
        break;
      }
    }

    result[key] = {
      overflowLeftPx: Math.max(0, cellLeftX - leftBoundaryX),
      overflowRightPx: Math.max(0, rightBoundaryX - cellRightX),
    };
  }

  return result;
}

export function getOverflowBoundsForCell(
  map: Record<string, CellOverflowBounds>,
  row: number,
  col: number
): CellOverflowBounds {
  return map[makeCellKey(row, col)] ?? DEFAULT_OVERFLOW_BOUNDS;
}
