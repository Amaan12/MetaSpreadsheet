import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  FolderOpen,
  Keyboard,
  Loader2,
  Palette,
  PanelLeft,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { exportTabAsCsv } from '../../vault/vaultAdapter';
import type { SheetNode, ThemeMode, VaultManifest } from '../../types/sheet';

const THEMES: Array<{ id: ThemeMode; label: string; swatch: string; accent: string }> = [
  { id: 'light', label: 'Sheets Light', swatch: '#ffffff', accent: '#0b57d0' },
  { id: 'sepia', label: 'Warm Paper', swatch: '#fbf8f1', accent: '#b45309' },
  { id: 'mint', label: 'Sage Mint', swatch: '#f8fcf9', accent: '#0f766e' },
  { id: 'lavender', label: 'Lavender Mist', swatch: '#fbfaff', accent: '#6d28d9' },
  { id: 'slate', label: 'Slate Dusk', swatch: '#151a23', accent: '#60a5fa' },
  { id: 'dark', label: 'Obsidian Midnight', swatch: '#131416', accent: '#8ab4f8' },
];

interface MenuItem {
  label: string;
  shortcut?: string;
  action: () => void;
  dividerAfter?: boolean;
}

export const HeaderBar: React.FC = () => {
  const {
    manifest,
    nodes,
    activeNodeId,
    vaultAdapter,
    saveStatus,
    syncStatus,
    sidebarOpen,
    selection,
    setWorkbookTitle,
    toggleStarred,
    reloadFromVault,
    setTheme,
    toggleGridlines,
    setZoomPercent,
    setShowVaultModal,
    setSidebarOpen,
    setCommandPaletteOpen,
    setShortcutsOpen,
    importFullSnapshot,
    undo,
    redo,
    clearSelectionValues,
    clearSelectionFormatting,
    insertRowAt,
    insertColAt,
    addTab,
    zoomIntoCell,
    openDropdownEditor,
    applyStyleToSelection,
    mergeSelectedCells,
    setFrozen,
    copySelection,
    pasteFromClipboard,
  } = useWorkbookStore();

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(manifest.title);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitleDraft(manifest.title);
  }, [manifest.title]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const activeNode = nodes[activeNodeId];
  const activeTab =
    activeNode?.tabs.find((t) => t.id === activeNode.activeTabId) || activeNode?.tabs[0];
  const isCurrentSheetStarred = Boolean(activeTab?.starred);

  const downloadFile = (filename: string, content: string, mime = 'application/json') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ manifest, nodes }, null, 2);
    const safeName = manifest.title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase() || 'vault';
    downloadFile(`${safeName}.metasheet.json`, payload);
    showToast('Exported .metasheet.json');
  };

  const handleExportCsv = () => {
    if (!activeTab) return;
    const csv = exportTabAsCsv(activeTab);
    downloadFile(`${activeTab.name}.csv`, csv, 'text/csv');
    showToast(`Exported ${activeTab.name}.csv`);
  };

  const handleExportMarkdownTree = async () => {
    if (vaultAdapter?.exportMarkdownTree) {
      const count = await vaultAdapter.exportMarkdownTree({ manifest, nodes });
      showToast(`Exported ${count} Markdown files into Vault/exports/markdown/`);
    } else {
      showToast('Markdown folder export requires a Folder Vault');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as {
        manifest: VaultManifest;
        nodes: Record<string, SheetNode>;
      };
      if (parsed.manifest && parsed.nodes) {
        await importFullSnapshot(parsed.manifest, parsed.nodes);
        showToast('Imported backup into vault');
      }
    } catch {
      showToast('Invalid .metasheet.json file');
    }
    e.target.value = '';
  };

  const activeTheme: ThemeMode = manifest.theme || 'light';

  const menus: Record<string, MenuItem[]> = {
    File: [
      { label: 'Switch / Open Vault Folder…', action: () => setShowVaultModal(true), dividerAfter: true },
      { label: 'Export Vault (.metasheet.json)', action: handleExportJson },
      { label: 'Import Backup (.metasheet.json)', action: () => importInputRef.current?.click() },
      { label: 'Export Current Tab (.csv)', action: handleExportCsv },
      { label: 'Export Vault as Markdown Tree', action: handleExportMarkdownTree },
    ],
    Edit: [
      { label: 'Undo', shortcut: 'Ctrl+Z', action: undo },
      { label: 'Redo', shortcut: 'Ctrl+Y', action: redo, dividerAfter: true },
      {
        label: 'Cut',
        shortcut: 'Ctrl+X',
        action: () => {
          const { tsv } = copySelection(true);
          navigator.clipboard?.writeText(tsv).catch(() => {});
        },
      },
      {
        label: 'Copy',
        shortcut: 'Ctrl+C',
        action: () => {
          const { tsv } = copySelection(false);
          navigator.clipboard?.writeText(tsv).catch(() => {});
        },
      },
      {
        label: 'Paste',
        shortcut: 'Ctrl+V',
        action: async () => {
          let text = '';
          try {
            text = (await navigator.clipboard?.readText()) || '';
          } catch {
            text = '';
          }
          pasteFromClipboard(text || undefined);
        },
        dividerAfter: true,
      },
      { label: 'Delete cell values', shortcut: 'Del', action: clearSelectionValues },
      { label: 'Clear formatting', action: clearSelectionFormatting },
    ],
    View: [
      {
        label: sidebarOpen ? '✓ Hierarchy Tree Sidebar' : 'Hierarchy Tree Sidebar',
        shortcut: 'Ctrl+B',
        action: () => setSidebarOpen(!sidebarOpen),
      },
      {
        label: manifest.showGridlines !== false ? '✓ Show Gridlines' : 'Show Gridlines',
        action: toggleGridlines,
        dividerAfter: true,
      },
      ...THEMES.map((t, i) => ({
        label: `${activeTheme === t.id ? '✓ ' : ''}Theme: ${t.label}`,
        action: () => setTheme(t.id),
        dividerAfter: i === THEMES.length - 1,
      })),
      {
        label: 'Freeze top row',
        action: () => setFrozen(activeTab?.frozenRows ? 0 : 1, activeTab?.frozenCols || 0),
      },
      {
        label: 'Freeze first column',
        action: () => setFrozen(activeTab?.frozenRows || 0, activeTab?.frozenCols ? 0 : 1),
        dividerAfter: true,
      },
      { label: 'Zoom 100%', action: () => setZoomPercent(100) },
      { label: 'Zoom 125%', action: () => setZoomPercent(125) },
    ],
    Insert: [
      {
        label: 'Dropdown',
        action: () => openDropdownEditor(),
      },
      {
        label: 'Open / Create Nested Sheet in Cell',
        shortcut: 'Alt+.',
        action: () => zoomIntoCell(selection.anchor.row, selection.anchor.col),
        dividerAfter: true,
      },
      { label: 'Row above', action: () => insertRowAt(selection.anchor.row) },
      { label: 'Row below', action: () => insertRowAt(selection.anchor.row + 1) },
      { label: 'Column left', action: () => insertColAt(selection.anchor.col) },
      { label: 'Column right', action: () => insertColAt(selection.anchor.col + 1), dividerAfter: true },
      { label: 'New bottom sheet tab', action: addTab },
    ],
    Format: [
      { label: 'Bold', shortcut: 'Ctrl+B', action: () => applyStyleToSelection({ bold: true }) },
      { label: 'Italic', shortcut: 'Ctrl+I', action: () => applyStyleToSelection({ italic: true }) },
      { label: 'Strikethrough', action: () => applyStyleToSelection({ strikethrough: true }), dividerAfter: true },
      { label: 'Text Wrap', action: () => applyStyleToSelection({ wrap: 'wrap' }) },
      { label: 'Text Overflow', action: () => applyStyleToSelection({ wrap: 'overflow' }) },
      { label: 'Text Clip', action: () => applyStyleToSelection({ wrap: 'clip' }), dividerAfter: true },
      { label: 'Merge / Unmerge Cells', action: mergeSelectedCells },
      { label: 'Clear formatting', action: clearSelectionFormatting },
    ],
    Tools: [
      { label: 'Search across entire Vault', shortcut: 'Ctrl+K', action: () => setCommandPaletteOpen(true) },
      { label: 'Toggle Hierarchy Map', action: () => setSidebarOpen(!sidebarOpen) },
    ],
    Help: [
      { label: 'Keyboard Shortcuts & Meta Guide', shortcut: '?', action: () => setShortcutsOpen(true) },
    ],
  };

  return (
    <header
      className="relative flex select-none items-center justify-between px-3 pt-2 pb-1.5"
      style={{ backgroundColor: 'var(--bg-chrome)' }}
    >
      {/* Left: Sheets Icon + Title + Menu Bar */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={() => setShowVaultModal(true)}
          title="MetaSpreadsheet Vault"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform hover:scale-105"
        >
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
            <rect x="4" y="2" width="24" height="28" rx="3.5" fill="var(--sheets-green)" />
            <path d="M20 2L28 10H22C20.9 10 20 9.1 20 8V2Z" fill="#0A7B43" />
            <rect x="8.5" y="13" width="15" height="12" rx="1" stroke="white" strokeWidth="1.6" />
            <line x1="8.5" y1="17.5" x2="23.5" y2="17.5" stroke="white" strokeWidth="1.4" />
            <line x1="15" y1="13" x2="15" y2="25" stroke="white" strokeWidth="1.4" />
            <rect x="16" y="18.5" width="6.5" height="5.5" fill="white" fillOpacity="0.35" />
          </svg>
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {editingTitle ? (
              <input
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => {
                  setEditingTitle(false);
                  setWorkbookTitle(titleDraft);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setEditingTitle(false);
                    setWorkbookTitle(titleDraft);
                  } else if (e.key === 'Escape') {
                    setEditingTitle(false);
                    setTitleDraft(manifest.title);
                  }
                }}
                className="rounded border px-1.5 py-0.5 text-[17px] font-normal outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-selection)',
                  color: 'var(--text-primary)',
                }}
              />
            ) : (
              <button
                onClick={() => setEditingTitle(true)}
                className="truncate rounded px-1.5 py-0.5 text-[17px] font-normal transition-colors hover:bg-black/5"
                style={{ color: 'var(--text-primary)' }}
              >
                {manifest.title}
              </button>
            )}

            <button
              type="button"
              onClick={() => toggleStarred()}
              className="rounded-full p-1 transition-colors hover:bg-black/5"
              title={isCurrentSheetStarred ? 'Unstar current sheet' : 'Star & pin current sheet'}
              aria-label={isCurrentSheetStarred ? 'Unstar current sheet' : 'Star current sheet'}
            >
              <Star
                size={15}
                fill={isCurrentSheetStarred ? '#fbbc04' : 'none'}
                color={isCurrentSheetStarred ? '#fbbc04' : 'var(--text-muted)'}
              />
            </button>

            <span
              className="hidden sm:inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
              style={{ color: 'var(--text-muted)' }}
              title={vaultAdapter ? `Active vault: ${vaultAdapter.vaultName}` : 'No vault'}
            >
              {saveStatus === 'saving' ? (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <CheckCircle2 size={12} style={{ color: 'var(--sheets-green)' }} />
                  {vaultAdapter?.vaultName || 'Saved'}
                </>
              )}
            </span>

            <button
              type="button"
              disabled={!vaultAdapter || syncStatus === 'syncing'}
              onClick={async () => {
                const ok = await reloadFromVault();
                showToast(ok ? 'Synced latest changes from vault' : 'Sync failed');
              }}
              title="Sync / reload notes and sheets edited on disk"
              aria-label="Sync from vault"
              className="rounded-full p-1 transition-colors hover:bg-black/5 disabled:opacity-40"
              style={{ color: 'var(--text-muted)' }}
            >
              <RefreshCw
                size={14}
                className={syncStatus === 'syncing' ? 'animate-spin' : undefined}
              />
            </button>
          </div>

          {/* Menu Bar */}
          <div ref={menuRef} className="relative flex items-center gap-0.5 -ml-1">
            {Object.keys(menus).map((name) => (
              <div key={name} className="relative">
                <button
                  onClick={() => setOpenMenu(openMenu === name ? null : name)}
                  onMouseEnter={() => {
                    if (openMenu) setOpenMenu(name);
                  }}
                  className="rounded px-2 py-0.5 text-[13px] transition-colors"
                  style={{
                    backgroundColor: openMenu === name ? 'var(--bg-toolbar-hover)' : 'transparent',
                    color: 'var(--text-primary)',
                  }}
                >
                  {name}
                </button>

                {openMenu === name && (
                  <div
                    className="animate-menu-pop absolute left-0 top-full z-50 mt-0.5 min-w-[240px] rounded-lg border py-1.5"
                    style={{
                      backgroundColor: 'var(--bg-menu)',
                      borderColor: 'var(--border-subtle)',
                      boxShadow: 'var(--shadow-menu)',
                    }}
                  >
                    {menus[name].map((item, idx) => (
                      <React.Fragment key={idx}>
                        <button
                          onClick={() => {
                            setOpenMenu(null);
                            item.action();
                          }}
                          className="flex w-full items-center justify-between px-3.5 py-1.5 text-left text-[13px] transition-colors"
                          style={{ color: 'var(--text-primary)' }}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.backgroundColor = 'var(--bg-menu-hover)')
                          }
                          onMouseLeave={(e) =>
                            (e.currentTarget.style.backgroundColor = 'transparent')
                          }
                        >
                          <span>{item.label}</span>
                          {item.shortcut && (
                            <span className="ml-4 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {item.shortcut}
                            </span>
                          )}
                        </button>
                        {item.dividerAfter && (
                          <div
                            className="my-1 border-t"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Sidebar, Search, Theme, Shortcuts, Vault Pill */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          title="Toggle Hierarchy Tree Sidebar"
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors"
          style={{
            backgroundColor: sidebarOpen ? 'var(--bg-toolbar-active)' : 'transparent',
            color: sidebarOpen ? 'var(--text-accent)' : 'var(--text-secondary)',
          }}
        >
          <PanelLeft size={16} />
          <span className="hidden md:inline">Hierarchy</span>
        </button>

        <button
          onClick={() => setCommandPaletteOpen(true)}
          title="Search entire Vault (Ctrl+K)"
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs transition-colors hover:bg-black/5"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Search size={16} />
          <span className="hidden lg:inline">Ctrl+K</span>
        </button>

        <div ref={themeRef} className="relative">
          <button
            onClick={() => setThemeOpen(!themeOpen)}
            title="Choose theme shade / tint"
            className="flex items-center gap-1 rounded-full p-2 transition-colors hover:bg-black/5"
            style={{
              backgroundColor: themeOpen ? 'var(--bg-toolbar-active)' : 'transparent',
              color: themeOpen ? 'var(--text-accent)' : 'var(--text-secondary)',
            }}
          >
            <Palette size={16} />
          </button>

          {themeOpen && (
            <div
              className="animate-menu-pop absolute right-0 top-full z-50 mt-1.5 w-52 rounded-xl border p-2"
              style={{
                backgroundColor: 'var(--bg-menu)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-menu)',
              }}
            >
              <div
                className="mb-1.5 px-1.5 text-[10px] font-semibold uppercase tracking-wide"
                style={{ color: 'var(--text-muted)' }}
              >
                Themes &amp; Tints
              </div>
              {THEMES.map((t) => {
                const selected = activeTheme === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setTheme(t.id);
                      setThemeOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-black/5"
                    style={{
                      backgroundColor: selected ? 'var(--bg-toolbar-active)' : 'transparent',
                      color: selected ? 'var(--text-accent)' : 'var(--text-primary)',
                      fontWeight: selected ? 600 : 400,
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-4 w-4 rounded-full border"
                        style={{
                          backgroundColor: t.swatch,
                          borderColor: t.accent,
                          boxShadow: `inset 0 0 0 2px ${t.accent}33`,
                        }}
                      />
                      <span>{t.label}</span>
                    </span>
                    {selected && <Check size={13} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          onClick={() => setShortcutsOpen(true)}
          title="Keyboard Shortcuts"
          className="rounded-full p-2 transition-colors hover:bg-black/5"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Keyboard size={16} />
        </button>

        <button
          onClick={() => setShowVaultModal(true)}
          className="ml-1 flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors"
          style={{
            backgroundColor: 'var(--share-pill-bg)',
            color: 'var(--share-pill-text)',
          }}
        >
          <FolderOpen size={15} />
          <span>Vault</span>
        </button>
      </div>

      <input
        ref={importInputRef}
        type="file"
        accept=".json,.metasheet.json"
        className="hidden"
        onChange={handleImportFile}
      />

      {toast && (
        <div
          className="animate-modal-pop fixed bottom-12 right-5 z-50 rounded-lg px-4 py-2 text-xs font-medium text-white shadow-lg"
          style={{ backgroundColor: '#202124' }}
        >
          {toast}
        </div>
      )}
    </header>
  );
};
