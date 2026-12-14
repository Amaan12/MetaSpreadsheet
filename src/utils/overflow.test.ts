import { describe, expect, it } from 'vitest';
import type { CellData } from '../types/sheet';
import { computeSheetOverflowBounds, isCellContentNonEmpty } from './overflow';

const mkCell = (overrides: Partial<CellData> = {}): CellData => ({
  raw: '',
  updatedAt: 1,
  ...overrides,
});

const neverSubSheet = () => false;

describe('overflow bounds computation', () => {
  const colWidths = [100, 120, 80, 100];
  const colLefts = [0, 100, 220, 300];
  const totalColsWidth = 400;

  it('clips right overflow at the edge of the first non-empty neighbor cell', () => {
    const cells: Record<string, CellData> = {
      '0:0': mkCell({ title: 'Very long text in A1' }),
      '0:2': mkCell({ title: 'Stop in C1' }),
    };

    const bounds = computeSheetOverflowBounds({
      cells,
      merges: [],
      colCount: 4,
      colWidths,
      colLefts,
      totalColsWidth,
      hasVisibleSubSheet: neverSubSheet,
    });

    // A1 spans col 0 (width 100), B1 (col 1, width 120) is empty, C1 blocks at x=220
    expect(bounds['0:0']).toEqual({
      overflowLeftPx: 0,
      overflowRightPx: 120,
    });
    // C1 has B1 empty on the left (120px) and D1 empty on the right (100px)
    expect(bounds['0:2']).toEqual({
      overflowLeftPx: 120,
      overflowRightPx: 100,
    });
  });

  it('gives zero overflow toward an immediate non-empty neighbor', () => {
    const cells: Record<string, CellData> = {
      '0:0': mkCell({ title: 'A1' }),
      '0:1': mkCell({ title: 'B1' }),
    };

    const bounds = computeSheetOverflowBounds({
      cells,
      merges: [],
      colCount: 4,
      colWidths,
      colLefts,
      totalColsWidth,
      hasVisibleSubSheet: neverSubSheet,
    });

    expect(bounds['0:0']).toEqual({ overflowLeftPx: 0, overflowRightPx: 0 });
    expect(bounds['0:1']).toEqual({ overflowLeftPx: 0, overflowRightPx: 180 });
  });

  it('does not treat empty cells with background fill only as overflow blockers', () => {
    const cells: Record<string, CellData> = {
      '0:0': mkCell({ title: 'Overflow across yellow B1' }),
      '0:1': mkCell({ style: { bg: '#fef08a' } }),
      '0:3': mkCell({ title: 'D1' }),
    };

    const bounds = computeSheetOverflowBounds({
      cells,
      merges: [],
      colCount: 4,
      colWidths,
      colLefts,
      totalColsWidth,
      hasVisibleSubSheet: neverSubSheet,
    });

    // B1 has only bg, C1 is empty, D1 blocks at x=300 => 120 + 80 = 200px right clearance
    expect(bounds['0:0']).toEqual({
      overflowLeftPx: 0,
      overflowRightPx: 200,
    });
  });

  it('treats note-only, dropdown, and visible sub-sheet cells as non-empty blockers', () => {
    const cells: Record<string, CellData> = {
      '0:0': mkCell({ title: 'Left' }),
      '0:1': mkCell({ raw: '- hidden note body' }),
      '1:0': mkCell({ title: 'Left2' }),
      '1:1': mkCell({
        dropdown: { options: [{ id: '1', label: 'Todo', color: 'gray' }] },
      }),
      '2:0': mkCell({ title: 'Left3' }),
      '2:1': mkCell({ subSheetNodeId: 'child-1' }),
      '3:0': mkCell({ title: 'Left4' }),
      '3:1': mkCell({ subSheetNodeId: 'empty-child' }),
    };

    const hasVisibleSubSheet = (id?: string) => id === 'child-1';

    expect(isCellContentNonEmpty(cells['0:1'], hasVisibleSubSheet)).toBe(true);
    expect(isCellContentNonEmpty(cells['1:1'], hasVisibleSubSheet)).toBe(true);
    expect(isCellContentNonEmpty(cells['2:1'], hasVisibleSubSheet)).toBe(true);
    expect(isCellContentNonEmpty(cells['3:1'], hasVisibleSubSheet)).toBe(false);

    const bounds = computeSheetOverflowBounds({
      cells,
      merges: [],
      colCount: 4,
      colWidths,
      colLefts,
      totalColsWidth,
      hasVisibleSubSheet,
    });

    expect(bounds['0:0']?.overflowRightPx).toBe(0);
    expect(bounds['1:0']?.overflowRightPx).toBe(0);
    expect(bounds['2:0']?.overflowRightPx).toBe(0);
    // Row 3 has only an empty subsheet at col 1, so row 3 col 0 overflows all the way to sheet end
    expect(bounds['3:0']?.overflowRightPx).toBe(300);
  });

  it('respects merged cells both as overflowing sources and as multi-row blockers', () => {
    const cells: Record<string, CellData> = {
      // Merge B1:C2 owns rows 0..1, cols 1..2
      '0:1': mkCell({ title: 'Merged Block' }),
      // Row 1 col 0 should be blocked by the merged cell at col 1
      '1:0': mkCell({ title: 'Long text in A2' }),
    };

    const bounds = computeSheetOverflowBounds({
      cells,
      merges: [{ startRow: 0, startCol: 1, endRow: 1, endCol: 2 }],
      colCount: 4,
      colWidths,
      colLefts,
      totalColsWidth,
      hasVisibleSubSheet: neverSubSheet,
    });

    expect(bounds['1:0']).toEqual({ overflowLeftPx: 0, overflowRightPx: 0 });
    // Row 1 col 0 (A2) overlaps B1:C2 rows (0..1), so B1:C2 has 0 left overflow and 100 right overflow
    expect(bounds['0:1']).toEqual({ overflowLeftPx: 0, overflowRightPx: 100 });

    // If A2 is empty, B1:C2 can overflow left across col 0 (100px) as well
    const unblockedBounds = computeSheetOverflowBounds({
      cells: { '0:1': mkCell({ title: 'Merged Block' }) },
      merges: [{ startRow: 0, startCol: 1, endRow: 1, endCol: 2 }],
      colCount: 4,
      colWidths,
      colLefts,
      totalColsWidth,
      hasVisibleSubSheet: neverSubSheet,
    });
    expect(unblockedBounds['0:1']).toEqual({ overflowLeftPx: 100, overflowRightPx: 100 });
  });
});
