import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpLeft, ChevronDown, ChevronRight, Home, Layers, Menu, Plus, Star } from 'lucide-react';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { evaluateCellValue } from '../../engine/formula';
import { formatSelectionRef, makeCellKey, normalizeSelection } from '../../utils/coords';

const TAB_COLORS = ['#0b57d0', '#0f9d58', '#f4b400', '#db4437', '#ab47bc', '#00acc1'];

interface SheetTabsBarProps {
  onZoomOutWithMorph: () => void;
}

export const SheetTabsBar: React.FC<SheetTabsBarProps> = ({ onZoomOutWithMorph }) => {
  const {
    nodes,
    activeNodeId,
    breadcrumbs,
    selection,
    switchTab,
    addTab,
    renameTab,
    deleteTab,
    duplicateTab,
    reorderTab,
    setTabColor,
    jumpToBreadcrumb,
  } = useWorkbookStore();

  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [menuTabId, setMenuTabId] = useState<string | null>(null);
  const [showAllSheets, setShowAllSheets] = useState(false);
  const [dragTabId, setDragTabId] = useState<string | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<string | null>(null);
  const tabRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const activeNode = nodes[activeNodeId];
  const tabs = activeNode?.tabs || [];
  const activeTab = tabs.find((t) => t.id === activeNode?.activeTabId) || tabs[0];
  const depth = breadcrumbs.length - 1;
  const activeCellRef = formatSelectionRef(selection);

  useEffect(() => {
    if (activeTab?.id) {
      tabRefs.current[activeTab.id]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeTab?.id]);

  const stats = useMemo(() => {
    if (!activeTab) return null;
    const { minRow, maxRow, minCol, maxCol } = normalizeSelection(selection);
    if (minRow === maxRow && minCol === maxCol) return null;

    let count = 0;
    let sum = 0;
    let numCount = 0;
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        const key = makeCellKey(r, c);
        const cell = activeTab.cells[key];
        if (!cell || cell.raw.trim() === '') continue;
        count++;
        const val = evaluateCellValue({
          nodes,
          nodeId: activeNodeId,
          tabId: activeTab.id,
          currentCellKey: key,
        });
        if (typeof val === 'number' && !Number.isNaN(val)) {
          sum += val;
          numCount++;
        }
      }
    }
    if (count === 0) return null;
    return { count, sum, numCount };
  }, [activeNodeId, activeTab, nodes, selection]);

  return (
    <div
      className="relative flex h-9 select-none items-center justify-between gap-2 border-t px-2"
      style={{
        backgroundColor: 'var(--bg-bottom-bar)',
        borderColor: 'var(--border-chrome)',
      }}
    >
      {/* Left: + Add Tab, All Sheets, Sheet Tabs */}
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto overscroll-none">
        <button
          onClick={addTab}
          title="Add sheet tab"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/10"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Plus size={16} />
        </button>

        <div className="relative">
          <button
            onClick={() => setShowAllSheets(!showAllSheets)}
            title="All sheets in this level"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/10"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Menu size={15} />
          </button>

          {showAllSheets && (
            <div
              className="animate-menu-pop absolute bottom-full left-0 z-50 mb-1.5 min-w-[180px] rounded-xl border py-1.5"
              style={{
                backgroundColor: 'var(--bg-menu)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-menu)',
              }}
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    switchTab(t.id);
                    setShowAllSheets(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-black/5"
                  style={{
                    color: t.id === activeTab?.id ? 'var(--text-accent)' : 'var(--text-primary)',
                    fontWeight: t.id === activeTab?.id ? 600 : 400,
                  }}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: t.color || 'transparent' }}
                  />
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="ml-1 flex items-center gap-0.5">
          {tabs.map((tab, tabIdx) => {
            const isActive = tab.id === activeTab?.id;
            const dragIdx = dragTabId ? tabs.findIndex((t) => t.id === dragTabId) : -1;
            const isDropTarget = dragOverTabId === tab.id && dragTabId !== null && dragTabId !== tab.id;
            const dropSide = dragIdx > tabIdx ? 'left' : 'right';

            return (
              <div
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                className="relative flex items-center"
              >
                {editingTabId === tab.id ? (
                  <input
                    autoFocus
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={() => {
                      renameTab(tab.id, nameDraft);
                      setEditingTabId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        renameTab(tab.id, nameDraft);
                        setEditingTabId(null);
                      } else if (e.key === 'Escape') {
                        setEditingTabId(null);
                      }
                    }}
                    className="h-7 w-24 rounded border px-2 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-selection)',
                      color: 'var(--text-primary)',
                    }}
                  />
                ) : (
                  <div
                    data-tab-id={tab.id}
                    draggable={menuTabId !== tab.id}
                    onDragStart={(e) => {
                      setDragTabId(tab.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', tab.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragTabId && dragTabId !== tab.id && dragOverTabId !== tab.id) {
                        setDragOverTabId(tab.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverTabId === tab.id) {
                        setDragOverTabId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const srcId = dragTabId || e.dataTransfer.getData('text/plain');
                      if (srcId && srcId !== tab.id) {
                        reorderTab(srcId, tab.id);
                      }
                      setDragTabId(null);
                      setDragOverTabId(null);
                    }}
                    onDragEnd={() => {
                      setDragTabId(null);
                      setDragOverTabId(null);
                    }}
                    onClick={() => switchTab(tab.id)}
                    onDoubleClick={() => {
                      setEditingTabId(tab.id);
                      setNameDraft(tab.name);
                    }}
                    title="Click to switch • Drag to reorder • Double-click to rename (Alt+↑/↓)"
                    className={`group relative flex h-8 cursor-grab active:cursor-grabbing items-center gap-1 rounded-t-md px-3 text-xs font-medium transition-colors ${
                      dragTabId === tab.id ? 'opacity-45' : ''
                    }`}
                    style={{
                      backgroundColor: isActive ? 'var(--bg-tab-active)' : 'transparent',
                      color: isActive ? 'var(--text-accent)' : 'var(--text-secondary)',
                      borderBottom: tab.color ? `3px solid ${tab.color}` : undefined,
                    }}
                  >
                    {isDropTarget && (
                      <span
                        className={`pointer-events-none absolute top-1 bottom-1 w-[2px] rounded-full ${
                          dropSide === 'left' ? 'left-0' : 'right-0'
                        }`}
                        style={{ backgroundColor: 'var(--border-selection)' }}
                      />
                    )}
                    {tab.starred && (
                      <Star size={10} fill="#fbbc04" color="#fbbc04" />
                    )}
                    <span>{tab.name}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuTabId(menuTabId === tab.id ? null : tab.id);
                      }}
                      className="rounded p-0.5 opacity-60 hover:bg-black/10 hover:opacity-100"
                    >
                      <ChevronDown size={12} />
                    </button>
                  </div>
                )}

                {menuTabId === tab.id && (
                  <div
                    className="animate-menu-pop absolute bottom-full left-0 z-50 mb-1 min-w-[170px] rounded-xl border py-1.5 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-menu)',
                      borderColor: 'var(--border-subtle)',
                      boxShadow: 'var(--shadow-menu)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <button
                      onClick={() => {
                        setMenuTabId(null);
                        setEditingTabId(tab.id);
                        setNameDraft(tab.name);
                      }}
                      className="flex w-full px-3 py-1.5 text-left hover:bg-black/5"
                    >
                      Rename
                    </button>
                    <button
                      onClick={() => {
                        setMenuTabId(null);
                        duplicateTab(tab.id);
                      }}
                      className="flex w-full px-3 py-1.5 text-left hover:bg-black/5"
                    >
                      Duplicate
                    </button>
                    <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
                    <div className="flex items-center gap-1.5 px-3 py-1.5">
                      {TAB_COLORS.map((c) => (
                        <button
                          key={c}
                          onClick={() => {
                            setTabColor(tab.id, c);
                            setMenuTabId(null);
                          }}
                          className="h-3.5 w-3.5 rounded-full border"
                          style={{ backgroundColor: c, borderColor: 'var(--border-subtle)' }}
                        />
                      ))}
                      <button
                        onClick={() => {
                          setTabColor(tab.id, undefined);
                          setMenuTabId(null);
                        }}
                        className="ml-auto text-[10px] opacity-70 hover:opacity-100"
                      >
                        Reset
                      </button>
                    </div>
                    {tabs.length > 1 && (
                      <>
                        <div
                          className="my-1 border-t"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        />
                        <button
                          onClick={() => {
                            setMenuTabId(null);
                            deleteTab(tab.id);
                          }}
                          className="flex w-full px-3 py-1.5 text-left hover:bg-black/5"
                          style={{ color: 'var(--text-danger)' }}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Wall: Stats (when range selected) + Active Cell & Breadcrumb Location */}
      <div className="flex shrink-0 items-center gap-2 pr-1 text-[11px]">
        {stats && (
          <div
            className="hidden md:flex items-center gap-2.5 border-r pr-2.5 font-medium"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <span>Count: {stats.count}</span>
            {stats.numCount > 0 && (
              <>
                <span>Sum: {Number(stats.sum.toFixed(4))}</span>
                <span>Avg: {Number((stats.sum / stats.numCount).toFixed(2))}</span>
              </>
            )}
          </div>
        )}

        {depth > 0 && (
          <button
            onClick={onZoomOutWithMorph}
            className="flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-colors"
            style={{
              backgroundColor: 'var(--bg-badge)',
              color: 'var(--text-badge)',
            }}
            title="Zoom out to parent cell (Ctrl+Alt+. or Alt+,)"
          >
            <ArrowUpLeft size={12} />
            <span>Back</span>
          </button>
        )}

        <div className="flex items-center gap-0.5 overflow-x-auto overscroll-none max-w-[42vw]">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.nodeId}>
                {idx > 0 && (
                  <ChevronRight
                    size={12}
                    className="shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  />
                )}
                <button
                  onClick={() => jumpToBreadcrumb(idx)}
                  className="animate-breadcrumb-in flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors"
                  style={{
                    backgroundColor: isLast ? 'var(--bg-toolbar-active)' : 'transparent',
                    color: isLast ? 'var(--text-accent)' : 'var(--text-secondary)',
                    fontWeight: isLast ? 600 : 400,
                  }}
                >
                  {idx === 0 ? <Home size={11} /> : <Layers size={11} />}
                  <span className="max-w-[140px] truncate">{crumb.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <span
          className="rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-subtle)',
          }}
          title="Current active cell / range"
        >
          {activeCellRef}
        </span>
      </div>
    </div>
  );
};
