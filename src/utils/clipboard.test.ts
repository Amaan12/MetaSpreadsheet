import { describe, expect, it } from 'vitest';
import { createEmptyTab } from '../vault/vaultAdapter';
import { makeCellKey } from './coords';
import { parseTsv, serializeRangeToClipboard } from './clipboard';

describe('Google Sheets compatible clipboard serialization & parsing', () => {
  it('serializes multi-line cells and tabs into RFC-4180 TSV and HTML table', () => {
    const tab = createEmptyTab('Sheet1');
    tab.cells[makeCellKey(0, 0)] = {
      raw: 'Line 1\nLine 2',
      style: { bold: true, color: '#1967d2' },
      updatedAt: 1,
    };
    tab.cells[makeCellKey(0, 1)] = {
      raw: 'Quoted "value"',
      updatedAt: 1,
    };
    tab.cells[makeCellKey(1, 0)] = {
      raw: 'Simple',
      updatedAt: 1,
    };
    tab.cells[makeCellKey(1, 1)] = {
      raw: '42',
      updatedAt: 1,
    };

    const { tsv, html } = serializeRangeToClipboard(
      tab,
      'root',
      { anchor: { row: 0, col: 0 }, focus: { row: 1, col: 1 } },
      false
    );

    expect(tsv).toBe('"Line 1\nLine 2"\t"Quoted ""value"""\nSimple\t42');
    expect(html).toContain('font-weight:bold');
    expect(html).toContain('Line 1<br>Line 2');

    const parsed = parseTsv(tsv);
    expect(parsed).toEqual([
      ['Line 1\nLine 2', 'Quoted "value"'],
      ['Simple', '42'],
    ]);
  });
});
