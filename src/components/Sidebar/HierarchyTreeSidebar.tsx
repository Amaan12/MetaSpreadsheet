import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Home, Layers, Pin, Star, X } from 'lucide-react';
import { countSubSheetItems, isNodeEffectivelyEmpty, useWorkbookStore } from '../../store/useWorkbookStore';
import type { SheetNode } from '../../types/sheet';

interface TreeItemProps {
  node: SheetNode;
  nodes: Record<string, SheetNode>;
  activeNodeId: string;
  depth: number;
  onJump: (nodeId: string, tabId?: string) => void;
  onToggleStar: (nodeId: string, tabId: string) => void;
}

const TreeItem: React.FC<TreeItemProps> = ({
  node,
  nodes,
  activeNodeId,
  depth,
  onJump,
  onToggleStar,
}) => {
  const [expanded, setExpanded] = useState(true);

  const children = Object.values(nodes)
    .filter(
      (n) =>
        n.parentNodeId === node.id &&
        (!isNodeEffectivelyEmpty(nodes, n.id) || n.id === activeNodeId)
    )
    .sort((a, b) => a.title.localeCompare(b.title));

  const isActive = node.id === activeNodeId;
  const itemCount = countSubSheetItems(nodes, node.id);
  const nodeTab = node.tabs.find((t) => t.id === node.activeTabId) || node.tabs[0];
  const hasStarredTab = node.tabs.some((t) => t.starred);

  return (
    <div>
      <div
        onClick={() => onJump(node.id)}
        className="group flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs transition-colors"
        style={{
          paddingLeft: `${8 + depth * 14}px`,
          backgroundColor: isActive ? 'var(--bg-toolbar-active)' : 'transparent',
          color: isActive ? 'var(--text-accent)' : 'var(--text-primary)',
          fontWeight: isActive ? 600 : 400,
        }}
      >
        {children.length > 0 ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="rounded p-0.5 hover:bg-black/10"
          >
            {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        ) : (
          <span className="w-4" />
        )}

        {depth === 0 ? <Home size={13} /> : <Layers size={13} />}
        <span className="flex-1 truncate">{node.title}</span>

        {nodeTab && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar(node.id, nodeTab.id);
            }}
            title={hasStarredTab ? 'Unstar sheet' : 'Star & pin sheet'}
            aria-label={hasStarredTab ? `Unstar ${node.title}` : `Star ${node.title}`}
            className={`rounded p-0.5 transition-opacity hover:bg-black/10 ${
              hasStarredTab ? 'opacity-100' : 'opacity-0 group-hover:opacity-70'
            }`}
          >
            <Star
              size={11}
              fill={hasStarredTab ? '#fbbc04' : 'none'}
              color={hasStarredTab ? '#fbbc04' : 'var(--text-muted)'}
            />
          </button>
        )}

        <span
          className="rounded-full px-1.5 py-0.5 text-[10px]"
          style={{
            backgroundColor: 'var(--bg-toolbar)',
            color: 'var(--text-muted)',
          }}
        >
          {itemCount}
        </span>
      </div>

      {expanded &&
        children.map((child) => (
          <TreeItem
            key={child.id}
            node={child}
            nodes={nodes}
            activeNodeId={activeNodeId}
            depth={depth + 1}
            onJump={onJump}
            onToggleStar={onToggleStar}
          />
        ))}
    </div>
  );
};

export const HierarchyTreeSidebar: React.FC = () => {
  const { sidebarOpen, setSidebarOpen, nodes, manifest, activeNodeId, jumpToNode, toggleStarred } =
    useWorkbookStore();

  if (!sidebarOpen) return null;

  const rootNode = nodes[manifest.rootNodeId];
  const nonEmptyCount = Object.values(nodes).filter(
    (n) => n.id === manifest.rootNodeId || !isNodeEffectivelyEmpty(nodes, n.id)
  ).length;

  const starredEntries: { node: SheetNode; tabId: string; tabName: string; label: string; count: number }[] = [];
  for (const node of Object.values(nodes)) {
    if (node.id !== manifest.rootNodeId && isNodeEffectivelyEmpty(nodes, node.id)) continue;
    for (const tab of node.tabs) {
      if (!tab.starred) continue;
      const label =
        node.id === manifest.rootNodeId
          ? node.tabs.length > 1
            ? `${node.title} · ${tab.name}`
            : tab.name
          : node.tabs.length > 1
            ? `${node.title} · ${tab.name}`
            : node.title;
      starredEntries.push({
        node,
        tabId: tab.id,
        tabName: tab.name,
        label,
        count: Object.keys(tab.cells).length,
      });
    }
  }

  return (
    <aside
      className="flex w-64 shrink-0 flex-col border-r"
      style={{
        backgroundColor: 'var(--bg-chrome)',
        borderColor: 'var(--border-chrome)',
      }}
    >
      <div
        className="flex items-center justify-between border-b px-3 py-2"
        style={{ borderColor: 'var(--border-chrome)' }}
      >
        <div>
          <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            Hierarchy Map
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {nonEmptyCount} sheet{nonEmptyCount === 1 ? '' : 's'}
          </div>
        </div>
        <button
          onClick={() => setSidebarOpen(false)}
          className="rounded-full p-1 hover:bg-black/10"
          style={{ color: 'var(--text-muted)' }}
        >
          <X size={15} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {starredEntries.length > 0 && (
          <div className="mb-2 border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <div
              className="mb-1 flex items-center gap-1 px-2 text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              <Pin size={10} />
              <span>Starred &amp; Pinned</span>
            </div>
            {starredEntries.map((item) => {
              const isItemActive =
                item.node.id === activeNodeId && item.node.activeTabId === item.tabId;
              return (
                <div
                  key={`pin-${item.node.id}-${item.tabId}`}
                  onClick={() => jumpToNode(item.node.id, item.tabId)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs transition-colors"
                  style={{
                    backgroundColor: isItemActive ? 'var(--bg-toolbar-active)' : 'transparent',
                    color: isItemActive ? 'var(--text-accent)' : 'var(--text-primary)',
                    fontWeight: isItemActive ? 600 : 400,
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleStarred(item.node.id, item.tabId);
                    }}
                    title="Unstar pinned sheet"
                    aria-label={`Unstar ${item.label}`}
                    className="rounded p-0.5 hover:bg-black/10"
                  >
                    <Star size={12} fill="#fbbc04" color="#fbbc04" />
                  </button>
                  <span className="flex-1 truncate">{item.label}</span>
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px]"
                    style={{
                      backgroundColor: 'var(--bg-toolbar)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {item.count}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {rootNode && (
          <TreeItem
            node={rootNode}
            nodes={nodes}
            activeNodeId={activeNodeId}
            depth={0}
            onJump={(id, tId) => jumpToNode(id, tId)}
            onToggleStar={(nId, tId) => toggleStarred(nId, tId)}
          />
        )}
      </div>
    </aside>
  );
};
