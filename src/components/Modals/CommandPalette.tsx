import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Layers, Search, Star, X } from 'lucide-react';
import { isNodeEffectivelyEmpty, useWorkbookStore } from '../../store/useWorkbookStore';
import { formatCellRef, parseCellKey } from '../../utils/coords';
import type { SheetNode } from '../../types/sheet';

interface SearchResult {
  nodeId: string;
  tabId: string;
  tabName: string;
  row?: number;
  col?: number;
  title: string;
  path: string;
  hasSubSheet: boolean;
  isStarred: boolean;
}

function getNestedPathString(
  nodes: Record<string, SheetNode>,
  nodeId: string | undefined,
  includeSelf = true
): string {
  if (!nodeId || nodeId === 'root') return '';
  const parts: string[] = [];
  let curr: SheetNode | undefined = includeSelf
    ? nodes[nodeId]
    : nodes[nodeId]?.parentNodeId
      ? nodes[nodes[nodeId].parentNodeId!]
      : undefined;
  const seen = new Set<string>();
  while (curr && curr.id !== 'root' && !seen.has(curr.id)) {
    seen.add(curr.id);
    parts.unshift(curr.title);
    curr = curr.parentNodeId ? nodes[curr.parentNodeId] : undefined;
  }
  return parts.join(' › ');
}

export const CommandPalette: React.FC = () => {
  const { commandPaletteOpen, setCommandPaletteOpen, nodes, jumpToNode } = useWorkbookStore();
  const [query, setQuery] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      setStarredOnly(false);
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [commandPaletteOpen]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const out: SearchResult[] = [];

    for (const node of Object.values(nodes)) {
      if (node.id !== 'root' && isNodeEffectivelyEmpty(nodes, node.id)) continue;
      const isRootNode = node.id === 'root';
      const parentNestedPath = isRootNode ? '' : getNestedPathString(nodes, node.id, false);
      const cellLocationPath = isRootNode ? '' : getNestedPathString(nodes, node.id, true);

      // Match individual tabs/sheets
      for (const tab of node.tabs) {
        if (starredOnly && !tab.starred) continue;
        const tabDisplayTitle = isRootNode
          ? tab.name
          : node.tabs.length > 1
            ? `${node.title} · ${tab.name}`
            : node.title;
        // Vault/root title ONLY appears for top-level parent tabs (Sheet1, Sheet2, etc.)
        const displayPath = isRootNode ? node.title : parentNestedPath;
        if (!q || tabDisplayTitle.toLowerCase().includes(q) || displayPath.toLowerCase().includes(q)) {
          out.push({
            nodeId: node.id,
            tabId: tab.id,
            tabName: tab.name,
            title: tabDisplayTitle,
            path: displayPath,
            hasSubSheet: true,
            isStarred: Boolean(tab.starred),
          });
        }
      }

      // Match individual cells across all tabs (only when Starred sheet filter is off)
      if (!starredOnly) {
        for (const tab of node.tabs) {
          for (const [key, cell] of Object.entries(tab.cells)) {
            const cellTitle = cell.title || '';
            const cellRaw = cell.raw || '';
            if (!cellTitle && !cellRaw) continue;
            const haystack = `${cellTitle}\n${cellRaw}`.toLowerCase();
            if (!q || haystack.includes(q)) {
              const { row, col } = parseCellKey(key);
              const ref = formatCellRef(row, col);
              out.push({
                nodeId: node.id,
                tabId: tab.id,
                tabName: tab.name,
                row,
                col,
                title: cellTitle ? `${cellTitle} (${ref} in ${tab.name})` : `${ref} in ${tab.name}`,
                path: cellLocationPath,
                hasSubSheet: Boolean(cell.subSheetNodeId),
                isStarred: false,
              });
            }
            if (out.length >= 60) break;
          }
          if (out.length >= 60) break;
        }
      }
      if (out.length >= 60) break;
    }

    return out
      .sort((a, b) => Number(b.isStarred) - Number(a.isStarred))
      .slice(0, 40);
  }, [nodes, query, starredOnly]);

  if (!commandPaletteOpen) return null;

  const handleSelect = (res: SearchResult) => {
    setCommandPaletteOpen(false);
    jumpToNode(
      res.nodeId,
      res.tabId,
      res.row !== undefined && res.col !== undefined ? { row: res.row, col: res.col } : undefined
    );
  };

  return (
    <div
      onMouseDown={() => setCommandPaletteOpen(false)}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 pt-20 backdrop-blur-[1px] p-4"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-xl overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: 'var(--bg-menu)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div
          className="flex items-center gap-2.5 border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search size={17} style={{ color: 'var(--text-muted)' }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCommandPaletteOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && results[activeIndex]) {
                e.preventDefault();
                handleSelect(results[activeIndex]);
              }
            }}
            placeholder="Search any note, cell, or nested spreadsheet in your Vault…"
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={() => {
              setStarredOnly((v) => !v);
              setActiveIndex(0);
            }}
            aria-pressed={starredOnly}
            title="Filter to starred sheets"
            className="flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
            style={{
              backgroundColor: starredOnly ? 'var(--bg-toolbar-active)' : 'transparent',
              borderColor: starredOnly ? 'var(--border-selection)' : 'var(--border-subtle)',
              color: starredOnly ? 'var(--text-accent)' : 'var(--text-secondary)',
            }}
          >
            <Star
              size={11}
              fill={starredOnly ? '#fbbc04' : 'none'}
              color={starredOnly ? '#fbbc04' : 'currentColor'}
            />
            <span>Starred</span>
          </button>
          <button
            onClick={() => setCommandPaletteOpen(false)}
            className="rounded-full p-1 hover:bg-black/10"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No matching notes or sheets found.
            </div>
          ) : (
            results.map((res, idx) => (
              <button
                key={`${res.nodeId}-${res.tabId}-${res.row ?? 'n'}-${res.col ?? 'n'}-${idx}`}
                onClick={() => handleSelect(res)}
                onMouseEnter={() => setActiveIndex(idx)}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors"
                style={{
                  backgroundColor:
                    idx === activeIndex ? 'var(--bg-toolbar-active)' : 'transparent',
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {res.isStarred ? (
                      <Star size={12} fill="#fbbc04" color="#fbbc04" />
                    ) : (
                      res.hasSubSheet && (
                        <Layers size={13} style={{ color: 'var(--text-accent)' }} />
                      )
                    )}
                    <span
                      className="truncate text-xs font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {res.title}
                    </span>
                    {res.path && (
                      <span
                        className="truncate text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {res.path}
                      </span>
                    )}
                  </div>
                </div>

                {idx === activeIndex && (
                  <CornerDownLeft size={14} style={{ color: 'var(--text-accent)' }} />
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
