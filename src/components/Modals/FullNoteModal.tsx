import React, { useEffect, useRef, useState } from 'react';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import type { BacklinkMatch } from '../../types/sheet';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { formatCellRef, makeCellKey } from '../../utils/coords';
import {
  applySmartNewline,
  extractWikilinkQueryBeforeCursor,
  togglePrefixOnLines,
  wrapSelectionMarkdown,
} from '../../utils/markdown';
import { createObsidianLivePreview, fullNoteEditorTheme } from './obsidianLivePreview';

interface WikiAutocompleteState {
  query: string;
  from: number;
  to: number;
  matches: BacklinkMatch[];
  activeIdx: number;
}

export const FullNoteModal: React.FC = () => {
  const editingCell = useWorkbookStore((s) => s.editingCell);
  const fullNoteModalOpen = useWorkbookStore((s) => s.fullNoteModalOpen);
  const editingTitleDraft = useWorkbookStore((s) => s.editingTitleDraft);
  const setEditingTitleDraft = useWorkbookStore((s) => s.setEditingTitleDraft);
  const setEditingDraft = useWorkbookStore((s) => s.setEditingDraft);
  const setFullNoteModalOpen = useWorkbookStore((s) => s.setFullNoteModalOpen);
  const commitEditing = useWorkbookStore((s) => s.commitEditing);
  const resolveAssetUrl = useWorkbookStore((s) => s.resolveAssetUrl);
  const setLightboxSrc = useWorkbookStore((s) => s.setLightboxSrc);
  const nodes = useWorkbookStore((s) => s.nodes);
  const activeNodeId = useWorkbookStore((s) => s.activeNodeId);

  const titleInputRef = useRef<HTMLInputElement>(null);
  const editorHostRef = useRef<HTMLDivElement>(null);
  const editorViewRef = useRef<EditorView | null>(null);
  const lastEnterHandledAtRef = useRef(0);
  const [wikiMenu, setWikiMenu] = useState<WikiAutocompleteState | null>(null);
  const wikiMenuRef = useRef<WikiAutocompleteState | null>(null);
  wikiMenuRef.current = wikiMenu;

  const isOpen = Boolean(editingCell && fullNoteModalOpen);

  const activeNode = nodes[activeNodeId];
  const activeTab =
    activeNode?.tabs.find((t) => t.id === activeNode.activeTabId) || activeNode?.tabs[0];
  const cell =
    editingCell && activeTab
      ? activeTab.cells[makeCellKey(editingCell.row, editingCell.col)]
      : undefined;
  const cellRefLabel = editingCell ? formatCellRef(editingCell.row, editingCell.col) : '';

  const applyWikiCompletion = (match: BacklinkMatch) => {
    const view = editorViewRef.current;
    const menu = wikiMenuRef.current;
    if (!view || !menu) return;
    const insertion = `[[${match.title}]]`;
    view.dispatch({
      changes: { from: menu.from, to: menu.to, insert: insertion },
      selection: { anchor: menu.from + insertion.length },
      scrollIntoView: true,
    });
    setWikiMenu(null);
    view.focus();
  };

  const applyWikiCompletionRef = useRef(applyWikiCompletion);
  applyWikiCompletionRef.current = applyWikiCompletion;

  useEffect(() => {
    if (!isOpen || !editorHostRef.current) return;

    const initialDoc = useWorkbookStore.getState().editingDraft;
    setWikiMenu(null);

    const updateWikiMenu = (view: EditorView) => {
      const sel = view.state.selection.main;
      if (!sel.empty) {
        setWikiMenu(null);
        return;
      }
      const stub = extractWikilinkQueryBeforeCursor(view.state.doc.toString(), sel.head);
      if (!stub) {
        setWikiMenu(null);
        return;
      }
      const qLower = stub.query.trim().toLowerCase();
      const all = useWorkbookStore.getState().getTitledCells();
      const filtered = qLower ? all.filter((m) => m.title.toLowerCase().includes(qLower)) : all;
      setWikiMenu((prev) => ({
        query: stub.query,
        from: stub.from,
        to: stub.to,
        matches: filtered.slice(0, 12),
        activeIdx:
          prev && prev.query === stub.query
            ? Math.min(prev.activeIdx, Math.max(0, filtered.length - 1))
            : 0,
      }));
    };

    const applyDocTransform = (
      view: EditorView,
      fn: (t: string, s: number, e: number) => { nextText: string; nextStart: number; nextEnd: number }
    ) => {
      const sel = view.state.selection.main;
      const docStr = view.state.doc.toString();
      const { nextText, nextStart, nextEnd } = fn(docStr, sel.from, sel.to);
      view.dispatch({
        changes: { from: 0, to: docStr.length, insert: nextText },
        selection: { anchor: nextStart, head: nextEnd },
      });
      return true;
    };

    const insertImageIntoEditor = async (view: EditorView, blob: Blob) => {
      const ext = blob.type.split('/')[1] || 'png';
      const relPath = await useWorkbookStore.getState().saveImageAsset(blob, ext);
      const sel = view.state.selection.main;
      const docStr = view.state.doc.toString();
      const prefix = sel.from > 0 && docStr[sel.from - 1] !== '\n' ? '\n' : '';
      const snippet = `${prefix}![image](${relPath})\n`;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: snippet },
        selection: { anchor: sel.from + snippet.length },
        scrollIntoView: true,
      });
    };

    const insertSmartNewline = (view: EditorView) => {
      lastEnterHandledAtRef.current = Date.now();
      const menu = wikiMenuRef.current;
      if (menu && menu.matches.length > 0) {
        const pick = menu.matches[menu.activeIdx] || menu.matches[0];
        applyWikiCompletionRef.current(pick);
        return true;
      }
      const sel = view.state.selection.main;
      const line = view.state.doc.lineAt(sel.from);
      const relStart = sel.from - line.from;
      const relEnd = sel.to <= line.to ? sel.to - line.from : line.text.length;
      const { nextText, nextCursor } = applySmartNewline(line.text, relStart, relEnd);
      view.dispatch({
        changes: { from: line.from, to: Math.max(line.to, sel.to), insert: nextText },
        selection: { anchor: line.from + nextCursor },
        scrollIntoView: true,
      });
      return true;
    };

    const liveExtension = createObsidianLivePreview({
      resolveAssetUrl: (p) => resolveAssetUrl(p),
      onOpenLightbox: (url) => setLightboxSrc(url),
    });

    const modalKeymap = Prec.highest(
      keymap.of([
        {
          key: 'Mod-Enter',
          run: () => {
            setFullNoteModalOpen(false);
            return true;
          },
        },
        {
          key: 'Escape',
          run: () => {
            if (wikiMenuRef.current) {
              setWikiMenu(null);
              return true;
            }
            commitEditing();
            return true;
          },
        },
        {
          key: 'ArrowDown',
          run: () => {
            const menu = wikiMenuRef.current;
            if (menu && menu.matches.length > 0) {
              setWikiMenu((prev) =>
                prev ? { ...prev, activeIdx: (prev.activeIdx + 1) % prev.matches.length } : null
              );
              return true;
            }
            return false;
          },
        },
        {
          key: 'ArrowUp',
          run: () => {
            const menu = wikiMenuRef.current;
            if (menu && menu.matches.length > 0) {
              setWikiMenu((prev) =>
                prev
                  ? { ...prev, activeIdx: (prev.activeIdx - 1 + prev.matches.length) % prev.matches.length }
                  : null
              );
              return true;
            }
            return false;
          },
        },
        {
          key: 'Tab',
          run: (view) => {
            const menu = wikiMenuRef.current;
            if (menu && menu.matches.length > 0) {
              const pick = menu.matches[menu.activeIdx] || menu.matches[0];
              applyWikiCompletionRef.current(pick);
              return true;
            }
            const sel = view.state.selection.main;
            const doc = view.state.doc;
            const startLine = doc.lineAt(sel.from);
            const endLine = doc.lineAt(sel.to);
            if (
              startLine.number !== endLine.number ||
              /^\s*(?:[-*]|\d+[.)])\s/.test(startLine.text)
            ) {
              const changes: Array<{ from: number; to: number; insert: string }> = [];
              let count = 0;
              for (let ln = startLine.number; ln <= endLine.number; ln++) {
                const l = doc.line(ln);
                changes.push({ from: l.from, to: l.from, insert: '    ' });
                count++;
              }
              view.dispatch({
                changes,
                selection: sel.empty
                  ? { anchor: sel.from + 4 }
                  : { anchor: sel.from + 4, head: sel.to + 4 * count },
              });
              return true;
            }
            view.dispatch({
              changes: { from: sel.from, to: sel.to, insert: '    ' },
              selection: { anchor: sel.from + 4 },
            });
            return true;
          },
          shift: (view) => {
            const sel = view.state.selection.main;
            const doc = view.state.doc;
            const startLine = doc.lineAt(sel.from);
            const endLine = doc.lineAt(sel.to);
            const changes: Array<{ from: number; to: number; insert: string }> = [];
            let firstRemoved = 0;
            let totalRemoved = 0;
            for (let ln = startLine.number; ln <= endLine.number; ln++) {
              const l = doc.line(ln);
              const match = /^(?: {1,4}|\t)/.exec(l.text);
              if (match) {
                const len = match[0].length;
                if (ln === startLine.number) firstRemoved = len;
                totalRemoved += len;
                changes.push({ from: l.from, to: l.from + len, insert: '' });
              }
            }
            if (changes.length > 0) {
              view.dispatch({
                changes,
                selection: sel.empty
                  ? { anchor: Math.max(startLine.from, sel.from - firstRemoved) }
                  : {
                      anchor: Math.max(startLine.from, sel.from - firstRemoved),
                      head: Math.max(startLine.from, sel.to - totalRemoved),
                    },
              });
            }
            return true;
          },
        },
        {
          key: 'Shift-Enter',
          run: insertSmartNewline,
        },
        {
          key: 'Enter',
          run: insertSmartNewline,
        },
        {
          key: 'Mod-.',
          run: (view) => applyDocTransform(view, (t, s, e) => togglePrefixOnLines(t, s, e, '- ')),
        },
        {
          key: 'Mod-/',
          run: (view) => applyDocTransform(view, (t, s, e) => togglePrefixOnLines(t, s, e, '1. ')),
        },
        {
          key: 'Mod-Shift-x',
          run: (view) =>
            applyDocTransform(view, (t, s, e) => togglePrefixOnLines(t, s, e, '- [ ] ')),
        },
        {
          key: 'Mod-b',
          run: (view) => applyDocTransform(view, (t, s, e) => wrapSelectionMarkdown(t, s, e, '**')),
        },
        {
          key: 'Mod-i',
          run: (view) => applyDocTransform(view, (t, s, e) => wrapSelectionMarkdown(t, s, e, '*')),
        },
      ])
    );

    const state = EditorState.create({
      doc: initialDoc,
      selection: { anchor: initialDoc.length },
      extensions: [
        modalKeymap,
        history(),
        keymap.of([...historyKeymap, ...defaultKeymap]),
        markdown({ addKeymap: false }),
        EditorView.lineWrapping,
        fullNoteEditorTheme,
        liveExtension,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            setEditingDraft(update.state.doc.toString());
          }
          if (update.docChanged || update.selectionSet) {
            updateWikiMenu(update.view);
          }
        }),
        EditorView.domEventHandlers({
          mousedown(e, view) {
            const targetEl = (e.target as HTMLElement | null)?.closest('[data-wikilink]');
            const linkTarget = targetEl?.getAttribute('data-wikilink');
            if (linkTarget) {
              e.preventDefault();
              e.stopPropagation();
              setEditingDraft(view.state.doc.toString());
              useWorkbookStore.getState().followBacklink(linkTarget);
              return true;
            }
            return false;
          },
          keypress(e) {
            if (e.key === 'Enter' && Date.now() - lastEnterHandledAtRef.current < 100) {
              e.preventDefault();
              return true;
            }
            return false;
          },
          beforeinput(e) {
            const isNewline =
              e.inputType === 'insertParagraph' ||
              e.inputType === 'insertLineBreak' ||
              e.data === '\n' ||
              e.data === '\r';
            if (isNewline && Date.now() - lastEnterHandledAtRef.current < 100) {
              e.preventDefault();
              return true;
            }
            return false;
          },
          paste(e, view) {
            const imgItem = Array.from(e.clipboardData?.items || []).find((it) =>
              it.type.startsWith('image/')
            );
            if (imgItem) {
              e.preventDefault();
              const file = imgItem.getAsFile();
              if (file) void insertImageIntoEditor(view, file);
              return true;
            }
            return false;
          },
          drop(e, view) {
            const file = Array.from(e.dataTransfer?.files || []).find((f) =>
              f.type.startsWith('image/')
            );
            if (file) {
              e.preventDefault();
              void insertImageIntoEditor(view, file);
              return true;
            }
            return false;
          },
        }),
      ],
    });

    const view = new EditorView({ state, parent: editorHostRef.current });
    editorViewRef.current = view;
    requestAnimationFrame(() => {
      const st = useWorkbookStore.getState();
      if (st.editingTitleDraft === '' && st.editingDraft === '' && titleInputRef.current) {
        titleInputRef.current.focus();
      } else {
        view.focus();
      }
    });

    return () => {
      view.destroy();
      editorViewRef.current = null;
      setWikiMenu(null);
    };
    // Mount clean editor when modal opens/closes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen || !editingCell) return null;

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      commitEditing();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      setFullNoteModalOpen(false);
      return;
    }
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      if (e.key === 'Enter') {
        lastEnterHandledAtRef.current = Date.now();
      }
      e.preventDefault();
      e.stopPropagation();
      editorViewRef.current?.focus();
    }
  };

  return (
    <div
      data-full-note-backdrop="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          commitEditing();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-md sm:p-8"
    >
      <div
        role="dialog"
        aria-label={`Full note editor for ${cellRefLabel}`}
        onMouseDown={(e) => e.stopPropagation()}
        className="animate-modal-pop relative flex h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
          fontFamily: cell?.style?.fontFamily || 'inherit',
        }}
      >
        {/* Title Input */}
        <div
          className="shrink-0 border-b px-6 pt-5 pb-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <input
            ref={titleInputRef}
            type="text"
            value={editingTitleDraft}
            onChange={(e) => setEditingTitleDraft(e.target.value)}
            onKeyDown={handleTitleKeyDown}
            placeholder="Note title / cell label..."
            aria-label="Full note title"
            className="w-full bg-transparent text-2xl font-bold tracking-tight outline-none placeholder:opacity-40"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        {/* Full CodeMirror Live Preview Body */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div ref={editorHostRef} className="h-full w-full" />

          {wikiMenu && (
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="absolute left-6 bottom-4 z-50 max-h-56 w-80 overflow-y-auto rounded-xl border py-1 text-xs shadow-xl"
              style={{
                backgroundColor: 'var(--bg-menu)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <div
                className="border-b px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                Link to titled cell [[…]]
              </div>
              {wikiMenu.matches.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  No matching titled cells yet
                </div>
              ) : (
                wikiMenu.matches.map((m, idx) => (
                  <button
                    key={`${m.nodeId}-${m.tabId}-${m.cellRef}`}
                    type="button"
                    onClick={() => applyWikiCompletion(m)}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-black/5"
                    style={{
                      backgroundColor:
                        idx === wikiMenu.activeIdx ? 'var(--bg-toolbar-hover)' : 'transparent',
                    }}
                  >
                    <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                      {m.title}
                    </span>
                    <span className="shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {formatCellRef(m.row, m.col)} · {m.tabName}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
