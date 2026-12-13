import { describe, expect, it } from 'vitest';
import { evaluateCellValue, formatEvaluatedValue } from './formula';
import { createDefaultSnapshot, createEmptyNode } from '../vault/vaultAdapter';
import { makeCellKey } from '../utils/coords';

describe('formula engine & meta-sheet rollups', () => {
  it('evaluates arithmetic, ranges, and standard functions', () => {
    const snap = createDefaultSnapshot('Test');
    const root = snap.nodes.root;
    const tab = root.tabs[0];

    tab.cells[makeCellKey(0, 0)] = { raw: '10', updatedAt: 1 };
    tab.cells[makeCellKey(1, 0)] = { raw: '20', updatedAt: 1 };
    tab.cells[makeCellKey(2, 0)] = { raw: '30', updatedAt: 1 };
    tab.cells[makeCellKey(3, 0)] = { raw: '=SUM(A1:A3) + 5', updatedAt: 1 };
    tab.cells[makeCellKey(4, 0)] = { raw: '=AVERAGE(A1:A3)', updatedAt: 1 };
    tab.cells[makeCellKey(5, 0)] = { raw: '=IF(A4 > 50, "High", "Low")', updatedAt: 1 };

    const ctx = {
      nodes: snap.nodes,
      nodeId: 'root',
      tabId: tab.id,
      currentCellKey: makeCellKey(3, 0),
    };

    expect(evaluateCellValue(ctx, 'root', tab.id, makeCellKey(3, 0))).toBe(65);
    expect(evaluateCellValue(ctx, 'root', tab.id, makeCellKey(4, 0))).toBe(20);
    expect(evaluateCellValue(ctx, 'root', tab.id, makeCellKey(5, 0))).toBe('High');
  });

  it('detects circular formula references safely', () => {
    const snap = createDefaultSnapshot('Cycle');
    const tab = snap.nodes.root.tabs[0];
    tab.cells[makeCellKey(0, 0)] = { raw: '=B1 + 1', updatedAt: 1 };
    tab.cells[makeCellKey(0, 1)] = { raw: '=A1 + 1', updatedAt: 1 };

    const res = evaluateCellValue(
      { nodes: snap.nodes, nodeId: 'root', tabId: tab.id, currentCellKey: makeCellKey(0, 0) },
      'root',
      tab.id,
      makeCellKey(0, 0)
    );
    expect(res).toBe('#CYCLE!');
  });

  it('evaluates SUBCOUNT, SUBSUM, and SUBTASKS across nested child sheets', () => {
    const snap = createDefaultSnapshot('Meta');
    const rootTab = snap.nodes.root.tabs[0];

    const child = createEmptyNode('sh_child', 'B2: Tasks', {
      parentNodeId: 'root',
      parentTabId: rootTab.id,
      parentCellKey: makeCellKey(1, 1),
    });
    const childTab = child.tabs[0];
    childTab.cells[makeCellKey(0, 0)] = { raw: '15', updatedAt: 1 };
    childTab.cells[makeCellKey(1, 0)] = { raw: '25', updatedAt: 1 };
    childTab.cells[makeCellKey(0, 1)] = { raw: '- [x] Done task\n- [ ] Open task', updatedAt: 1 };
    snap.nodes[child.id] = child;

    rootTab.cells[makeCellKey(1, 1)] = {
      raw: '=SUBCOUNT()',
      subSheetNodeId: child.id,
      updatedAt: 1,
    };
    rootTab.cells[makeCellKey(1, 2)] = {
      raw: '=SUBSUM("B2", "A1:A2")',
      updatedAt: 1,
    };
    rootTab.cells[makeCellKey(1, 3)] = {
      raw: '=SUBTASKS("B2")',
      updatedAt: 1,
    };

    const ctx = {
      nodes: snap.nodes,
      nodeId: 'root',
      tabId: rootTab.id,
      currentCellKey: makeCellKey(1, 1),
    };

    expect(evaluateCellValue(ctx, 'root', rootTab.id, makeCellKey(1, 1))).toBe(3);
    expect(evaluateCellValue(ctx, 'root', rootTab.id, makeCellKey(1, 2))).toBe(40);
    expect(evaluateCellValue(ctx, 'root', rootTab.id, makeCellKey(1, 3))).toBe('1/2');
  });

  it('formats currency and percent values cleanly', () => {
    expect(formatEvaluatedValue(1250.5, { numberFormat: 'currency', decimals: 2 })).toContain('1,250.50');
    expect(formatEvaluatedValue(0.456, { numberFormat: 'percent', decimals: 1 })).toBe('45.6%');
  });

  it('evaluates numbers and formulas placed in cell.title when cell.raw is empty', () => {
    const snap = createDefaultSnapshot('TitleFormula');
    const tab = snap.nodes.root.tabs[0];
    tab.cells[makeCellKey(0, 0)] = { title: '12', raw: '', updatedAt: 1 };
    tab.cells[makeCellKey(1, 0)] = { title: '8', raw: '', updatedAt: 1 };
    tab.cells[makeCellKey(2, 0)] = { title: '=SUM(A1:A2)', raw: '', updatedAt: 1 };

    const ctx = {
      nodes: snap.nodes,
      nodeId: 'root',
      tabId: tab.id,
      currentCellKey: makeCellKey(2, 0),
    };
    expect(evaluateCellValue(ctx, 'root', tab.id, makeCellKey(2, 0))).toBe(20);
  });
});
