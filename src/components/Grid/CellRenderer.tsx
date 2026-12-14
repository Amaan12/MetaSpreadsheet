import React, { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import type { BacklinkMatch, BorderLineStyle, CellData, SheetNode } from '../../types/sheet';
import { evaluateCellValue, formatEvaluatedValue } from '../../engine/formula';
import { isDarkTheme, resolveAdaptiveColor } from '../../utils/colors';
import { formatCellRef, getFirstLinePreview } from '../../utils/coords';
import {
  findMatchingDropdownOption,
  resolveDropdownPillColors,
} from '../../utils/dropdowns';
import {
  applySmartNewline,
  extractWikilinkQueryBeforeCursor,
  togglePrefixOnLines,
  wrapSelectionMarkdown,
} from '../../utils/markdown';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import {
  createObsidianLivePreview,
  miniCellEditorTheme,
} from '../Modals/obsidianLivePreview';

const BASE_EDITOR_WIDTH = 210;
const MAX_EDITOR_WIDTH = BASE_EDITOR_WIDTH * 3; // 630px
const getMaxEditorHeight = () =>
  Math.max(520, Math.min(720, Math.round((typeof window !== 'undefined' ? window.innerHeight : 900) * 0.68)));

interface CellRendererProps {
  row: number;
  col: number;
  cellKey: string;
  cell?: CellData;
  nodes: Record<string, SheetNode>;
  activeNodeId: string;
  activeTabId: string;
  subSheetCount: number;
  isAnchor: boolean;
  isSelected: boolean;
  isEditing: boolean;
  editingDraft: string;
  isPulsing: boolean;
  showGridlines: boolean;
  width: number;
  height: number;
  left: number;
  top: number;
  overflowLeftPx?: number;
  overflowRightPx?: number;
  onMouseDown: (e: React.MouseEvent) => void;
  onMouseEnter: (e: React.MouseEvent) => void;
  onDoubleClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onChangeDraft: (val: string) => void;
  onCommitEdit: (move?: { dRow: number; dCol: number }) => void;
  onCancelEdit: () => void;
  onZoomIntoCell: (rect: DOMRect) => void;
}

export const CellRenderer: React.FC<CellRendererProps> = ({
  row,
  col,
  cellKey,
  cell,
  nodes,
  activeNodeId,
  activeTabId,
  subSheetCount,
  isAnchor,
  isSelected,
  isEditing,
  editingDraft,
  isPulsing,
  showGridlines,
  width,
  height,
  left,
  top,
  overflowLeftPx = 0,
  overflowRightPx = 0,
  onMouseDown,
  onMouseEnter,
  onDoubleClick,
  onContextMenu,
  onChangeDraft,
  onCommitEdit,
  onCancelEdit,
  onZoomIntoCell,
}) => {
  const cellRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const editorHostRef = useRef<HTMLDivElement>(null);
  const editorViewRef = useRef<EditorView | null>(null);

  const saveImageAsset = useWorkbookStore((s) => s.saveImageAsset);
  const resolveAssetUrl = useWorkbookStore((s) => s.resolveAssetUrl);
  const setLightboxSrc = useWorkbookStore((s) => s.setLightboxSrc);
  const editingTitleDraft = useWorkbookStore((s) => s.editingTitleDraft);
  const setEditingTitleDraft = useWorkbookStore((s) => s.setEditingTitleDraft);
  const getTitledCells = useWorkbookStore((s) => s.getTitledCells);
  const theme = useWorkbookStore((s) => s.manifest.theme);
  const darkTheme = isDarkTheme(theme);
  const selectDropdownOption = useWorkbookStore((s) => s.selectDropdownOption);
  const openDropdownEditor = useWorkbookStore((s) => s.openDropdownEditor);
  const setSelection = useWorkbookStore((s) => s.setSelection);
  const fullNoteModalOpen = useWorkbookStore((s) => s.fullNoteModalOpen);
  const isInlineEditing = isEditing && !fullNoteModalOpen;
  const [dropdownOpen, setDropdownOpen] = useState(false);

  useEffect(() => {
    if (!isAnchor || isEditing) {
      setDropdownOpen(false);
    }
  }, [isAnchor, isEditing]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (cellRef.current && !cellRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dropdownOpen]);

  interface WikiAutocompleteState {
    query: string;
    from: number;
    to: number;
    matches: BacklinkMatch[];
    activeIdx: number;
  }
  const [wikiMenu, setWikiMenu] = useState<WikiAutocompleteState | null>(null);
  const wikiMenuRef = useRef<WikiAutocompleteState | null>(null);
  wikiMenuRef.current = wikiMenu;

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

  const callbacksRef = useRef({
    onChangeDraft,
    onCommitEdit,
    onCancelEdit,
    onZoomIntoCell,
    saveImageAsset,
    resolveAssetUrl,
    setLightboxSrc,
    getTitledCells,
  });
  callbacksRef.current = {
    onChangeDraft,
    onCommitEdit,
    onCancelEdit,
    onZoomIntoCell,
    saveImageAsset,
    resolveAssetUrl,
    setLightboxSrc,
    getTitledCells,
  };

  const computeEditorWidth = (bodyText: string, titleTextVal?: string) => {
    const t = titleTextVal ?? useWorkbookStore.getState().editingTitleDraft ?? '';
    const lines = bodyText.split(/\r?\n/);
    let maxImageWidth = 0;
    const maxLineLen = Math.max(
      t.length + 2,
      lines.reduce((m, l) => {
        const mdImg = /^\s*!\[([^\]]*)\]\(([^)]+)\)\s*$/.exec(l);
        const wikiImg = /^\s*!\[\[([^\]]+)\]\]\s*$/.exec(l);
        if (mdImg || wikiImg) {
          const rawWidth = mdImg
            ? /\|(\d+)\s*$/.exec(mdImg[1])?.[1]
            : /\|(\d+)\s*$/.exec(wikiImg![1])?.[1];
          maxImageWidth = Math.max(maxImageWidth, rawWidth ? Number(rawWidth) + 24 : 280);
          return m;
        }
        return Math.max(m, l.length);
      }, 0)
    );
    const fontPx = cell?.style?.fontSize || 12;
    const estimatedTextWidth = Math.max(maxImageWidth, maxLineLen * (fontPx * 0.64) + 28);
    const minW = Math.max(width, BASE_EDITOR_WIDTH);
    const maxW = Math.max(minW, MAX_EDITOR_WIDTH);
    return Math.min(maxW, Math.max(minW, Math.ceil(estimatedTextWidth)));
  };

  const [editorBox, setEditorBox] = useState<{ w: number; h: number }>({
    w: Math.max(width, BASE_EDITOR_WIDTH),
    h: 28,
  });

  useEffect(() => {
    if (!isInlineEditing || !editorHostRef.current) return;

    const st = useWorkbookStore.getState();
    const initialDoc = st.editingDraft;
    const initialTitle = st.editingTitleDraft;
    const focusTarget = st.editingFocusTarget;
    const initialW = computeEditorWidth(initialDoc, initialTitle);
    setEditorBox({ w: initialW, h: 28 });
    setWikiMenu(null);

    let lastEnterHandledAt = Date.now();

    const syncEditorBox = (view: EditorView) => {
      const text = view.state.doc.toString();
      const nextW = computeEditorWidth(text);
      const minBodyH = 26;
      const maxBodyH = Math.max(minBodyH, getMaxEditorHeight() - 28);
      const measuredDomH = Math.ceil(view.contentDOM.getBoundingClientRect().height || 0);
      const contentH = Math.ceil(Math.max(view.contentHeight, measuredDomH)) + 10;
      const nextH = Math.min(maxBodyH, Math.max(minBodyH, contentH));
      setEditorBox((prev) =>
        prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }
      );
    };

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
      const all = callbacksRef.current.getTitledCells();
      const filtered = qLower
        ? all.filter((m) => m.title.toLowerCase().includes(qLower))
        : all;
      setWikiMenu((prev) => ({
        query: stub.query,
        from: stub.from,
        to: stub.to,
        matches: filtered.slice(0, 12),
        activeIdx: prev && prev.query === stub.query ? Math.min(prev.activeIdx, Math.max(0, filtered.length - 1)) : 0,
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
      const relPath = await callbacksRef.current.saveImageAsset(blob, ext);
      const sel = view.state.selection.main;
      const docStr = view.state.doc.toString();
      const prefix = sel.from > 0 && docStr[sel.from - 1] !== '\n' ? '\n' : '';
      const snippet = `${prefix}![image](${relPath})\n`;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: snippet },
        selection: { anchor: sel.from + snippet.length },
      });
    };

    const liveExtension = createObsidianLivePreview({
      resolveAssetUrl: (p) => callbacksRef.current.resolveAssetUrl(p),
      onOpenLightbox: (url) => callbacksRef.current.setLightboxSrc(url),
    });

    const cellKeymap = Prec.highest(
      keymap.of([
        {
          key: 'Alt-.',
          run: () => {
            callbacksRef.current.onCommitEdit();
            if (cellRef.current) {
              callbacksRef.current.onZoomIntoCell(cellRef.current.getBoundingClientRect());
            }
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
            callbacksRef.current.onCancelEdit();
            return true;
          },
        },
        {
          key: 'ArrowDown',
          run: () => {
            const menu = wikiMenuRef.current;
            if (menu && menu.matches.length > 0) {
              setWikiMenu((prev) =>
                prev
                  ? { ...prev, activeIdx: (prev.activeIdx + 1) % prev.matches.length }
                  : null
              );
              return true;
            }
            return false;
          },
        },
        {
          key: 'ArrowUp',
          run: (view) => {
            const menu = wikiMenuRef.current;
            if (menu && menu.matches.length > 0) {
              setWikiMenu((prev) =>
                prev
                  ? {
                      ...prev,
                      activeIdx:
                        (prev.activeIdx - 1 + prev.matches.length) % prev.matches.length,
                    }
                  : null
              );
              return true;
            }
            const sel = view.state.selection.main;
            if (sel.empty && view.state.doc.lineAt(sel.from).number === 1 && titleInputRef.current) {
              const inp = titleInputRef.current;
              inp.focus();
              const len = inp.value.length;
              inp.setSelectionRange(len, len);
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
            const line = view.state.doc.lineAt(view.state.selection.main.from);
            if (/^\s*(?:[-*]|\d+[.)])\s/.test(line.text)) {
              return indentMore(view);
            }
            callbacksRef.current.onCommitEdit({ dRow: 0, dCol: 1 });
            return true;
          },
          shift: (view) => {
            const line = view.state.doc.lineAt(view.state.selection.main.from);
            if (/^\s*(?:[-*]|\d+[.)])\s/.test(line.text)) {
              return indentLess(view);
            }
            callbacksRef.current.onCommitEdit({ dRow: 0, dCol: -1 });
            return true;
          },
        },
        {
          key: 'Mod-Enter',
          run: () => {
            useWorkbookStore.getState().setFullNoteModalOpen(true);
            return true;
          },
        },
        {
          key: 'Shift-Enter',
          run: (view) => {
            lastEnterHandledAt = Date.now();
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
          },
        },
        {
          key: 'Enter',
          run: () => {
            const menu = wikiMenuRef.current;
            if (menu && menu.matches.length > 0) {
              lastEnterHandledAt = Date.now();
              const pick = menu.matches[menu.activeIdx] || menu.matches[0];
              applyWikiCompletionRef.current(pick);
              return true;
            }
            lastEnterHandledAt = Date.now();
            callbacksRef.current.onCommitEdit({ dRow: 1, dCol: 0 });
            return true;
          },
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
        cellKeymap,
        history(),
        keymap.of([...historyKeymap, ...defaultKeymap]),
        markdown({ addKeymap: false }),
        EditorView.lineWrapping,
        miniCellEditorTheme,
        liveExtension,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacksRef.current.onChangeDraft(update.state.doc.toString());
          }
          if (update.docChanged || update.geometryChanged) {
            requestAnimationFrame(() => syncEditorBox(update.view));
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
              callbacksRef.current.onChangeDraft(view.state.doc.toString());
              useWorkbookStore.getState().followBacklink(linkTarget);
              return true;
            }
            return false;
          },
          keypress(e) {
            if (e.key === 'Enter' && Date.now() - lastEnterHandledAt < 100) {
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
            if (isNewline && Date.now() - lastEnterHandledAt < 100) {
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
    if (focusTarget === 'title' && initialDoc === '' && titleInputRef.current) {
      const inp = titleInputRef.current;
      inp.focus();
      const len = inp.value.length;
      inp.setSelectionRange(len, len);
    } else {
      view.focus();
    }
    const resizeObs =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncEditorBox(view))
        : null;
    resizeObs?.observe(view.contentDOM);
    requestAnimationFrame(() => syncEditorBox(view));

    return () => {
      resizeObs?.disconnect();
      view.destroy();
      editorViewRef.current = null;
      setWikiMenu(null);
    };
    // Mount CodeMirror cleanly when inline cell editor opens/closes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInlineEditing]);

  // Keep width updated when typing inside the cell Title field
  useEffect(() => {
    if (!isInlineEditing) return;
    const bodyText = editorViewRef.current?.state.doc.toString() ?? editingDraft;
    const nextW = computeEditorWidth(bodyText, editingTitleDraft);
    setEditorBox((prev) => (prev.w === nextW ? prev : { ...prev, w: nextW }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInlineEditing, editingTitleDraft]);

  // Keep CodeMirror synced when toolbar/external helper updates editingDraft (e.g. Ctrl+. outside editor)
  useEffect(() => {
    const view = editorViewRef.current;
    if (!isInlineEditing || !view) return;
    const current = view.state.doc.toString();
    if (editingDraft !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: editingDraft },
        selection: { anchor: editingDraft.length },
      });
    }
  }, [isInlineEditing, editingDraft]);

  const cellTitle = cell?.title ?? '';
  const raw = cell?.raw ?? '';
  const hasNote = raw.trim() !== '';
  const style = cell?.style;
  const primaryExpr = cellTitle !== '' ? cellTitle : hasNote ? getFirstLinePreview(raw, 80) : '';
  const isFormula = (cellTitle || raw).trim().startsWith('=');
  const subNode = cell?.subSheetNodeId ? nodes[cell.subSheetNodeId] : undefined;
  const hasVisibleSubSheet = Boolean(
    subNode && (subSheetCount > 0 || subNode.tabs.length > 1)
  );

  let displayString = primaryExpr;
  let isNumericResult = false;
  if (isFormula && !isEditing) {
    const evalVal = evaluateCellValue({
      nodes,
      nodeId: activeNodeId,
      tabId: activeTabId,
      currentCellKey: cellKey,
    });
    isNumericResult = typeof evalVal === 'number';
    displayString = formatEvaluatedValue(evalVal, style);
  } else if (
    !isEditing &&
    primaryExpr !== '' &&
    !Number.isNaN(Number(primaryExpr)) &&
    style?.numberFormat &&
    style.numberFormat !== 'auto'
  ) {
    isNumericResult = true;
    displayString = formatEvaluatedValue(Number(primaryExpr), style);
  } else if (!isEditing && primaryExpr !== '' && !Number.isNaN(Number(primaryExpr))) {
    isNumericResult = true;
  }

  const hasDropdown = Boolean(cell?.dropdown && cell.dropdown.options.length > 0);
  const matchedDropdownOpt = findMatchingDropdownOption(cell?.dropdown, primaryExpr);
  const dropdownPillColors = hasDropdown
    ? matchedDropdownOpt
      ? resolveDropdownPillColors(matchedDropdownOpt.color, darkTheme)
      : resolveDropdownPillColors('gray', darkTheme)
    : null;
  const wrapMode = style?.wrap || 'overflow';
  const verticalClipped =
    style?.verticalWrap === 'clip' || wrapMode === 'clip' || wrapMode === 'overflow';
  const align = style?.align || (isNumericResult ? 'right' : 'left');
  const valign = style?.valign || 'top';
  const borderStyle = style?.borders;
  const hasContent =
    cellTitle !== '' || hasNote || hasVisibleSubSheet || hasDropdown;
  const hasContentOrBg = hasContent || Boolean(style?.bg);
  const renderedDisplay =
    wrapMode === 'overflow' && verticalClipped && displayString.includes('\n')
      ? `${displayString.split(/\r?\n/)[0]} …`
      : displayString;
  const overflowLeftEff = align === 'left' ? 0 : overflowLeftPx;
  const overflowRightEff = align === 'right' ? 0 : overflowRightPx;

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === '.') {
      e.preventDefault();
      e.stopPropagation();
      callbacksRef.current.onCommitEdit();
      if (cellRef.current) {
        callbacksRef.current.onZoomIntoCell(cellRef.current.getBoundingClientRect());
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      callbacksRef.current.onCancelEdit();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      callbacksRef.current.onCommitEdit({ dRow: 0, dCol: e.shiftKey ? -1 : 1 });
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      useWorkbookStore.getState().setFullNoteModalOpen(true);
      return;
    }
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      editorViewRef.current?.focus();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      callbacksRef.current.onCommitEdit({ dRow: 1, dCol: 0 });
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      editorViewRef.current?.focus();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '.' || e.key === '/')) {
      e.preventDefault();
      e.stopPropagation();
      const view = editorViewRef.current;
      if (view) {
        const prefix = e.key === '.' ? '- ' : '1. ';
        const sel = view.state.selection.main;
        const docStr = view.state.doc.toString();
        const { nextText, nextStart, nextEnd } = togglePrefixOnLines(docStr, sel.from, sel.to, prefix);
        view.dispatch({
          changes: { from: 0, to: docStr.length, insert: nextText },
          selection: { anchor: nextStart, head: nextEnd },
        });
        view.focus();
      }
    }
  };

  const effectiveBg = resolveAdaptiveColor(style?.bg, style?.bgOriginDark, darkTheme);
  const effectiveColor = resolveAdaptiveColor(style?.color, style?.colorOriginDark, darkTheme);
  const effectiveBorderColor =
    resolveAdaptiveColor(borderStyle?.color, borderStyle?.colorOriginDark, darkTheme) ||
    'var(--text-primary)';
  const formatBorderCss = (lineStyle: BorderLineStyle | undefined, bColor: string) => {
    if (lineStyle === 'medium') return `2.5px solid ${bColor}`;
    if (lineStyle === 'thick') return `3.5px solid ${bColor}`;
    if (lineStyle === 'dashed') return `1.5px dashed ${bColor}`;
    if (lineStyle === 'dotted') return `1.5px dotted ${bColor}`;
    return `1.5px solid ${bColor}`;
  };
  const activeBorderCss = formatBorderCss(borderStyle?.lineStyle, effectiveBorderColor);

  return (
    <div
      ref={cellRef}
      data-cell-key={cellKey}
      onMouseDown={onMouseDown}
      onMouseEnter={onMouseEnter}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      className={`group absolute select-none ${isPulsing ? 'animate-cell-pulse' : ''}`}
      style={{
        left,
        top,
        width,
        height,
        backgroundColor:
          effectiveBg ||
          (isSelected && !isAnchor
            ? 'var(--bg-selection)'
            : hasContentOrBg
              ? 'var(--bg-surface)'
              : 'transparent'),
        color: effectiveColor || 'var(--text-primary)',
        fontFamily: style?.fontFamily || 'inherit',
        fontSize: style?.fontSize ? `${style.fontSize}px` : '12px',
        fontWeight: style?.bold ? 700 : 400,
        fontStyle: style?.italic ? 'italic' : 'normal',
        textDecoration: style?.strikethrough ? 'line-through' : 'none',
        textAlign: align,
        overflow: isInlineEditing || dropdownOpen || wrapMode === 'overflow' ? 'visible' : 'hidden',
        borderRight: borderStyle?.right
          ? activeBorderCss
          : showGridlines
            ? '1px solid var(--border-grid)'
            : '1px solid transparent',
        borderBottom: borderStyle?.bottom
          ? activeBorderCss
          : showGridlines
            ? '1px solid var(--border-grid)'
            : '1px solid transparent',
        borderTop: borderStyle?.top ? activeBorderCss : undefined,
        borderLeft: borderStyle?.left ? activeBorderCss : undefined,
        zIndex: dropdownOpen ? 40 : isInlineEditing ? 30 : hasContent ? 2 : 1,
      }}
    >
      {isSelected && !isAnchor && effectiveBg && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ backgroundColor: 'var(--bg-selection)' }}
        />
      )}

      {isInlineEditing ? (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="relative z-30 flex flex-col border-2 shadow-lg"
          style={{
            width: editorBox.w,
            borderColor: 'var(--border-selection)',
            backgroundColor: effectiveBg || 'var(--bg-surface)',
            color: effectiveColor || 'var(--text-primary)',
            fontFamily: style?.fontFamily || 'inherit',
            textAlign: 'left',
          }}
        >
          <input
            ref={titleInputRef}
            type="text"
            value={editingTitleDraft}
            onChange={(e) => setEditingTitleDraft(e.target.value)}
            onKeyDown={handleTitleKeyDown}
            placeholder="Title / table value (Shift+Enter for notes)..."
            aria-label="Cell title"
            className="w-full border-b bg-transparent px-1.5 py-1 text-[12px] leading-[1.35] outline-none placeholder:opacity-45"
            style={{
              borderColor: 'var(--border-subtle)',
              color: effectiveColor || 'var(--text-primary)',
              fontWeight: style?.bold ? 700 : 400,
            }}
          />
          <div
            ref={editorHostRef}
            className="w-full"
            style={{
              height: editorBox.h,
            }}
          />

          {wikiMenu && (
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="absolute left-0 top-full z-50 mt-1 max-h-52 w-72 overflow-y-auto rounded-lg border py-1 text-xs shadow-xl"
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
      ) : wrapMode === 'overflow' && !hasDropdown ? (
        renderedDisplay !== '' ? (
          <div
            data-overflow-clip="true"
            className="pointer-events-none absolute top-0 h-full overflow-hidden"
            style={{
              left: overflowLeftEff > 0 ? -overflowLeftEff : 0,
              width:
                overflowLeftEff > 0 || overflowRightEff > 0
                  ? `calc(100% + ${overflowLeftEff + overflowRightEff}px)`
                  : '100%',
            }}
          >
            <div
              className={`absolute top-0 flex h-full flex-col overflow-visible whitespace-nowrap px-1.5 py-1 leading-[1.35] ${
                valign === 'middle'
                  ? 'justify-center'
                  : valign === 'bottom'
                    ? 'justify-end'
                    : 'justify-start'
              } ${
                align === 'center'
                  ? 'items-center'
                  : align === 'right'
                    ? 'items-end'
                    : 'items-start'
              }`}
              style={{
                left: overflowLeftEff,
                width:
                  overflowLeftEff > 0 || overflowRightEff > 0
                    ? `calc(100% - ${overflowLeftEff + overflowRightEff}px)`
                    : '100%',
              }}
            >
              <span className={!cellTitle && hasNote ? 'opacity-70 italic' : undefined}>
                {renderedDisplay}
              </span>
            </div>
          </div>
        ) : null
      ) : (
        <div
          className={`flex h-full w-full flex-col px-1.5 py-1 leading-[1.35] ${
            hasDropdown
              ? 'justify-center'
              : valign === 'middle'
                ? 'justify-center'
                : valign === 'bottom'
                  ? 'justify-end'
                  : 'justify-start'
          } ${
            wrapMode === 'wrap'
              ? `${verticalClipped ? 'overflow-hidden' : 'overflow-y-auto'} whitespace-pre-wrap break-words`
              : 'overflow-hidden whitespace-nowrap'
          }`}
        >
          {hasDropdown && dropdownPillColors ? (
            <div
              className={`flex w-full items-center ${
                align === 'center'
                  ? 'justify-center'
                  : align === 'right'
                    ? 'justify-end'
                    : 'justify-start'
              }`}
            >
              <button
                type="button"
                aria-label={`Dropdown: ${primaryExpr || 'Select'}`}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelection({ anchor: { row, col }, focus: { row, col } });
                  setDropdownOpen((v) => !v);
                }}
                className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-[1px] text-[12px] leading-[1.35] transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: dropdownPillColors.bg,
                  color: dropdownPillColors.text,
                  opacity: primaryExpr ? 1 : 0.72,
                }}
              >
                <span className="truncate">{primaryExpr || 'Select…'}</span>
                <svg
                  width="7"
                  height="5"
                  viewBox="0 0 8 5"
                  className="shrink-0"
                  aria-hidden="true"
                >
                  <polygon points="0,0 8,0 4,5" fill="currentColor" />
                </svg>
              </button>
            </div>
          ) : (
            <span className={!cellTitle && hasNote ? 'opacity-70 italic' : undefined}>
              {renderedDisplay}
            </span>
          )}

          {/* Google Sheets Dropdown Options Picker Popover */}
          {dropdownOpen && cell?.dropdown && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="animate-menu-pop absolute left-0 top-full z-50 mt-0.5 flex min-w-[168px] max-w-[260px] flex-col overflow-hidden rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-menu)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-menu)',
                color: 'var(--text-primary)',
              }}
            >
              <div className="max-h-56 overflow-y-auto py-1">
                {cell.dropdown.options.map((opt) => {
                  const optColors = resolveDropdownPillColors(opt.color, darkTheme);
                  const isCurrent =
                    opt.label.trim().toLowerCase() === (cellTitle || '').trim().toLowerCase();
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectDropdownOption(row, col, opt.label);
                        setDropdownOpen(false);
                      }}
                      className="flex w-full items-center px-2.5 py-1.5 text-left transition-colors hover:bg-black/5"
                      style={{
                        backgroundColor: isCurrent ? 'var(--bg-menu-hover)' : 'transparent',
                      }}
                    >
                      <span
                        className="inline-block max-w-full truncate rounded-full px-2.5 py-[1px] text-[12px] leading-[1.35]"
                        style={{
                          backgroundColor: optColors.bg,
                          color: optColors.text,
                        }}
                      >
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                className="flex items-center justify-between border-t px-2.5 py-1.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {cellTitle ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      selectDropdownOption(row, col, undefined);
                      setDropdownOpen(false);
                    }}
                    className="rounded px-1.5 py-0.5 text-[11px] hover:bg-black/5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Clear
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  title="Edit dropdown options"
                  aria-label="Edit dropdown options"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDropdownOpen(false);
                    openDropdownEditor({ row, col });
                  }}
                  className="rounded p-1 transition-colors hover:bg-black/10"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Pencil size={13} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Flush 5x5 bottom-right green triangle when cell has a note (apart from title) */}
      {!isEditing && hasNote && (
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onDoubleClick();
          }}
          title="Contains note • Click or Enter to edit"
          className="origin-bottom-right absolute bottom-0 right-0 z-10 m-0 h-[5px] w-[5px] cursor-pointer border-0 bg-transparent p-0 transition-transform hover:scale-150"
          aria-label="Open cell note"
        >
          <svg width="5" height="5" viewBox="0 0 5 5" className="block">
            <polygon points="5,0 5,5 0,5" fill="var(--sheets-green)" />
          </svg>
        </button>
      )}

      {/* Flush 5x5 top-right blue triangle ONLY when cell has a non-empty child sheet */}
      {!isEditing && hasVisibleSubSheet && (
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (cellRef.current) {
              onZoomIntoCell(cellRef.current.getBoundingClientRect());
            }
          }}
          title={`Open nested sheet (${subSheetCount} items) • Alt+.`}
          className="origin-top-right absolute right-0 top-0 z-10 m-0 h-[5px] w-[5px] cursor-pointer border-0 bg-transparent p-0 transition-transform hover:scale-150"
          aria-label={`Open nested sheet (${subSheetCount} items)`}
        >
          <svg width="5" height="5" viewBox="0 0 5 5" className="block">
            <polygon points="0,0 5,0 5,5" fill="var(--border-selection)" />
          </svg>
        </button>
      )}
    </div>
  );
};
