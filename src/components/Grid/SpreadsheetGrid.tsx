import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_COL_WIDTH,
  DEFAULT_ROW_HEIGHT,
  countSubSheetItems,
  useWorkbookStore,
} from '../../store/useWorkbookStore';
import {
  colIndexToLetter,
  findMergeAt,
  makeCellKey,
  normalizeSelection,
} from '../../utils/coords';
import { estimateWrappedRowHeight } from '../../utils/markdown';
import {
  computeSheetOverflowBounds,
  getOverflowBoundsForCell,
} from '../../utils/overflow';
import { CellRenderer } from './CellRenderer';
import { MorphTransitionLayer } from './MorphTransitionLayer';

const ROW_HEADER_WIDTH = 46;
const COL_HEADER_HEIGHT = 25;

interface ContextMenuState {
  x: number;
  y: number;
  row: number;
  col: number;
}

export const SpreadsheetGrid: React.FC<{
  gridContainerRef: React.RefObject<HTMLDivElement | null>;
}> = ({ gridContainerRef }) => {
  const {
    manifest,
    nodes,
    activeNodeId,
    selection,
    editingCell,
    editingDraft,
    morphTransition,
    pulseCellKey,
    paintFormatStyle,
    cutRange,
    setSelection,
    moveSelection,
    moveSelectionToRowEdge,
    moveSelectionToTableOrigin,
    moveSelectionToTableEnd,
    jumpSelectionByData,
    startEditing,
    setEditingDraft,
    commitEditing,
    cancelEditing,
    toggleBulletOnSelectedCell,
    toggleNumberedOnSelectedCell,
    applyPaintFormatIfActive,
    fillRangeFromAnchor,
    openDropdownEditor,
    setColWidth,
    setRowHeight,
    reorderRow,
    reorderCol,
    insertRowAt,
    deleteRowAt,
    insertColAt,
    deleteColAt,
    addRows,
    addCols,
    clearSelectionValues,
    clearSelectionFormatting,
    zoomIntoCell,
    zoomOut,
    clearMorphTransition,
    copySelection,
    clearCutState,
    pasteFromClipboard,
    saveImageAsset,
    setCellRaw,
    undo,
    redo,
    applyStyleToSelection,
    deleteSubSheetAtCell,
  } = useWorkbookStore();

  const scrollRef = useRef<HTMLDivElement>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [isFilling, setIsFilling] = useState(false);
  const [fillTarget, setFillTarget] = useState<{ row: number; col: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [dragRowSource, setDragRowSource] = useState<number | null>(null);
  const [dragColSource, setDragColSource] = useState<number | null>(null);

  const activeNode = nodes[activeNodeId];
  const activeTab =
    activeNode?.tabs.find((t) => t.id === activeNode.activeTabId) || activeNode?.tabs[0];

  const zoomScale = (manifest.zoomPercent || 100) / 100;
  const showGridlines = manifest.showGridlines !== false;

  // Compute column widths & offsets
  const { colWidths, colLefts, totalColsWidth } = useMemo(() => {
    const count = activeTab?.colCount || 26;
    const widths: number[] = [];
    const lefts: number[] = [];
    let x = 0;
    for (let c = 0; c < count; c++) {
      const w = activeTab?.colWidths[c] || DEFAULT_COL_WIDTH;
      widths.push(w);
      lefts.push(x);
      x += w;
    }
    return { colWidths: widths, colLefts: lefts, totalColsWidth: x };
  }, [activeTab]);

  // Compute row heights (respecting manual heights + auto-expanding wrap rows up to ~164px)
  const { rowHeights, rowTops, totalRowsHeight } = useMemo(() => {
    const count = activeTab?.rowCount || 50;
    const heights: number[] = [];
    const tops: number[] = [];
    let y = 0;

    // Pre-scan cells per row for wrap auto-height (title only; notes open on Enter)
    const rowAutoMap = new Map<number, number>();
    if (activeTab) {
      for (const [key, cell] of Object.entries(activeTab.cells)) {
        const displayTitle = cell.title?.trim() || '';
        if (!displayTitle) continue;
        const [rStr, cStr] = key.split(':');
        const r = Number(rStr);
        const c = Number(cStr);
        const vWrap = cell.style?.verticalWrap;
        const hWrap = cell.style?.wrap;
        if (vWrap === 'clip' || hWrap !== 'wrap') {
          continue;
        }
        const merge = findMergeAt(activeTab.merges, r, c);
        const cw =
          merge && merge.startRow === r && merge.startCol === c
            ? colLefts[merge.endCol] + colWidths[merge.endCol] - colLefts[c]
            : colWidths[c] || DEFAULT_COL_WIDTH;
        const est = estimateWrappedRowHeight(displayTitle, cw, cell.style?.fontSize || 12);
        const prev = rowAutoMap.get(r) || DEFAULT_ROW_HEIGHT;
        if (est > prev) rowAutoMap.set(r, est);
      }
    }

    for (let r = 0; r < count; r++) {
      const manual = activeTab?.rowHeights[r];
      const h = manual ?? rowAutoMap.get(r) ?? DEFAULT_ROW_HEIGHT;
      heights.push(h);
      tops.push(y);
      y += h;
    }
    return { rowHeights: heights, rowTops: tops, totalRowsHeight: y };
  }, [activeTab, colWidths, colLefts]);

  const overflowBoundsMap = useMemo(() => {
    if (!activeTab) return {};
    return computeSheetOverflowBounds({
      cells: activeTab.cells,
      merges: activeTab.merges,
      colCount: activeTab.colCount,
      colWidths,
      colLefts,
      totalColsWidth,
      hasVisibleSubSheet: (subNodeId) => {
        if (!subNodeId) return false;
        const subNode = nodes[subNodeId];
        if (!subNode) return false;
        return subNode.tabs.length > 1 || countSubSheetItems(nodes, subNodeId) > 0;
      },
    });
  }, [activeTab, nodes, colWidths, colLefts, totalColsWidth]);

  // Global mouse up for selection / fill drag
  useEffect(() => {
    const onUp = () => {
      if (isFilling && fillTarget) {
        fillRangeFromAnchor(fillTarget.row, fillTarget.col);
      }
      setIsSelecting(false);
      setIsFilling(false);
      setFillTarget(null);
      setDragRowSource(null);
      setDragColSource(null);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [isFilling, fillTarget, fillRangeFromAnchor]);

  // Close context menu on outside click
  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const getCellRectByKey = useCallback((cellKey: string) => {
    const el = gridContainerRef.current?.querySelector(`[data-cell-key="${cellKey}"]`);
    if (!el) return undefined;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }, [gridContainerRef]);

  // Native Copy / Cut / Paste events for Google Sheets + Image + Multi-cell compatibility
  useEffect(() => {
    const isGridContext = (target: EventTarget | null) => {
      const state = useWorkbookStore.getState();
      if (
        state.showVaultModal ||
        state.commandPaletteOpen ||
        state.shortcutsOpen ||
        state.editingCell
      ) {
        return false;
      }
      const el = target as HTMLElement | null;
      const isTextField =
        el?.tagName === 'INPUT' ||
        el?.tagName === 'TEXTAREA' ||
        el?.tagName === 'SELECT' ||
        el?.isContentEditable;
      return !isTextField;
    };

    const onCopy = (e: ClipboardEvent) => {
      if (!isGridContext(e.target)) return;
      e.preventDefault();
      const { tsv, html } = copySelection(false);
      e.clipboardData?.setData('text/plain', tsv);
      e.clipboardData?.setData('text/html', html);
    };

    const onCut = (e: ClipboardEvent) => {
      if (!isGridContext(e.target)) return;
      e.preventDefault();
      const { tsv, html } = copySelection(true);
      e.clipboardData?.setData('text/plain', tsv);
      e.clipboardData?.setData('text/html', html);
    };

    const onPaste = async (e: ClipboardEvent) => {
      if (!isGridContext(e.target)) return;
      e.preventDefault();

      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type.startsWith('image/'));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (file) {
          const ext = file.type.split('/')[1] || 'png';
          const relPath = await saveImageAsset(file, ext);
          const state = useWorkbookStore.getState();
          const { row, col } = state.selection.anchor;
          const tab =
            state.nodes[state.activeNodeId]?.tabs.find(
              (t) => t.id === state.nodes[state.activeNodeId]?.activeTabId
            ) || state.nodes[state.activeNodeId]?.tabs[0];
          const prev = tab?.cells[makeCellKey(row, col)]?.raw ?? '';
          const next = prev ? `${prev}\n![image](${relPath})` : `![image](${relPath})`;
          setCellRaw(row, col, next);
          return;
        }
      }

      const html = e.clipboardData?.getData('text/html') || '';
      const tsv = e.clipboardData?.getData('text/plain') || '';
      pasteFromClipboard(tsv || undefined, html || undefined);
    };

    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCut);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCut);
      window.removeEventListener('paste', onPaste);
    };
  }, [copySelection, pasteFromClipboard, saveImageAsset, setCellRaw]);

  // Keyboard shortcuts when grid is active (and not inside an input/textarea)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const state = useWorkbookStore.getState();
      if (
        state.showVaultModal ||
        state.commandPaletteOpen ||
        state.shortcutsOpen ||
        state.backlinkChoices !== null ||
        state.dropdownEditorTarget !== null ||
        state.fullNoteModalOpen
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTextField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      // Global Meta-Zoom shortcuts (Alt+. to zoom in, Ctrl+Alt+. to zoom out)
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key === '.') {
        e.preventDefault();
        state.zoomOut(getCellRectByKey);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !state.editingCell && !isTextField && e.key === '.') {
        e.preventDefault();
        const { row, col } = state.selection.anchor;
        state.zoomIntoCell(row, col, getCellRectByKey(makeCellKey(row, col)));
        return;
      }
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !state.editingCell &&
        !isTextField &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        state.switchTabByOffset(e.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        state.setCommandPaletteOpen(true);
        return;
      }

      if (isTextField || state.editingCell) return;

      // Ctrl+Enter -> Open selected cell directly in centered Full-Note Modal
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === 'Enter') {
        e.preventDefault();
        state.startEditing(state.selection.anchor);
        state.setFullNoteModalOpen(true);
        return;
      }

      // Ctrl+A -> Select all cells in the sheet (prevent browser page text selection)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (activeTab) {
          skipNextScrollIntoViewRef.current = true;
          setSelection({
            anchor: { row: 0, col: 0 },
            focus: { row: activeTab.rowCount - 1, col: activeTab.colCount - 1 },
          });
        }
        return;
      }

      // Ctrl+. -> Insert / toggle bullet in selected cell
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === '.') {
        e.preventDefault();
        toggleBulletOnSelectedCell();
        return;
      }

      // Ctrl+/ -> Insert / toggle numbered list in selected cell
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === '/') {
        e.preventDefault();
        toggleNumberedOnSelectedCell();
        return;
      }

      if (e.key === 'Escape' && state.cutRange) {
        clearCutState();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        const tab = activeTab;
        const cell = tab?.cells[makeCellKey(state.selection.anchor.row, state.selection.anchor.col)];
        applyStyleToSelection({ bold: !cell?.style?.bold });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        const tab = activeTab;
        const cell = tab?.cells[makeCellKey(state.selection.anchor.row, state.selection.anchor.col)];
        applyStyleToSelection({ italic: !cell?.style?.italic });
        return;
      }

      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) jumpSelectionByData(-1, 0, e.shiftKey);
          else moveSelection(-1, 0, e.shiftKey);
          break;
        case 'ArrowDown':
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) jumpSelectionByData(1, 0, e.shiftKey);
          else moveSelection(1, 0, e.shiftKey);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) jumpSelectionByData(0, -1, e.shiftKey);
          else moveSelection(0, -1, e.shiftKey);
          break;
        case 'ArrowRight':
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) jumpSelectionByData(0, 1, e.shiftKey);
          else moveSelection(0, 1, e.shiftKey);
          break;
        case 'Home':
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) moveSelectionToTableOrigin(e.shiftKey);
          else moveSelectionToRowEdge('start', e.shiftKey);
          break;
        case 'End':
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) moveSelectionToTableEnd(e.shiftKey);
          else moveSelectionToRowEdge('end', e.shiftKey);
          break;
        case 'Tab':
          e.preventDefault();
          moveSelection(0, e.shiftKey ? -1 : 1, false);
          break;
        case 'Enter':
        case 'F2':
          e.preventDefault();
          startEditing(state.selection.anchor);
          break;
        case 'Delete':
        case 'Backspace':
          e.preventDefault();
          clearSelectionValues();
          break;
        default:
          if (
            e.key.length === 1 &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey
          ) {
            e.preventDefault();
            startEditing(state.selection.anchor, e.key);
          }
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    applyStyleToSelection,
    clearCutState,
    clearSelectionValues,
    getCellRectByKey,
    jumpSelectionByData,
    moveSelection,
    moveSelectionToRowEdge,
    moveSelectionToTableEnd,
    moveSelectionToTableOrigin,
    redo,
    setSelection,
    startEditing,
    toggleBulletOnSelectedCell,
    toggleNumberedOnSelectedCell,
    undo,
    zoomOut,
  ]);

  const skipNextScrollIntoViewRef = useRef(false);
  const justResizedRef = useRef(false);
  const layoutMetricsRef = useRef({
    colLefts,
    colWidths,
    rowTops,
    rowHeights,
    zoomScale,
  });
  layoutMetricsRef.current = {
    colLefts,
    colWidths,
    rowTops,
    rowHeights,
    zoomScale,
  };

  // Keep focused cell scrolled into view (for keyboard navigation / jumps, not formatting or resizing)
  useEffect(() => {
    if (skipNextScrollIntoViewRef.current) {
      skipNextScrollIntoViewRef.current = false;
      return;
    }
    const container = scrollRef.current;
    if (!container) return;
    const {
      colLefts: cLefts,
      colWidths: cWidths,
      rowTops: rTops,
      rowHeights: rHeights,
      zoomScale: zScale,
    } = layoutMetricsRef.current;
    const { row, col } = selection.focus;
    const cellLeft = (cLefts[col] ?? 0) * zScale;
    const cellWidth = (cWidths[col] ?? DEFAULT_COL_WIDTH) * zScale;
    const cellTop = (rTops[row] ?? 0) * zScale;
    const cellHeight = (rHeights[row] ?? DEFAULT_ROW_HEIGHT) * zScale;

    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth - ROW_HEADER_WIDTH;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight - COL_HEADER_HEIGHT;

    if (cellLeft < viewLeft) {
      container.scrollLeft = cellLeft;
    } else if (cellLeft + cellWidth > viewRight) {
      container.scrollLeft = cellLeft + cellWidth - (container.clientWidth - ROW_HEADER_WIDTH);
    }

    if (cellTop < viewTop) {
      container.scrollTop = cellTop;
    } else if (cellTop + cellHeight > viewBottom) {
      container.scrollTop = cellTop + cellHeight - (container.clientHeight - COL_HEADER_HEIGHT);
    }
  }, [selection.focus.row, selection.focus.col]);

  if (!activeTab) return null;

  const normSel = normalizeSelection(selection);

  // Column resize drag
  const handleStartColResize = (e: React.MouseEvent, col: number) => {
    e.stopPropagation();
    e.preventDefault();
    justResizedRef.current = true;
    const startX = e.clientX;
    const startWidth = colWidths[col];

    const onMove = (ev: MouseEvent) => {
      setColWidth(col, startWidth + (ev.clientX - startX) / zoomScale);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setTimeout(() => {
        justResizedRef.current = false;
      }, 0);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Row resize drag
  const handleStartRowResize = (e: React.MouseEvent, row: number) => {
    e.stopPropagation();
    e.preventDefault();
    justResizedRef.current = true;
    const startY = e.clientY;
    const startHeight = rowHeights[row];

    const onMove = (ev: MouseEvent) => {
      setRowHeight(row, startHeight + (ev.clientY - startY) / zoomScale);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setTimeout(() => {
        justResizedRef.current = false;
      }, 0);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Selection overlay box coordinates
  const selLeft = colLefts[normSel.minCol] ?? 0;
  const selTop = rowTops[normSel.minRow] ?? 0;
  const selWidth =
    (colLefts[normSel.maxCol] ?? 0) + (colWidths[normSel.maxCol] ?? DEFAULT_COL_WIDTH) - selLeft;
  const selHeight =
    (rowTops[normSel.maxRow] ?? 0) + (rowHeights[normSel.maxRow] ?? DEFAULT_ROW_HEIGHT) - selTop;

  const anchorMerge = findMergeAt(activeTab.merges, selection.anchor.row, selection.anchor.col);
  const selectedCellKey = makeCellKey(selection.anchor.row, selection.anchor.col);
  const selectedCellObj = activeTab.cells[selectedCellKey];

  return (
    <div
      ref={gridContainerRef}
      className="relative flex-1 overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-surface)',
        cursor: paintFormatStyle ? 'crosshair' : 'default',
      }}
    >
      <div
        ref={scrollRef}
        key={activeNodeId}
        className="animate-sheet-reveal h-full w-full overflow-auto overscroll-none"
      >
        <div
          style={{
            zoom: zoomScale !== 1 ? zoomScale : undefined,
            width: ROW_HEADER_WIDTH + totalColsWidth + 80,
            height: COL_HEADER_HEIGHT + totalRowsHeight + 90,
          }}
        >
          {/* Top Sticky Column Header Row */}
          <div
            className="sticky top-0 z-20 flex"
            style={{
              width: ROW_HEADER_WIDTH + totalColsWidth,
              height: COL_HEADER_HEIGHT,
              backgroundColor: 'var(--bg-header)',
            }}
          >
            {/* Top-left Select-All Corner */}
            <button
              onClick={() => {
                skipNextScrollIntoViewRef.current = true;
                setSelection({
                  anchor: { row: 0, col: 0 },
                  focus: { row: activeTab.rowCount - 1, col: activeTab.colCount - 1 },
                });
              }}
              title="Select entire sheet"
              className="sticky left-0 z-30 shrink-0 border-b border-r"
              style={{
                width: ROW_HEADER_WIDTH,
                height: COL_HEADER_HEIGHT,
                backgroundColor: 'var(--bg-header)',
                borderColor: 'var(--border-header)',
              }}
            />

            {/* Column Letters A..Z */}
            <div className="relative" style={{ width: totalColsWidth, height: COL_HEADER_HEIGHT }}>
              {colWidths.map((w, c) => {
                const isColSelected = c >= normSel.minCol && c <= normSel.maxCol;
                return (
                  <div
                    key={c}
                    draggable
                    onDragStart={() => setDragColSource(c)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragColSource !== null && dragColSource !== c) {
                        reorderCol(dragColSource, c);
                      }
                      setDragColSource(null);
                    }}
                    onClick={(e) => {
                      if (justResizedRef.current) {
                        justResizedRef.current = false;
                        return;
                      }
                      skipNextScrollIntoViewRef.current = true;
                      if (e.shiftKey) {
                        setSelection({
                          anchor: { row: 0, col: selection.anchor.col },
                          focus: { row: activeTab.rowCount - 1, col: c },
                        });
                      } else {
                        setSelection({
                          anchor: { row: 0, col: c },
                          focus: { row: activeTab.rowCount - 1, col: c },
                        });
                      }
                    }}
                    className="absolute top-0 flex h-full cursor-grab items-center justify-center border-b border-r text-[11px] font-medium select-none"
                    style={{
                      left: colLefts[c],
                      width: w,
                      backgroundColor: isColSelected
                        ? 'var(--bg-header-selected)'
                        : 'var(--bg-header)',
                      color: isColSelected
                        ? 'var(--bg-header-selected-text)'
                        : 'var(--text-secondary)',
                      borderColor: 'var(--border-grid)',
                    }}
                  >
                    <span>{colIndexToLetter(c)}</span>
                    {/* Column Resize Handle */}
                    <div
                      onMouseDown={(e) => handleStartColResize(e, c)}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setColWidth(c, 160);
                      }}
                      className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-[#0b57d0]/40"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Body: Sticky Row Headers + Cells Canvas */}
          <div className="relative flex">
            {/* Row Number Column */}
            <div
              className="sticky left-0 z-10 shrink-0"
              style={{
                width: ROW_HEADER_WIDTH,
                height: totalRowsHeight,
                backgroundColor: 'var(--bg-header)',
              }}
            >
              {rowHeights.map((h, r) => {
                const isRowSelected = r >= normSel.minRow && r <= normSel.maxRow;
                return (
                  <div
                    key={r}
                    draggable
                    onDragStart={() => setDragRowSource(r)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragRowSource !== null && dragRowSource !== r) {
                        reorderRow(dragRowSource, r);
                      }
                      setDragRowSource(null);
                    }}
                    onClick={(e) => {
                      if (justResizedRef.current) {
                        justResizedRef.current = false;
                        return;
                      }
                      skipNextScrollIntoViewRef.current = true;
                      if (e.shiftKey) {
                        setSelection({
                          anchor: { row: selection.anchor.row, col: 0 },
                          focus: { row: r, col: activeTab.colCount - 1 },
                        });
                      } else {
                        setSelection({
                          anchor: { row: r, col: 0 },
                          focus: { row: r, col: activeTab.colCount - 1 },
                        });
                      }
                    }}
                    className="absolute left-0 flex w-full cursor-grab items-center justify-center border-b border-r text-[11px] font-medium select-none"
                    style={{
                      top: rowTops[r],
                      height: h,
                      backgroundColor: isRowSelected
                        ? 'var(--bg-header-selected)'
                        : 'var(--bg-header)',
                      color: isRowSelected
                        ? 'var(--bg-header-selected-text)'
                        : 'var(--text-secondary)',
                      borderColor: 'var(--border-grid)',
                    }}
                  >
                    <span>{r + 1}</span>
                    {/* Row Resize Handle */}
                    <div
                      onMouseDown={(e) => handleStartRowResize(e, r)}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setRowHeight(r, DEFAULT_ROW_HEIGHT);
                      }}
                      className="absolute bottom-0 left-0 h-1.5 w-full cursor-row-resize hover:bg-[#0b57d0]/40"
                    />
                  </div>
                );
              })}
            </div>

            {/* Grid Cells Canvas */}
            <div
              className="relative"
              style={{ width: totalColsWidth, height: totalRowsHeight }}
            >
              {rowHeights.map((h, r) =>
                colWidths.map((w, c) => {
                  const merge = findMergeAt(activeTab.merges, r, c);
                  if (merge && (merge.startRow !== r || merge.startCol !== c)) {
                    return null;
                  }

                  const cellW = merge
                    ? colLefts[merge.endCol] + colWidths[merge.endCol] - colLefts[c]
                    : w;
                  const cellH = merge
                    ? rowTops[merge.endRow] + rowHeights[merge.endRow] - rowTops[r]
                    : h;

                  const key = makeCellKey(r, c);
                  const cell = activeTab.cells[key];
                  const isAnchor =
                    selection.anchor.row === r && selection.anchor.col === c;
                  const isSelected =
                    r >= normSel.minRow &&
                    r <= normSel.maxRow &&
                    c >= normSel.minCol &&
                    c <= normSel.maxCol;
                  const isEditing =
                    editingCell !== null &&
                    editingCell.row === r &&
                    editingCell.col === c;
                  const { overflowLeftPx, overflowRightPx } = getOverflowBoundsForCell(
                    overflowBoundsMap,
                    r,
                    c
                  );

                  return (
                    <CellRenderer
                      key={key}
                      row={r}
                      col={c}
                      cellKey={key}
                      cell={cell}
                      nodes={nodes}
                      activeNodeId={activeNodeId}
                      activeTabId={activeTab.id}
                      subSheetCount={countSubSheetItems(nodes, cell?.subSheetNodeId)}
                      isAnchor={isAnchor}
                      isSelected={isSelected}
                      isEditing={isEditing}
                      editingDraft={editingDraft}
                      isPulsing={pulseCellKey === key}
                      showGridlines={showGridlines}
                      width={cellW}
                      height={cellH}
                      left={colLefts[c]}
                      top={rowTops[r]}
                      overflowLeftPx={overflowLeftPx}
                      overflowRightPx={overflowRightPx}
                      onMouseDown={(e) => {
                        if (e.button === 2) return;
                        if (paintFormatStyle) {
                          applyPaintFormatIfActive(r, c);
                          return;
                        }
                        if (editingCell) {
                          commitEditing();
                        }
                        if (e.shiftKey) {
                          setSelection({ anchor: selection.anchor, focus: { row: r, col: c } });
                        } else {
                          setSelection({ anchor: { row: r, col: c }, focus: { row: r, col: c } });
                          setIsSelecting(true);
                        }
                      }}
                      onMouseEnter={() => {
                        if (isSelecting) {
                          setSelection({ anchor: selection.anchor, focus: { row: r, col: c } });
                        } else if (isFilling) {
                          setFillTarget({ row: r, col: c });
                        }
                      }}
                      onDoubleClick={() => startEditing({ row: r, col: c })}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setSelection({ anchor: { row: r, col: c }, focus: { row: r, col: c } });
                        setContextMenu({ x: e.clientX, y: e.clientY, row: r, col: c });
                      }}
                      onChangeDraft={setEditingDraft}
                      onCommitEdit={commitEditing}
                      onCancelEdit={cancelEditing}
                      onZoomIntoCell={(rect) =>
                        zoomIntoCell(r, c, {
                          left: rect.left,
                          top: rect.top,
                          width: rect.width,
                          height: rect.height,
                        })
                      }
                    />
                  );
                })
              )}

              {/* Cut Range Dashed Border */}
              {cutRange && cutRange.nodeId === activeNodeId && cutRange.tabId === activeTab.id && (
                <div
                  className="pointer-events-none absolute z-10 border-2 border-dashed"
                  style={{
                    left: colLefts[cutRange.minCol] ?? 0,
                    top: rowTops[cutRange.minRow] ?? 0,
                    width:
                      (colLefts[cutRange.maxCol] ?? 0) +
                      (colWidths[cutRange.maxCol] ?? DEFAULT_COL_WIDTH) -
                      (colLefts[cutRange.minCol] ?? 0),
                    height:
                      (rowTops[cutRange.maxRow] ?? 0) +
                      (rowHeights[cutRange.maxRow] ?? DEFAULT_ROW_HEIGHT) -
                      (rowTops[cutRange.minRow] ?? 0),
                    borderColor: 'var(--border-selection)',
                  }}
                />
              )}

              {/* Active Selection Border + Fill Handle */}
              {!editingCell && (
                <div
                  className="pointer-events-none absolute z-10"
                  style={{
                    left: anchorMerge ? colLefts[anchorMerge.startCol] : selLeft,
                    top: anchorMerge ? rowTops[anchorMerge.startRow] : selTop,
                    width: anchorMerge
                      ? colLefts[anchorMerge.endCol] +
                        colWidths[anchorMerge.endCol] -
                        colLefts[anchorMerge.startCol]
                      : selWidth,
                    height: anchorMerge
                      ? rowTops[anchorMerge.endRow] +
                        rowHeights[anchorMerge.endRow] -
                        rowTops[anchorMerge.startRow]
                      : selHeight,
                    border: '2px solid var(--border-selection)',
                  }}
                >
                  {/* Google Sheets Square Fill Handle */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setIsFilling(true);
                    }}
                    className="pointer-events-auto absolute -bottom-[5px] -right-[5px] h-[9px] w-[9px] cursor-crosshair border border-white"
                    style={{ backgroundColor: 'var(--border-selection)' }}
                    title="Drag to auto-fill"
                  />
                </div>
              )}

              {/* Fill Preview Outline */}
              {isFilling && fillTarget && (
                <div
                  className="pointer-events-none absolute z-10 border-2 border-dashed"
                  style={{
                    left: selLeft,
                    top: selTop,
                    width:
                      colLefts[Math.max(normSel.maxCol, fillTarget.col)] +
                      colWidths[Math.max(normSel.maxCol, fillTarget.col)] -
                      selLeft,
                    height:
                      rowTops[Math.max(normSel.maxRow, fillTarget.row)] +
                      rowHeights[Math.max(normSel.maxRow, fillTarget.row)] -
                      selTop,
                    borderColor: 'var(--border-selection)',
                  }}
                />
              )}
            </div>
          </div>

          {/* Quick Expand Footer (+ Add Rows / Cols) */}
          <div
            className="flex items-center gap-3 px-12 py-3 text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            <button
              onClick={() => addRows(25)}
              className="rounded-md border px-3 py-1 transition-colors hover:bg-black/5"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-chrome)' }}
            >
              + Add 25 rows
            </button>
            <button
              onClick={() => addCols(5)}
              className="rounded-md border px-3 py-1 transition-colors hover:bg-black/5"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-chrome)' }}
            >
              + Add 5 columns
            </button>
          </div>
        </div>
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="animate-menu-pop fixed z-50 min-w-[220px] rounded-xl border py-1.5 text-[13px]"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 240),
            top: Math.min(contextMenu.y, window.innerHeight - 320),
            backgroundColor: 'var(--bg-menu)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-menu)',
            color: 'var(--text-primary)',
          }}
        >
          <button
            onClick={() => {
              const r = contextMenu.row;
              const c = contextMenu.col;
              setContextMenu(null);
              openDropdownEditor({ row: r, col: c });
            }}
            className="flex w-full items-center justify-between px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            <span>Dropdown</span>
          </button>

          <button
            onClick={() => {
              const r = contextMenu.row;
              const c = contextMenu.col;
              setContextMenu(null);
              zoomIntoCell(r, c, getCellRectByKey(makeCellKey(r, c)));
            }}
            className="flex w-full items-center justify-between px-3.5 py-1.5 text-left font-medium hover:bg-black/5"
            style={{ color: 'var(--text-accent)' }}
          >
            <span>
              {selectedCellObj?.subSheetNodeId ? 'Open Nested Sheet' : 'Expand Cell as Nested Sheet'}
            </span>
            <span className="text-[11px] opacity-70">Alt+.</span>
          </button>

          {selectedCellObj?.subSheetNodeId && (
            <button
              onClick={() => {
                deleteSubSheetAtCell(contextMenu.row, contextMenu.col);
                setContextMenu(null);
              }}
              className="flex w-full px-3.5 py-1.5 text-left hover:bg-black/5"
              style={{ color: 'var(--text-danger)' }}
            >
              Remove Nested Sheet link
            </button>
          )}

          <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <button
            onClick={async () => {
              const { tsv, html } = copySelection(true);
              try {
                if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                  await navigator.clipboard.write([
                    new ClipboardItem({
                      'text/plain': new Blob([tsv], { type: 'text/plain' }),
                      'text/html': new Blob([html], { type: 'text/html' }),
                    }),
                  ]);
                } else {
                  await navigator.clipboard?.writeText(tsv);
                }
              } catch {
                await navigator.clipboard?.writeText(tsv).catch(() => {});
              }
              setContextMenu(null);
            }}
            className="flex w-full justify-between px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            <span>Cut</span>
            <span className="text-[11px] opacity-60">Ctrl+X</span>
          </button>
          <button
            onClick={async () => {
              const { tsv, html } = copySelection(false);
              try {
                if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                  await navigator.clipboard.write([
                    new ClipboardItem({
                      'text/plain': new Blob([tsv], { type: 'text/plain' }),
                      'text/html': new Blob([html], { type: 'text/html' }),
                    }),
                  ]);
                } else {
                  await navigator.clipboard?.writeText(tsv);
                }
              } catch {
                await navigator.clipboard?.writeText(tsv).catch(() => {});
              }
              setContextMenu(null);
            }}
            className="flex w-full justify-between px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            <span>Copy</span>
            <span className="text-[11px] opacity-60">Ctrl+C</span>
          </button>
          <button
            onClick={async () => {
              let txt = '';
              try {
                txt = (await navigator.clipboard?.readText()) || '';
              } catch {
                txt = '';
              }
              pasteFromClipboard(txt || undefined);
              setContextMenu(null);
            }}
            className="flex w-full justify-between px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            <span>Paste</span>
            <span className="text-[11px] opacity-60">Ctrl+V</span>
          </button>

          <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <button
            onClick={() => {
              insertRowAt(contextMenu.row);
              setContextMenu(null);
            }}
            className="flex w-full px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            Insert 1 row above
          </button>
          <button
            onClick={() => {
              insertRowAt(contextMenu.row + 1);
              setContextMenu(null);
            }}
            className="flex w-full px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            Insert 1 row below
          </button>
          <button
            onClick={() => {
              deleteRowAt(contextMenu.row);
              setContextMenu(null);
            }}
            className="flex w-full px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            Delete row {contextMenu.row + 1}
          </button>

          <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <button
            onClick={() => {
              insertColAt(contextMenu.col);
              setContextMenu(null);
            }}
            className="flex w-full px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            Insert 1 column left
          </button>
          <button
            onClick={() => {
              deleteColAt(contextMenu.col);
              setContextMenu(null);
            }}
            className="flex w-full px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            Delete column {colIndexToLetter(contextMenu.col)}
          </button>

          <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <button
            onClick={() => {
              clearSelectionValues();
              setContextMenu(null);
            }}
            className="flex w-full px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            Clear cell values
          </button>
          <button
            onClick={() => {
              clearSelectionFormatting();
              setContextMenu(null);
            }}
            className="flex w-full px-3.5 py-1.5 text-left hover:bg-black/5"
          >
            Clear formatting
          </button>
        </div>
      )}

      {/* FLIP Morph Zoom Transition Layer */}
      <MorphTransitionLayer
        transition={morphTransition}
        containerRef={gridContainerRef}
        onComplete={clearMorphTransition}
      />
    </div>
  );
};
