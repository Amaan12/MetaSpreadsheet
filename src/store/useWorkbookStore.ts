import { create } from 'zustand';
import type {
  BacklinkMatch,
  BorderLineStyle,
  BorderPreset,
  BreadcrumbEntry,
  CellBorders,
  CellCoord,
  CellData,
  CellDropdownConfig,
  CellStyle,
  MorphRect,
  MorphTransitionState,
  SelectionRange,
  SheetNode,
  SheetTab,
  ThemeMode,
  VaultManifest,
} from '../types/sheet';
import {
  DEFAULT_COLS,
  DEFAULT_COL_WIDTH,
  DEFAULT_ROWS,
  DEFAULT_ROW_HEIGHT,
  type VaultAdapter,
  createBrowserVaultAdapter,
  createDefaultSnapshot,
  createEmptyNode,
  createEmptyTab,
  generateId,
  openOrInitFolderVault,
  verifyDirectoryPermission,
  getRememberedDirectoryHandle,
} from '../vault/vaultAdapter';
import {
  formatCellRef,
  getFirstLinePreview,
  makeCellKey,
  normalizeSelection,
  parseCellKey,
} from '../utils/coords';
import { toggleCheckboxInRaw, togglePrefixOnLines } from '../utils/markdown';
import { loadFontsForSnapshot, loadGoogleFont } from '../utils/fonts';
import {
  type InternalClipboardPayload,
  parseHtmlTableToMatrix,
  parseTsv,
  serializeRangeToClipboard,
} from '../utils/clipboard';

interface HistorySnapshot {
  nodes: Record<string, SheetNode>;
  activeNodeId: string;
  activeTabId: string;
  breadcrumbs: BreadcrumbEntry[];
  selection: SelectionRange;
  isNavOnly?: boolean;
}

export type SaveStatus = 'saved' | 'saving' | 'error';

interface WorkbookStore {
  vaultAdapter: VaultAdapter | null;
  vaultReady: boolean;
  showVaultModal: boolean;
  rememberedHandle: FileSystemDirectoryHandle | null;
  saveStatus: SaveStatus;
  syncStatus: 'idle' | 'syncing';
  lastSavedAt: number | null;

  manifest: VaultManifest;
  nodes: Record<string, SheetNode>;
  activeNodeId: string;
  breadcrumbs: BreadcrumbEntry[];

  selection: SelectionRange;
  editingCell: CellCoord | null;
  editingTitleDraft: string;
  editingDraft: string;
  editingFocusTarget: 'title' | 'body';
  fullNoteModalOpen: boolean;
  noteBarExpanded: boolean;
  sidebarOpen: boolean;
  commandPaletteOpen: boolean;
  shortcutsOpen: boolean;
  paintFormatStyle: CellStyle | null;

  morphTransition: MorphTransitionState | null;
  pulseCellKey: string | null;

  internalClipboard: InternalClipboardPayload | null;
  cutRange: {
    nodeId: string;
    tabId: string;
    minRow: number;
    maxRow: number;
    minCol: number;
    maxCol: number;
  } | null;
  lightboxSrc: string | null;
  backlinkChoices: { query: string; matches: BacklinkMatch[] } | null;
  backlinkToast: string | null;
  dropdownEditorTarget: { row: number; col: number } | null;

  past: HistorySnapshot[];
  future: HistorySnapshot[];

  // Initialization & Vault actions
  initApp: () => Promise<void>;
  openFolderVault: (handle: FileSystemDirectoryHandle) => Promise<void>;
  reconnectRememberedVault: () => Promise<void>;
  openBrowserVault: () => Promise<void>;
  reloadFromVault: () => Promise<boolean>;
  setShowVaultModal: (open: boolean) => void;
  importFullSnapshot: (manifest: VaultManifest, nodes: Record<string, SheetNode>) => Promise<void>;

  // Manifest / Preferences
  setWorkbookTitle: (title: string) => void;
  toggleStarred: (nodeId?: string, tabId?: string) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleGridlines: () => void;
  setZoomPercent: (zoom: number) => void;

  // Navigation & Meta-Sheet Zoom
  zoomIntoCell: (row: number, col: number, rect?: MorphRect) => void;
  zoomOut: (rectProvider?: (cellKey: string) => MorphRect | undefined) => void;
  jumpToBreadcrumb: (index: number) => void;
  jumpToNode: (nodeId: string, tabId?: string, cellCoord?: CellCoord) => void;
  clearMorphTransition: () => void;

  // Selection & Editing
  setSelection: (sel: SelectionRange) => void;
  moveSelection: (dRow: number, dCol: number, expand?: boolean) => void;
  moveSelectionToRowEdge: (edge: 'start' | 'end', expand?: boolean) => void;
  moveSelectionToTableOrigin: (expand?: boolean) => void;
  moveSelectionToTableEnd: (expand?: boolean) => void;
  jumpSelectionByData: (dRow: number, dCol: number, expand?: boolean) => void;
  startEditing: (coord: CellCoord, initialText?: string) => void;
  setEditingTitleDraft: (title: string) => void;
  setEditingDraft: (draft: string) => void;
  commitEditing: (moveAfter?: { dRow: number; dCol: number }) => void;
  cancelEditing: () => void;

  // Cell Mutations
  setCellRaw: (row: number, col: number, raw: string) => void;
  setCellTitleAndRaw: (row: number, col: number, title: string, raw: string) => void;
  getTitledCells: () => BacklinkMatch[];
  followBacklink: (targetTitle: string) => void;
  jumpToBacklinkMatch: (match: BacklinkMatch) => void;
  setBacklinkChoices: (choices: { query: string; matches: BacklinkMatch[] } | null) => void;
  toggleCellCheckbox: (row: number, col: number, lineIndex: number) => void;
  applyStyleToSelection: (patch: Partial<CellStyle>) => void;
  applyBordersToSelection: (
    preset: BorderPreset,
    color?: string,
    lineStyle?: BorderLineStyle,
    colorOriginDark?: boolean
  ) => void;
  addCustomColor: (hex: string) => void;
  addCustomFont: (fontName: string) => void;
  removeCustomFont: (fontName: string) => void;
  openDropdownEditor: (coord?: CellCoord) => void;
  closeDropdownEditor: () => void;
  selectDropdownOption: (row: number, col: number, optionLabel: string | undefined) => void;
  applyDropdownToSelection: (
    config: CellDropdownConfig,
    applyToMatchingGroup?: boolean
  ) => void;
  removeDropdownFromSelection: () => void;
  clearSelectionValues: () => void;
  clearSelectionFormatting: () => void;
  activatePaintFormat: () => void;
  applyPaintFormatIfActive: (row: number, col: number) => void;
  fillRangeFromAnchor: (targetMaxRow: number, targetMaxCol: number) => void;
  copySelection: (isCut?: boolean) => { tsv: string; html: string };
  clearCutState: () => void;
  pasteFromClipboard: (tsv?: string, html?: string) => void;
  copySelectionToTsv: () => string;
  pasteTsvAtSelection: (tsv: string) => void;
  toggleBulletOnSelectedCell: () => void;
  toggleNumberedOnSelectedCell: () => void;
  saveImageAsset: (blob: Blob, ext?: string) => Promise<string>;
  resolveAssetUrl: (assetPath: string) => Promise<string | null>;
  setLightboxSrc: (src: string | null) => void;
  mergeSelectedCells: () => void;

  // Structural Tab / Row / Col ops
  switchTab: (tabId: string) => void;
  switchTabByOffset: (delta: number) => void;
  addTab: () => void;
  renameTab: (tabId: string, name: string) => void;
  deleteTab: (tabId: string) => void;
  duplicateTab: (tabId: string) => void;
  reorderTab: (fromTabId: string, toTabId: string) => void;
  setTabColor: (tabId: string, color?: string) => void;

  setColWidth: (col: number, width: number) => void;
  setRowHeight: (row: number, height: number) => void;
  addRows: (count: number) => void;
  addCols: (count: number) => void;
  insertRowAt: (rowIndex: number) => void;
  deleteRowAt: (rowIndex: number) => void;
  insertColAt: (colIndex: number) => void;
  deleteColAt: (colIndex: number) => void;
  reorderRow: (fromRow: number, toRow: number) => void;
  reorderCol: (fromCol: number, toCol: number) => void;
  setFrozen: (rows: number, cols: number) => void;
  deleteSubSheetAtCell: (row: number, col: number) => void;

  // UI toggles
  setFullNoteModalOpen: (open: boolean) => void;
  setNoteBarExpanded: (expanded: boolean) => void;
  setSidebarOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;

  // History
  undo: () => void;
  redo: () => void;
}

const initialSnap = createDefaultSnapshot('Untitled spreadsheet');

const pendingNodeIds = new Set<string>();
let pendingManifestSave = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let morphCounter = 1;

function cloneNodes(nodes: Record<string, SheetNode>): Record<string, SheetNode> {
  return JSON.parse(JSON.stringify(nodes)) as Record<string, SheetNode>;
}

function getActiveTabFromNodes(nodes: Record<string, SheetNode>, nodeId: string): SheetTab | undefined {
  const node = nodes[nodeId];
  if (!node) return undefined;
  return node.tabs.find((t) => t.id === node.activeTabId) || node.tabs[0];
}

function buildBreadcrumbsForNode(nodes: Record<string, SheetNode>, nodeId: string): BreadcrumbEntry[] {
  const chain: BreadcrumbEntry[] = [];
  let cursor: SheetNode | undefined = nodes[nodeId];
  const seen = new Set<string>();

  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    chain.unshift({
      nodeId: cursor.id,
      tabId: cursor.activeTabId,
      sourceCellKey: cursor.parentCellKey,
      label: cursor.title,
    });
    cursor = cursor.parentNodeId ? nodes[cursor.parentNodeId] : undefined;
  }

  return chain;
}

export function countSubSheetItems(nodes: Record<string, SheetNode>, nodeId?: string): number {
  if (!nodeId) return 0;
  const node = nodes[nodeId];
  if (!node) return 0;
  let count = 0;
  for (const tab of node.tabs) {
    for (const cell of Object.values(tab.cells)) {
      if (
        (cell.title && cell.title.trim() !== '') ||
        cell.raw.trim() !== '' ||
        (cell.subSheetNodeId && countSubSheetItems(nodes, cell.subSheetNodeId) > 0)
      ) {
        count++;
      }
    }
  }
  return count;
}

export function isNodeEffectivelyEmpty(nodes: Record<string, SheetNode>, nodeId: string): boolean {
  const node = nodes[nodeId];
  if (!node || node.id === 'root') return false;
  if (node.tabs.length > 1) return false;
  return countSubSheetItems(nodes, nodeId) === 0;
}

function pruneEmptyBranch(
  nodes: Record<string, SheetNode>,
  startNodeId: string,
  stopAtNodeId?: string
): string[] {
  const dirtyIds: string[] = [];
  let cursorId: string | undefined = startNodeId;

  while (cursorId && cursorId !== 'root' && cursorId !== stopAtNodeId) {
    const node: SheetNode | undefined = nodes[cursorId];
    if (!node || !isNodeEffectivelyEmpty(nodes, cursorId)) break;

    const parentId: string | undefined = node.parentNodeId;
    const parentTabId: string | undefined = node.parentTabId;
    const parentCellKey: string | undefined = node.parentCellKey;

    if (parentId && nodes[parentId]) {
      const pNode = nodes[parentId];
      const pTab = pNode.tabs.find((t) => t.id === parentTabId) || pNode.tabs[0];
      if (pTab && parentCellKey && pTab.cells[parentCellKey]) {
        const cell = pTab.cells[parentCellKey];
        if (!cell.title && !cell.raw && !cell.style) {
          delete pTab.cells[parentCellKey];
        } else {
          pTab.cells[parentCellKey] = {
            ...cell,
            subSheetNodeId: undefined,
            updatedAt: Date.now(),
          };
        }
        pNode.updatedAt = Date.now();
        dirtyIds.push(parentId);
      }
    }

    delete nodes[cursorId];
    dirtyIds.push(cursorId);
    cursorId = parentId;
  }

  return Array.from(new Set(dirtyIds));
}

export const useWorkbookStore = create<WorkbookStore>((set, get) => {
  const schedulePersist = (dirtyNodeIds: string[], saveManifest = false) => {
    for (const id of dirtyNodeIds) pendingNodeIds.add(id);
    if (saveManifest) pendingManifestSave = true;

    set({ saveStatus: 'saving' });

    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const state = get();
      const adapter = state.vaultAdapter;
      if (!adapter) return;

      const nodeIdsToWrite = Array.from(pendingNodeIds);
      const writeManifest = pendingManifestSave;
      pendingNodeIds.clear();
      pendingManifestSave = false;

      try {
        if (writeManifest) {
          await adapter.saveManifest(state.manifest);
        }
        for (const id of nodeIdsToWrite) {
          const node = state.nodes[id];
          if (node) {
            await adapter.saveNode(node);
          } else {
            await adapter.deleteNode(id);
          }
        }
        set({ saveStatus: 'saved', lastSavedAt: Date.now() });
      } catch {
        set({ saveStatus: 'error' });
      }
    }, 220);
  };

  const pushHistory = (isNavOnly = false) => {
    const { nodes, activeNodeId, breadcrumbs, selection, past } = get();
    const activeTabId = getActiveTabFromNodes(nodes, activeNodeId)?.id || '';
    const snap: HistorySnapshot = {
      nodes: isNavOnly ? nodes : cloneNodes(nodes),
      activeNodeId,
      activeTabId,
      breadcrumbs: [...breadcrumbs],
      selection: { anchor: { ...selection.anchor }, focus: { ...selection.focus } },
      isNavOnly,
    };
    set({
      past: [...past.slice(-59), snap],
      future: [],
    });
  };

  const mutateActiveTab = (
    mutator: (tab: SheetTab, node: SheetNode, nodes: Record<string, SheetNode>) => void,
    recordHistory = true
  ) => {
    if (recordHistory) pushHistory();
    const state = get();
    const nextNodes = cloneNodes(state.nodes);
    const node = nextNodes[state.activeNodeId];
    if (!node) return;
    const tab = node.tabs.find((t) => t.id === node.activeTabId) || node.tabs[0];
    if (!tab) return;

    mutator(tab, node, nextNodes);
    node.updatedAt = Date.now();

    set({ nodes: nextNodes });
    schedulePersist([node.id]);
  };

  return {
    vaultAdapter: null,
    vaultReady: false,
    showVaultModal: true,
    rememberedHandle: null,
    saveStatus: 'saved',
    syncStatus: 'idle',
    lastSavedAt: null,

    manifest: initialSnap.manifest,
    nodes: initialSnap.nodes,
    activeNodeId: 'root',
    breadcrumbs: [{ nodeId: 'root', tabId: initialSnap.nodes.root.activeTabId, label: initialSnap.manifest.title }],

    selection: { anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } },
    editingCell: null,
    editingTitleDraft: '',
    editingDraft: '',
    editingFocusTarget: 'title',
    fullNoteModalOpen: false,
    noteBarExpanded: false,
    sidebarOpen: false,
    commandPaletteOpen: false,
    shortcutsOpen: false,
    paintFormatStyle: null,

    morphTransition: null,
    pulseCellKey: null,

    internalClipboard: null,
    cutRange: null,
    lightboxSrc: null,
    backlinkChoices: null,
    backlinkToast: null,
    dropdownEditorTarget: null,

    past: [],
    future: [],

    async initApp() {
      const remembered = await getRememberedDirectoryHandle();
      if (remembered) {
        const granted = await verifyDirectoryPermission(remembered, false);
        if (granted) {
          await get().openFolderVault(remembered);
          return;
        }
        set({ rememberedHandle: remembered, showVaultModal: true });
      } else {
        set({ showVaultModal: true });
      }
    },

    async openFolderVault(handle) {
      const adapter = await openOrInitFolderVault(handle);
      const snap = await adapter.loadAll();
      loadFontsForSnapshot(snap.manifest, snap.nodes);
      const theme = snap.manifest.theme || 'light';
      document.documentElement.setAttribute('data-theme', theme);
      set({
        vaultAdapter: adapter,
        vaultReady: true,
        showVaultModal: false,
        rememberedHandle: handle,
        manifest: snap.manifest,
        nodes: snap.nodes,
        activeNodeId: snap.manifest.rootNodeId,
        breadcrumbs: buildBreadcrumbsForNode(snap.nodes, snap.manifest.rootNodeId),
        selection: { anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } },
        editingCell: null,
        past: [],
        future: [],
        saveStatus: 'saved',
        lastSavedAt: Date.now(),
      });
    },

    async reconnectRememberedVault() {
      const handle = get().rememberedHandle;
      if (!handle) return;
      const granted = await verifyDirectoryPermission(handle, true);
      if (granted) {
        await get().openFolderVault(handle);
      }
    },

    async openBrowserVault() {
      const adapter = createBrowserVaultAdapter();
      const snap = await adapter.loadAll();
      loadFontsForSnapshot(snap.manifest, snap.nodes);
      const theme = snap.manifest.theme || 'light';
      document.documentElement.setAttribute('data-theme', theme);
      set({
        vaultAdapter: adapter,
        vaultReady: true,
        showVaultModal: false,
        manifest: snap.manifest,
        nodes: snap.nodes,
        activeNodeId: snap.manifest.rootNodeId,
        breadcrumbs: buildBreadcrumbsForNode(snap.nodes, snap.manifest.rootNodeId),
        selection: { anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } },
        editingCell: null,
        past: [],
        future: [],
        saveStatus: 'saved',
        lastSavedAt: Date.now(),
      });
    },

    async reloadFromVault() {
      const state = get();
      const adapter = state.vaultAdapter;
      if (!adapter) return false;

      set({ syncStatus: 'syncing' });
      try {
        // Flush any queued local writes first before reloading disk state
        if (saveTimer) {
          clearTimeout(saveTimer);
          saveTimer = null;
          const dirtyIds = Array.from(pendingNodeIds);
          const flushManifest = pendingManifestSave;
          pendingNodeIds.clear();
          pendingManifestSave = false;
          if (flushManifest) {
            await adapter.saveManifest(get().manifest);
          }
          for (const id of dirtyIds) {
            const node = get().nodes[id];
            if (node) await adapter.saveNode(node);
            else await adapter.deleteNode(id);
          }
        }

        const snap = await adapter.loadAll();
        loadFontsForSnapshot(snap.manifest, snap.nodes);
        const prevState = get();
        const nextActiveNodeId = snap.nodes[prevState.activeNodeId]
          ? prevState.activeNodeId
          : snap.manifest.rootNodeId;

        // Preserve user's active tab per node where that tab still exists
        for (const [id, node] of Object.entries(snap.nodes)) {
          const prevTabId = prevState.nodes[id]?.activeTabId;
          if (prevTabId && node.tabs.some((t) => t.id === prevTabId)) {
            node.activeTabId = prevTabId;
          }
        }

        const theme = snap.manifest.theme || 'light';
        document.documentElement.setAttribute('data-theme', theme);

        set({
          manifest: snap.manifest,
          nodes: snap.nodes,
          activeNodeId: nextActiveNodeId,
          breadcrumbs: buildBreadcrumbsForNode(snap.nodes, nextActiveNodeId),
          editingCell: null,
          editingTitleDraft: '',
          editingDraft: '',
          saveStatus: 'saved',
          syncStatus: 'idle',
          lastSavedAt: Date.now(),
        });
        return true;
      } catch {
        set({ syncStatus: 'idle', saveStatus: 'error' });
        return false;
      }
    },

    setShowVaultModal(open) {
      set({ showVaultModal: open });
    },

    async importFullSnapshot(manifest, nodes) {
      const adapter = get().vaultAdapter;
      const cleanManifest: VaultManifest = {
        ...manifest,
        updatedAt: Date.now(),
      };
      loadFontsForSnapshot(cleanManifest, nodes);
      document.documentElement.setAttribute('data-theme', cleanManifest.theme || 'light');
      set({
        manifest: cleanManifest,
        nodes,
        activeNodeId: cleanManifest.rootNodeId,
        breadcrumbs: buildBreadcrumbsForNode(nodes, cleanManifest.rootNodeId),
        selection: { anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } },
        editingCell: null,
        past: [],
        future: [],
      });
      if (adapter) {
        await adapter.saveManifest(cleanManifest);
        for (const node of Object.values(nodes)) {
          await adapter.saveNode(node);
        }
        set({ saveStatus: 'saved', lastSavedAt: Date.now() });
      }
    },

    setWorkbookTitle(title) {
      const trimmed = title.trim() || 'Untitled spreadsheet';
      const nextManifest = { ...get().manifest, title: trimmed, updatedAt: Date.now() };
      const nextNodes = cloneNodes(get().nodes);
      const root = nextNodes[nextManifest.rootNodeId];
      if (root) {
        root.title = trimmed;
        root.updatedAt = Date.now();
      }
      const nextBreadcrumbs = get().breadcrumbs.map((b, i) =>
        i === 0 ? { ...b, label: trimmed } : b
      );
      set({ manifest: nextManifest, nodes: nextNodes, breadcrumbs: nextBreadcrumbs });
      schedulePersist(root ? [root.id] : [], true);
    },

    toggleStarred(nodeId, tabId) {
      const state = get();
      const targetNodeId = nodeId || state.activeNodeId;
      const nextNodes = cloneNodes(state.nodes);
      const targetNode = nextNodes[targetNodeId];
      if (!targetNode) return;
      const targetTabId = tabId || targetNode.activeTabId;
      const targetTab =
        targetNode.tabs.find((t) => t.id === targetTabId) || targetNode.tabs[0];
      if (!targetTab) return;

      targetTab.starred = !targetTab.starred;
      targetNode.updatedAt = Date.now();
      set({ nodes: nextNodes });
      schedulePersist([targetNodeId]);
    },

    setTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      const nextManifest = { ...get().manifest, theme, updatedAt: Date.now() };
      set({ manifest: nextManifest });
      schedulePersist([], true);
    },

    toggleGridlines() {
      const current = get().manifest.showGridlines !== false;
      const nextManifest = {
        ...get().manifest,
        showGridlines: !current,
        updatedAt: Date.now(),
      };
      set({ manifest: nextManifest });
      schedulePersist([], true);
    },

    setZoomPercent(zoomPercent) {
      const nextManifest = {
        ...get().manifest,
        zoomPercent: Math.max(50, Math.min(200, zoomPercent)),
        updatedAt: Date.now(),
      };
      set({ manifest: nextManifest });
      schedulePersist([], true);
    },

    zoomIntoCell(row, col, rect) {
      const state = get();
      if (state.editingCell) {
        state.commitEditing();
      }
      const freshState = get();
      const nextNodes = cloneNodes(freshState.nodes);
      const parentNode = nextNodes[freshState.activeNodeId];
      if (!parentNode) return;
      const parentTab = parentNode.tabs.find((t) => t.id === parentNode.activeTabId) || parentNode.tabs[0];
      if (!parentTab) return;

      const key = makeCellKey(row, col);
      const cell = parentTab.cells[key];
      const cellRef = formatCellRef(row, col);
      const preview = cell?.title?.trim() || (cell?.raw ? getFirstLinePreview(cell.raw, 28) : '');
      const childTitle = preview ? `${cellRef}: ${preview}` : `${cellRef} Sheet`;

      let childNodeId = cell?.subSheetNodeId;
      const dirtyIds: string[] = [];

      if (!childNodeId || !nextNodes[childNodeId]) {
        childNodeId = generateId('sh');
        const newNode = createEmptyNode(childNodeId, childTitle, {
          parentNodeId: parentNode.id,
          parentTabId: parentTab.id,
          parentCellKey: key,
        });
        nextNodes[childNodeId] = newNode;
        parentTab.cells[key] = {
          title: cell?.title,
          raw: cell?.raw ?? '',
          style: cell?.style,
          subSheetNodeId: childNodeId,
          updatedAt: Date.now(),
        };
        parentNode.updatedAt = Date.now();
        dirtyIds.push(parentNode.id, childNodeId);
      } else {
        nextNodes[childNodeId].title = childTitle;
        dirtyIds.push(childNodeId);
      }

      const nextBreadcrumbs = buildBreadcrumbsForNode(nextNodes, childNodeId);

      set({
        nodes: nextNodes,
        activeNodeId: childNodeId,
        breadcrumbs: nextBreadcrumbs,
        selection: { anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } },
        editingCell: null,
        morphTransition: rect ? { direction: 'in', rect, key: ++morphCounter } : null,
        pulseCellKey: null,
      });

      if (dirtyIds.length) {
        schedulePersist(dirtyIds);
      }
    },

    zoomOut(rectProvider) {
      const state = get();
      if (state.editingCell) {
        state.commitEditing();
      }
      const freshState = get();
      const currentNode = freshState.nodes[freshState.activeNodeId];
      if (!currentNode || !currentNode.parentNodeId) return;

      const parentId = currentNode.parentNodeId;
      const sourceCellKey = currentNode.parentCellKey || '0:0';
      const coord = parseCellKey(sourceCellKey);
      const rect = rectProvider ? rectProvider(sourceCellKey) : undefined;

      // Ensure parent switches to the tab containing this cell
      const nextNodes = cloneNodes(freshState.nodes);
      if (currentNode.parentTabId && nextNodes[parentId]) {
        nextNodes[parentId].activeTabId = currentNode.parentTabId;
      }

      const dirtyIds = pruneEmptyBranch(nextNodes, currentNode.id, parentId);

      set({
        nodes: nextNodes,
        activeNodeId: parentId,
        breadcrumbs: buildBreadcrumbsForNode(nextNodes, parentId),
        selection: { anchor: coord, focus: coord },
        editingCell: null,
        morphTransition: rect ? { direction: 'out', rect, key: ++morphCounter } : null,
        pulseCellKey: sourceCellKey,
      });

      if (dirtyIds.length) {
        schedulePersist(dirtyIds);
      }
    },

    jumpToBreadcrumb(index) {
      const state = get();
      if (state.editingCell) state.commitEditing();
      const freshState = get();
      const target = freshState.breadcrumbs[index];
      if (!target || target.nodeId === freshState.activeNodeId) return;

      const childAfterTarget = freshState.breadcrumbs[index + 1];
      const focusCoord = childAfterTarget?.sourceCellKey
        ? parseCellKey(childAfterTarget.sourceCellKey)
        : { row: 0, col: 0 };

      const nextNodes = cloneNodes(freshState.nodes);
      if (nextNodes[target.nodeId]) {
        nextNodes[target.nodeId].activeTabId = target.tabId;
      }

      const dirtyIds = pruneEmptyBranch(nextNodes, freshState.activeNodeId, target.nodeId);

      set({
        nodes: nextNodes,
        activeNodeId: target.nodeId,
        breadcrumbs: buildBreadcrumbsForNode(nextNodes, target.nodeId),
        selection: { anchor: focusCoord, focus: focusCoord },
        editingCell: null,
        pulseCellKey: childAfterTarget?.sourceCellKey || null,
      });

      if (dirtyIds.length) {
        schedulePersist(dirtyIds);
      }
    },

    jumpToNode(nodeId, tabId, cellCoord) {
      const state = get();
      if (state.editingCell) state.commitEditing();
      const freshState = get();
      const nextNodes = cloneNodes(freshState.nodes);
      const dirtyIds =
        freshState.activeNodeId !== nodeId
          ? pruneEmptyBranch(nextNodes, freshState.activeNodeId, nodeId)
          : [];

      const node = nextNodes[nodeId];
      if (!node) return;
      if (tabId && node.tabs.some((t) => t.id === tabId)) {
        node.activeTabId = tabId;
      }
      const targetCoord = cellCoord || { row: 0, col: 0 };
      set({
        nodes: nextNodes,
        activeNodeId: nodeId,
        breadcrumbs: buildBreadcrumbsForNode(nextNodes, nodeId),
        selection: { anchor: targetCoord, focus: targetCoord },
        editingCell: null,
        fullNoteModalOpen: false,
        pulseCellKey: cellCoord ? makeCellKey(cellCoord.row, cellCoord.col) : null,
      });

      if (dirtyIds.length) {
        schedulePersist(dirtyIds);
      }
    },

    clearMorphTransition() {
      set({ morphTransition: null });
    },

    setSelection(sel) {
      set({ selection: sel });
    },

    moveSelection(dRow, dCol, expand = false) {
      const state = get();
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      if (!tab) return;

      const base = expand ? state.selection.focus : state.selection.anchor;
      let nextRow = Math.max(0, base.row + dRow);
      let nextCol = Math.max(0, base.col + dCol);

      // Auto-expand grid gently if tabbing/arrowing past edge
      if (nextRow >= tab.rowCount) {
        mutateActiveTab((t) => {
          t.rowCount = nextRow + 10;
        }, false);
      }
      if (nextCol >= tab.colCount) {
        mutateActiveTab((t) => {
          t.colCount = nextCol + 4;
        }, false);
      }

      const freshTab = getActiveTabFromNodes(get().nodes, get().activeNodeId)!;
      nextRow = Math.min(freshTab.rowCount - 1, nextRow);
      nextCol = Math.min(freshTab.colCount - 1, nextCol);

      if (expand) {
        set({
          selection: {
            anchor: state.selection.anchor,
            focus: { row: nextRow, col: nextCol },
          },
        });
      } else {
        const nextCoord = { row: nextRow, col: nextCol };
        set({ selection: { anchor: nextCoord, focus: nextCoord } });
      }
    },

    moveSelectionToRowEdge(edge, expand = false) {
      const state = get();
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      if (!tab) return;
      const base = expand ? state.selection.focus : state.selection.anchor;
      const targetCol = edge === 'start' ? 0 : tab.colCount - 1;
      const target = { row: base.row, col: targetCol };
      set({
        selection: expand
          ? { anchor: state.selection.anchor, focus: target }
          : { anchor: target, focus: target },
      });
    },

    moveSelectionToTableOrigin(expand = false) {
      const state = get();
      const target = { row: 0, col: 0 };
      set({
        selection: expand
          ? { anchor: state.selection.anchor, focus: target }
          : { anchor: target, focus: target },
      });
    },

    moveSelectionToTableEnd(expand = false) {
      const state = get();
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      if (!tab) return;
      let maxRow = 0;
      let maxCol = 0;
      let hasData = false;
      for (const [k, cell] of Object.entries(tab.cells)) {
        if ((cell.title && cell.title.trim() !== '') || cell.raw.trim() !== '' || cell.subSheetNodeId) {
          const { row, col } = parseCellKey(k);
          if (row > maxRow) maxRow = row;
          if (col > maxCol) maxCol = col;
          hasData = true;
        }
      }
      const target = hasData
        ? { row: maxRow, col: maxCol }
        : { row: tab.rowCount - 1, col: tab.colCount - 1 };
      set({
        selection: expand
          ? { anchor: state.selection.anchor, focus: target }
          : { anchor: target, focus: target },
      });
    },

    jumpSelectionByData(dRow, dCol, expand = false) {
      const state = get();
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      if (!tab) return;

      const isNonEmpty = (r: number, c: number) => {
        const cell = tab.cells[makeCellKey(r, c)];
        return Boolean(
          cell &&
            ((cell.title && cell.title.trim() !== '') ||
              cell.raw.trim() !== '' ||
              cell.subSheetNodeId)
        );
      };

      const inBounds = (r: number, c: number) =>
        r >= 0 && r < tab.rowCount && c >= 0 && c < tab.colCount;

      const start = expand ? state.selection.focus : state.selection.anchor;
      let r = start.row;
      let c = start.col;

      if (!inBounds(r + dRow, c + dCol)) return;

      if (isNonEmpty(r, c) && isNonEmpty(r + dRow, c + dCol)) {
        while (inBounds(r + dRow, c + dCol) && isNonEmpty(r + dRow, c + dCol)) {
          r += dRow;
          c += dCol;
        }
      } else {
        r += dRow;
        c += dCol;
        while (inBounds(r + dRow, c + dCol) && !isNonEmpty(r, c)) {
          r += dRow;
          c += dCol;
        }
      }

      const target = { row: r, col: c };
      set({
        selection: expand
          ? { anchor: state.selection.anchor, focus: target }
          : { anchor: target, focus: target },
      });
    },

    startEditing(coord, initialText) {
      const tab = getActiveTabFromNodes(get().nodes, get().activeNodeId);
      const cell = tab?.cells[makeCellKey(coord.row, coord.col)];
      const existingTitle = cell?.title ?? '';
      const existingRaw = cell?.raw ?? '';

      if (initialText !== undefined) {
        set({
          selection: { anchor: coord, focus: coord },
          editingCell: coord,
          editingTitleDraft: initialText,
          editingDraft: '',
          editingFocusTarget: 'title',
          fullNoteModalOpen: false,
        });
        return;
      }

      set({
        selection: { anchor: coord, focus: coord },
        editingCell: coord,
        editingTitleDraft: existingTitle,
        editingDraft: existingRaw,
        editingFocusTarget: existingRaw !== '' ? 'body' : 'title',
        fullNoteModalOpen: false,
      });
    },

    setEditingTitleDraft(editingTitleDraft) {
      set({ editingTitleDraft });
    },

    setEditingDraft(draft) {
      set({ editingDraft: draft });
    },

    commitEditing(moveAfter) {
      const state = get();
      if (!state.editingCell) return;
      const { row, col } = state.editingCell;
      const titleDraft = state.editingTitleDraft;
      const bodyDraft = state.editingDraft;
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      const cell = tab?.cells[makeCellKey(row, col)];
      const currentTitle = cell?.title ?? '';
      const currentRaw = cell?.raw ?? '';

      set({
        editingCell: null,
        editingTitleDraft: '',
        editingDraft: '',
        fullNoteModalOpen: false,
      });
      if (titleDraft !== currentTitle || bodyDraft !== currentRaw) {
        state.setCellTitleAndRaw(row, col, titleDraft, bodyDraft);
      }
      if (moveAfter) {
        get().moveSelection(moveAfter.dRow, moveAfter.dCol, false);
      }
    },

    cancelEditing() {
      set({
        editingCell: null,
        editingTitleDraft: '',
        editingDraft: '',
        fullNoteModalOpen: false,
      });
    },

    setCellRaw(row, col, raw) {
      const tab = getActiveTabFromNodes(get().nodes, get().activeNodeId);
      const existingTitle = tab?.cells[makeCellKey(row, col)]?.title ?? '';
      get().setCellTitleAndRaw(row, col, existingTitle, raw);
    },

    setCellTitleAndRaw(row, col, title, raw) {
      mutateActiveTab((tab, node, allNodes) => {
        const key = makeCellKey(row, col);
        const existing = tab.cells[key];
        const now = Date.now();
        const cleanTitle = title.trim();

        if (cleanTitle === '' && raw === '' && !existing?.style && !existing?.subSheetNodeId && !existing?.dropdown) {
          delete tab.cells[key];
        } else {
          tab.cells[key] = {
            title: cleanTitle || undefined,
            raw,
            style: existing?.style,
            dropdown: existing?.dropdown,
            subSheetNodeId: existing?.subSheetNodeId,
            updatedAt: now,
          };
        }

        // Update child sub-sheet title if linked
        if (existing?.subSheetNodeId && allNodes[existing.subSheetNodeId]) {
          const ref = formatCellRef(row, col);
          const preview = cleanTitle || getFirstLinePreview(raw, 28);
          allNodes[existing.subSheetNodeId].title = preview ? `${ref}: ${preview}` : `${ref} Sheet`;
        }
        node.updatedAt = now;
      });
    },

    getTitledCells() {
      const { nodes } = get();
      const out: BacklinkMatch[] = [];
      for (const node of Object.values(nodes)) {
        // Compute path string
        const pathParts: string[] = [];
        let curr: SheetNode | undefined = node;
        const seen = new Set<string>();
        while (curr && !seen.has(curr.id)) {
          seen.add(curr.id);
          pathParts.unshift(curr.title);
          curr = curr.parentNodeId ? nodes[curr.parentNodeId] : undefined;
        }
        const path = pathParts.join(' › ');

        for (const tab of node.tabs) {
          for (const [key, cell] of Object.entries(tab.cells)) {
            const cleanTitle = cell.title?.trim();
            if (!cleanTitle) continue;
            const { row, col } = parseCellKey(key);
            out.push({
              nodeId: node.id,
              tabId: tab.id,
              tabName: tab.name,
              row,
              col,
              cellRef: formatCellRef(row, col),
              title: cleanTitle,
              snippet: cell.raw ? getFirstLinePreview(cell.raw, 70) : '',
              path,
            });
          }
        }
      }
      return out.sort((a, b) => a.title.localeCompare(b.title));
    },

    followBacklink(targetTitle) {
      const state = get();
      if (state.editingCell) {
        state.commitEditing();
      }
      const clean = targetTitle.trim().toLowerCase();
      if (!clean) return;

      const matches = get()
        .getTitledCells()
        .filter((m) => m.title.toLowerCase() === clean);

      if (matches.length === 0) {
        set({ backlinkToast: `No cell titled "${targetTitle}" found` });
        setTimeout(() => {
          if (get().backlinkToast?.includes(targetTitle)) {
            set({ backlinkToast: null });
          }
        }, 2400);
        return;
      }

      if (matches.length === 1) {
        get().jumpToBacklinkMatch(matches[0]);
        return;
      }

      set({ backlinkChoices: { query: targetTitle, matches } });
    },

    jumpToBacklinkMatch(match) {
      const state = get();
      if (state.editingCell) state.commitEditing();
      pushHistory(true);

      const nextNodes = cloneNodes(get().nodes);
      const targetNode = nextNodes[match.nodeId];
      if (!targetNode) return;
      if (targetNode.tabs.some((t) => t.id === match.tabId)) {
        targetNode.activeTabId = match.tabId;
      }
      const coord = { row: match.row, col: match.col };
      set({
        nodes: nextNodes,
        activeNodeId: match.nodeId,
        breadcrumbs: buildBreadcrumbsForNode(nextNodes, match.nodeId),
        selection: { anchor: coord, focus: coord },
        editingCell: null,
        backlinkChoices: null,
        pulseCellKey: makeCellKey(match.row, match.col),
      });
    },

    setBacklinkChoices(backlinkChoices) {
      set({ backlinkChoices });
    },

    toggleCellCheckbox(row, col, lineIndex) {
      const tab = getActiveTabFromNodes(get().nodes, get().activeNodeId);
      const key = makeCellKey(row, col);
      const cell = tab?.cells[key];
      if (!cell) return;
      const updated = toggleCheckboxInRaw(cell.raw, lineIndex);
      if (updated !== cell.raw) {
        get().setCellRaw(row, col, updated);
      }
    },

    applyStyleToSelection(patch) {
      if (patch.fontFamily) {
        loadGoogleFont(patch.fontFamily);
      }
      const { minRow, maxRow, minCol, maxCol } = normalizeSelection(get().selection);
      mutateActiveTab((tab) => {
        const now = Date.now();
        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            const key = makeCellKey(r, c);
            const existing = tab.cells[key];
            const nextStyle: CellStyle = { ...(existing?.style || {}), ...patch };
            tab.cells[key] = {
              title: existing?.title,
              raw: existing?.raw ?? '',
              style: nextStyle,
              dropdown: existing?.dropdown,
              subSheetNodeId: existing?.subSheetNodeId,
              updatedAt: now,
            };
          }
          if (patch.verticalWrap === 'clip') {
            const rowPrefix = `${r}:`;
            const hasAutoExpandCell = Object.entries(tab.cells).some(([k, cell]) => {
              if (!k.startsWith(rowPrefix)) return false;
              const title = cell.title?.trim() || '';
              if (!title) return false;
              return cell.style?.wrap === 'wrap' && cell.style?.verticalWrap !== 'clip';
            });
            if (!hasAutoExpandCell) {
              delete tab.rowHeights[r];
            }
          }
        }
      });
    },

    applyBordersToSelection(preset, color, lineStyle = 'solid', colorOriginDark = false) {
      const { minRow, maxRow, minCol, maxCol } = normalizeSelection(get().selection);
      mutateActiveTab((tab) => {
        const now = Date.now();
        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            const key = makeCellKey(r, c);
            const existing = tab.cells[key];
            const prevStyle = existing?.style || {};

            if (preset === 'clear') {
              const { borders: _drop, ...restStyle } = prevStyle;
              if (!existing?.title && !existing?.raw && !Object.keys(restStyle).length && !existing?.subSheetNodeId && !existing?.dropdown) {
                delete tab.cells[key];
              } else {
                tab.cells[key] = {
                  title: existing?.title,
                  raw: existing?.raw ?? '',
                  style: Object.keys(restStyle).length ? restStyle : undefined,
                  dropdown: existing?.dropdown,
                  subSheetNodeId: existing?.subSheetNodeId,
                  updatedAt: now,
                };
              }
              continue;
            }

            const prevBorders: CellBorders = prevStyle.borders || {};
            let nextBorders: CellBorders = {
              ...prevBorders,
              color: color ?? prevBorders.color,
              colorOriginDark: color !== undefined ? colorOriginDark : prevBorders.colorOriginDark,
              lineStyle,
            };

            if (preset === 'all') {
              nextBorders = { ...nextBorders, top: true, right: true, bottom: true, left: true };
            } else if (preset === 'inner') {
              nextBorders = {
                ...nextBorders,
                top: r > minRow ? true : prevBorders.top,
                bottom: r < maxRow ? true : prevBorders.bottom,
                left: c > minCol ? true : prevBorders.left,
                right: c < maxCol ? true : prevBorders.right,
              };
            } else if (preset === 'horizontal') {
              if (r > minRow) nextBorders.top = true;
              if (r < maxRow) nextBorders.bottom = true;
            } else if (preset === 'vertical') {
              if (c > minCol) nextBorders.left = true;
              if (c < maxCol) nextBorders.right = true;
            } else if (preset === 'outer') {
              if (r === minRow) nextBorders.top = true;
              if (r === maxRow) nextBorders.bottom = true;
              if (c === minCol) nextBorders.left = true;
              if (c === maxCol) nextBorders.right = true;
            } else if (preset === 'left' && c === minCol) {
              nextBorders.left = true;
            } else if (preset === 'top' && r === minRow) {
              nextBorders.top = true;
            } else if (preset === 'right' && c === maxCol) {
              nextBorders.right = true;
            } else if (preset === 'bottom' && r === maxRow) {
              nextBorders.bottom = true;
            }

            const hasAnyEdge =
              nextBorders.top || nextBorders.right || nextBorders.bottom || nextBorders.left;
            if (!hasAnyEdge) continue;

            tab.cells[key] = {
              title: existing?.title,
              raw: existing?.raw ?? '',
              style: { ...prevStyle, borders: nextBorders },
              dropdown: existing?.dropdown,
              subSheetNodeId: existing?.subSheetNodeId,
              updatedAt: now,
            };
          }
        }
      });
    },

    addCustomColor(hex) {
      const clean = hex.trim().toLowerCase();
      if (!clean) return;
      const prev = get().manifest.customColors || [];
      if (prev.some((c) => c.toLowerCase() === clean)) return;
      const nextManifest: VaultManifest = {
        ...get().manifest,
        customColors: [...prev, clean].slice(-12),
        updatedAt: Date.now(),
      };
      set({ manifest: nextManifest });
      schedulePersist([], true);
    },

    addCustomFont(fontName) {
      const clean = fontName.trim();
      if (!clean) return;
      loadGoogleFont(clean);
      const prev = get().manifest.customFonts || [];
      if (prev.some((f) => f.toLowerCase() === clean.toLowerCase())) return;
      const nextManifest: VaultManifest = {
        ...get().manifest,
        customFonts: [...prev, clean],
        updatedAt: Date.now(),
      };
      set({ manifest: nextManifest });
      schedulePersist([], true);
    },

    removeCustomFont(fontName) {
      const target = fontName.trim().toLowerCase();
      const prev = get().manifest.customFonts || [];
      const next = prev.filter((f) => f.toLowerCase() !== target);
      if (next.length === prev.length) return;
      const nextManifest: VaultManifest = {
        ...get().manifest,
        customFonts: next,
        updatedAt: Date.now(),
      };
      set({ manifest: nextManifest });
      schedulePersist([], true);
    },

    openDropdownEditor(coord) {
      const state = get();
      if (state.editingCell) {
        state.commitEditing();
      }
      const target = coord || get().selection.anchor;
      set({
        selection: coord ? { anchor: coord, focus: coord } : get().selection,
        dropdownEditorTarget: target,
      });
    },

    closeDropdownEditor() {
      set({ dropdownEditorTarget: null });
    },

    selectDropdownOption(row, col, optionLabel) {
      const tab = getActiveTabFromNodes(get().nodes, get().activeNodeId);
      const existingRaw = tab?.cells[makeCellKey(row, col)]?.raw ?? '';
      get().setCellTitleAndRaw(row, col, optionLabel ?? '', existingRaw);
    },

    applyDropdownToSelection(config, applyToMatchingGroup = true) {
      const state = get();
      const target = state.dropdownEditorTarget;
      const range =
        target &&
        (target.row !== state.selection.anchor.row || target.col !== state.selection.anchor.col)
          ? { anchor: target, focus: target }
          : state.selection;
      const { minRow, maxRow, minCol, maxCol } = normalizeSelection(range);
      const clonedConfig: CellDropdownConfig = JSON.parse(JSON.stringify(config));

      mutateActiveTab((tab) => {
        const now = Date.now();
        const prevGroupIds = new Set<string>();

        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            const key = makeCellKey(r, c);
            const existing = tab.cells[key];
            if (existing?.dropdown?.groupId) {
              prevGroupIds.add(existing.dropdown.groupId);
            }
            tab.cells[key] = {
              title: existing?.title,
              raw: existing?.raw ?? '',
              style: existing?.style,
              dropdown: JSON.parse(JSON.stringify(clonedConfig)),
              subSheetNodeId: existing?.subSheetNodeId,
              updatedAt: now,
            };
          }
        }

        if (applyToMatchingGroup && prevGroupIds.size > 0) {
          for (const [k, cell] of Object.entries(tab.cells)) {
            if (cell.dropdown?.groupId && prevGroupIds.has(cell.dropdown.groupId)) {
              tab.cells[k] = {
                ...cell,
                dropdown: JSON.parse(JSON.stringify(clonedConfig)),
                updatedAt: now,
              };
            }
          }
        }
      });

      set({ dropdownEditorTarget: null });
    },

    removeDropdownFromSelection() {
      const state = get();
      const target = state.dropdownEditorTarget;
      const range =
        target &&
        (target.row !== state.selection.anchor.row || target.col !== state.selection.anchor.col)
          ? { anchor: target, focus: target }
          : state.selection;
      const { minRow, maxRow, minCol, maxCol } = normalizeSelection(range);

      mutateActiveTab((tab) => {
        const now = Date.now();
        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            const key = makeCellKey(r, c);
            const existing = tab.cells[key];
            if (!existing) continue;
            if (!existing.title && !existing.raw && !existing.style && !existing.subSheetNodeId) {
              delete tab.cells[key];
            } else {
              const { dropdown: _drop, ...rest } = existing;
              tab.cells[key] = { ...rest, updatedAt: now };
            }
          }
        }
      });

      set({ dropdownEditorTarget: null });
    },

    clearSelectionValues() {
      const { minRow, maxRow, minCol, maxCol } = normalizeSelection(get().selection);
      mutateActiveTab((tab) => {
        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            const key = makeCellKey(r, c);
            const existing = tab.cells[key];
            if (!existing) continue;
            if (!existing.style && !existing.subSheetNodeId && !existing.dropdown) {
              delete tab.cells[key];
            } else {
              tab.cells[key] = { ...existing, title: undefined, raw: '', updatedAt: Date.now() };
            }
          }
        }
      });
    },

    clearSelectionFormatting() {
      const { minRow, maxRow, minCol, maxCol } = normalizeSelection(get().selection);
      mutateActiveTab((tab) => {
        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            const key = makeCellKey(r, c);
            const existing = tab.cells[key];
            if (!existing) continue;
            if (!existing.title && !existing.raw && !existing.subSheetNodeId && !existing.dropdown) {
              delete tab.cells[key];
            } else {
              tab.cells[key] = { ...existing, style: undefined, updatedAt: Date.now() };
            }
          }
        }
      });
    },

    activatePaintFormat() {
      const tab = getActiveTabFromNodes(get().nodes, get().activeNodeId);
      const { anchor } = get().selection;
      const cell = tab?.cells[makeCellKey(anchor.row, anchor.col)];
      set({ paintFormatStyle: cell?.style ? { ...cell.style } : {} });
    },

    applyPaintFormatIfActive(row, col) {
      const style = get().paintFormatStyle;
      if (!style) return;
      set({ selection: { anchor: { row, col }, focus: { row, col } }, paintFormatStyle: null });
      mutateActiveTab((tab) => {
        const key = makeCellKey(row, col);
        const existing = tab.cells[key];
        tab.cells[key] = {
          title: existing?.title,
          raw: existing?.raw ?? '',
          style: Object.keys(style).length ? { ...style } : undefined,
          dropdown: existing?.dropdown,
          subSheetNodeId: existing?.subSheetNodeId,
          updatedAt: Date.now(),
        };
      });
    },

    fillRangeFromAnchor(targetMaxRow, targetMaxCol) {
      const { minRow, maxRow, minCol, maxCol } = normalizeSelection(get().selection);
      const endRow = Math.max(maxRow, targetMaxRow);
      const endCol = Math.max(maxCol, targetMaxCol);

      mutateActiveTab((tab) => {
        const now = Date.now();
        const srcHeight = maxRow - minRow + 1;
        const srcWidth = maxCol - minCol + 1;

        for (let r = minRow; r <= endRow; r++) {
          for (let c = minCol; c <= endCol; c++) {
            if (r <= maxRow && c <= maxCol) continue;
            const srcR = minRow + ((r - minRow) % srcHeight);
            const srcC = minCol + ((c - minCol) % srcWidth);
            const src = tab.cells[makeCellKey(srcR, srcC)];
            if (!src) continue;

            let nextRaw = src.raw;
            // Smart numeric series when filling a single numeric cell or 2-step sequence
            const num = Number(src.raw);
            if (src.raw.trim() !== '' && !Number.isNaN(num) && srcHeight === 1 && srcWidth === 1) {
              const step = r > minRow ? r - minRow : c - minCol;
              nextRaw = String(num + step);
            }

            tab.cells[makeCellKey(r, c)] = {
              title: src.title,
              raw: nextRaw,
              style: src.style ? { ...src.style } : undefined,
              dropdown: src.dropdown ? JSON.parse(JSON.stringify(src.dropdown)) : undefined,
              updatedAt: now,
            };
          }
        }
      });

      set({
        selection: {
          anchor: { row: minRow, col: minCol },
          focus: { row: endRow, col: endCol },
        },
      });
    },

    copySelection(isCut = false) {
      const state = get();
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      if (!tab) return { tsv: '', html: '' };
      const { tsv, html, payload } = serializeRangeToClipboard(
        tab,
        state.activeNodeId,
        state.selection,
        isCut
      );
      set({
        internalClipboard: payload,
        cutRange: isCut
          ? {
              nodeId: state.activeNodeId,
              tabId: tab.id,
              ...payload.sourceRange,
            }
          : null,
      });
      return { tsv, html };
    },

    clearCutState() {
      set({ cutRange: null });
    },

    pasteFromClipboard(tsv, html) {
      const state = get();
      const { internalClipboard } = state;
      const selNorm = normalizeSelection(state.selection);
      const targetAnchor = { row: selNorm.minRow, col: selNorm.minCol };

      const useInternal =
        internalClipboard !== null &&
        (tsv === undefined || tsv === internalClipboard.tsv);

      if (useInternal && internalClipboard) {
        const srcRows = internalClipboard.cells;
        const srcH = srcRows.length;
        const srcW = Math.max(...srcRows.map((r) => r.length), 1);

        const targetH = selNorm.maxRow - selNorm.minRow + 1;
        const targetW = selNorm.maxCol - selNorm.minCol + 1;
        const tileIntoRange = srcH === 1 && srcW === 1 && (targetH > 1 || targetW > 1);
        const pasteH = tileIntoRange ? targetH : srcH;
        const pasteW = tileIntoRange ? targetW : srcW;

        const cloneSubNodeRecursive = (
          allNodes: Record<string, SheetNode>,
          srcNodeId: string,
          newParentNodeId: string,
          newParentTabId: string,
          newParentCellKey: string,
          dirty: string[]
        ): string | undefined => {
          const srcNode = allNodes[srcNodeId];
          if (!srcNode) return undefined;
          const newId = generateId('sh');
          const cloned = JSON.parse(JSON.stringify(srcNode)) as SheetNode;
          cloned.id = newId;
          cloned.parentNodeId = newParentNodeId;
          cloned.parentTabId = newParentTabId;
          cloned.parentCellKey = newParentCellKey;
          cloned.updatedAt = Date.now();
          for (const t of cloned.tabs) {
            for (const [ck, cell] of Object.entries(t.cells)) {
              if (cell.subSheetNodeId) {
                cell.subSheetNodeId = cloneSubNodeRecursive(
                  allNodes,
                  cell.subSheetNodeId,
                  newId,
                  t.id,
                  ck,
                  dirty
                );
              }
            }
          }
          allNodes[newId] = cloned;
          dirty.push(newId);
          return newId;
        };

        const extraDirty: string[] = [];
        mutateActiveTab((tab, node, allNodes) => {
          const now = Date.now();
          if (targetAnchor.row + pasteH > tab.rowCount) tab.rowCount = targetAnchor.row + pasteH + 5;
          if (targetAnchor.col + pasteW > tab.colCount) tab.colCount = targetAnchor.col + pasteW + 2;

          const isMovingSelfCut =
            internalClipboard.isCut &&
            !tileIntoRange;

          // Clear cut source cells first if cutting within same or another node
          if (isMovingSelfCut && allNodes[internalClipboard.sourceNodeId]) {
            const srcNode = allNodes[internalClipboard.sourceNodeId];
            const srcTab = srcNode.tabs.find((t) => t.id === internalClipboard.sourceTabId);
            if (srcTab) {
              const sr = internalClipboard.sourceRange;
              for (let r = sr.minRow; r <= sr.maxRow; r++) {
                for (let c = sr.minCol; c <= sr.maxCol; c++) {
                  delete srcTab.cells[makeCellKey(r, c)];
                }
              }
              srcNode.updatedAt = now;
              extraDirty.push(srcNode.id);
            }
          }

          for (let dr = 0; dr < pasteH; dr++) {
            for (let dc = 0; dc < pasteW; dc++) {
              const srcItem = srcRows[dr % srcH][dc % srcW];
              const destRow = targetAnchor.row + dr;
              const destCol = targetAnchor.col + dc;
              const destKey = makeCellKey(destRow, destCol);

              let nextSubId: string | undefined;
              if (srcItem.subSheetNodeId) {
                if (isMovingSelfCut && allNodes[srcItem.subSheetNodeId]) {
                  nextSubId = srcItem.subSheetNodeId;
                  allNodes[nextSubId].parentNodeId = node.id;
                  allNodes[nextSubId].parentTabId = tab.id;
                  allNodes[nextSubId].parentCellKey = destKey;
                  extraDirty.push(nextSubId);
                } else {
                  nextSubId = cloneSubNodeRecursive(
                    allNodes,
                    srcItem.subSheetNodeId,
                    node.id,
                    tab.id,
                    destKey,
                    extraDirty
                  );
                }
              }

              if (!srcItem.title && !srcItem.raw && !srcItem.style && !srcItem.dropdown && !nextSubId) {
                delete tab.cells[destKey];
              } else {
                tab.cells[destKey] = {
                  title: srcItem.title,
                  raw: srcItem.raw,
                  style: srcItem.style ? JSON.parse(JSON.stringify(srcItem.style)) : undefined,
                  dropdown: srcItem.dropdown
                    ? JSON.parse(JSON.stringify(srcItem.dropdown))
                    : undefined,
                  subSheetNodeId: nextSubId,
                  updatedAt: now,
                };
              }
            }
          }
        });

        if (extraDirty.length) schedulePersist(extraDirty);

        set({
          internalClipboard: internalClipboard.isCut ? null : internalClipboard,
          cutRange: null,
          selection: {
            anchor: targetAnchor,
            focus: { row: targetAnchor.row + pasteH - 1, col: targetAnchor.col + pasteW - 1 },
          },
        });
        return;
      }

      // External clipboard (Google Sheets / Excel / plain text)
      const htmlMatrix = html ? parseHtmlTableToMatrix(html) : null;
      const rows = htmlMatrix && htmlMatrix.length > 0 ? htmlMatrix : parseTsv(tsv || '');
      if (rows.length === 0) return;

      const srcH = rows.length;
      const srcW = Math.max(...rows.map((r) => r.length), 1);
      const targetH = selNorm.maxRow - selNorm.minRow + 1;
      const targetW = selNorm.maxCol - selNorm.minCol + 1;
      const tileIntoRange = srcH === 1 && srcW === 1 && (targetH > 1 || targetW > 1);
      const pasteH = tileIntoRange ? targetH : srcH;
      const pasteW = tileIntoRange ? targetW : srcW;

      mutateActiveTab((tab) => {
        const now = Date.now();
        if (targetAnchor.row + pasteH > tab.rowCount) tab.rowCount = targetAnchor.row + pasteH + 5;
        if (targetAnchor.col + pasteW > tab.colCount) tab.colCount = targetAnchor.col + pasteW + 2;

        for (let dr = 0; dr < pasteH; dr++) {
          for (let dc = 0; dc < pasteW; dc++) {
            const val = rows[dr % srcH][dc % srcW] ?? '';
            const cleanTitle = val.trim();
            const key = makeCellKey(targetAnchor.row + dr, targetAnchor.col + dc);
            const existing = tab.cells[key];
            if (cleanTitle === '' && !existing?.style && !existing?.subSheetNodeId && !existing?.dropdown) {
              delete tab.cells[key];
            } else {
              tab.cells[key] = {
                title: cleanTitle || undefined,
                raw: '',
                style: existing?.style,
                dropdown: existing?.dropdown,
                subSheetNodeId: existing?.subSheetNodeId,
                updatedAt: now,
              };
            }
          }
        }
      });

      set({
        cutRange: null,
        selection: {
          anchor: targetAnchor,
          focus: { row: targetAnchor.row + pasteH - 1, col: targetAnchor.col + pasteW - 1 },
        },
      });
    },

    copySelectionToTsv() {
      return get().copySelection(false).tsv;
    },

    pasteTsvAtSelection(tsv) {
      get().pasteFromClipboard(tsv);
    },

    toggleBulletOnSelectedCell() {
      const state = get();
      const { row, col } = state.selection.anchor;
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      const cell = tab?.cells[makeCellKey(row, col)];
      const title = cell?.title ?? '';
      const raw = cell?.raw ?? '';
      const { nextText } = togglePrefixOnLines(raw, raw.length, raw.length, '- ');
      state.setCellTitleAndRaw(row, col, title, nextText);
      set({
        editingCell: { row, col },
        editingTitleDraft: title,
        editingDraft: nextText,
        editingFocusTarget: 'body',
      });
    },

    toggleNumberedOnSelectedCell() {
      const state = get();
      const { row, col } = state.selection.anchor;
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      const cell = tab?.cells[makeCellKey(row, col)];
      const title = cell?.title ?? '';
      const raw = cell?.raw ?? '';
      const { nextText } = togglePrefixOnLines(raw, raw.length, raw.length, '1. ');
      state.setCellTitleAndRaw(row, col, title, nextText);
      set({
        editingCell: { row, col },
        editingTitleDraft: title,
        editingDraft: nextText,
        editingFocusTarget: 'body',
      });
    },

    async saveImageAsset(blob, ext = 'png') {
      const adapter = get().vaultAdapter;
      if (adapter) {
        return adapter.saveAsset(blob, ext);
      }
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(blob);
      });
    },

    async resolveAssetUrl(assetPath) {
      if (!assetPath.startsWith('assets/')) return assetPath;
      const adapter = get().vaultAdapter;
      if (!adapter) return null;
      return adapter.resolveAssetUrl(assetPath);
    },

    setLightboxSrc(lightboxSrc) {
      set({ lightboxSrc });
    },

    mergeSelectedCells() {
      const { minRow, maxRow, minCol, maxCol } = normalizeSelection(get().selection);
      mutateActiveTab((tab) => {
        const existingIdx = tab.merges.findIndex(
          (m) =>
            m.startRow === minRow &&
            m.endRow === maxRow &&
            m.startCol === minCol &&
            m.endCol === maxCol
        );
        if (existingIdx >= 0) {
          tab.merges.splice(existingIdx, 1);
          return;
        }
        if (minRow === maxRow && minCol === maxCol) return;
        // Remove overlapping merges
        tab.merges = tab.merges.filter(
          (m) =>
            m.endRow < minRow ||
            m.startRow > maxRow ||
            m.endCol < minCol ||
            m.startCol > maxCol
        );
        tab.merges.push({ startRow: minRow, startCol: minCol, endRow: maxRow, endCol: maxCol });
      });
    },

    switchTab(tabId) {
      const state = get();
      if (state.editingCell) state.commitEditing();
      const nextNodes = cloneNodes(get().nodes);
      const node = nextNodes[state.activeNodeId];
      if (!node || !node.tabs.some((t) => t.id === tabId)) return;
      node.activeTabId = tabId;
      node.updatedAt = Date.now();
      set({
        nodes: nextNodes,
        breadcrumbs: buildBreadcrumbsForNode(nextNodes, node.id),
        selection: { anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } },
        editingCell: null,
      });
      schedulePersist([node.id]);
    },

    switchTabByOffset(delta) {
      const state = get();
      const node = state.nodes[state.activeNodeId];
      if (!node || node.tabs.length <= 1) return;
      const currentIdx = node.tabs.findIndex((t) => t.id === node.activeTabId);
      const baseIdx = currentIdx >= 0 ? currentIdx : 0;
      const nextIdx = Math.max(0, Math.min(node.tabs.length - 1, baseIdx + delta));
      if (nextIdx === baseIdx) return;
      get().switchTab(node.tabs[nextIdx].id);
    },

    addTab() {
      mutateActiveTab((_t, node) => {
        let idx = node.tabs.length + 1;
        while (node.tabs.some((t) => t.name === `Sheet${idx}`)) idx++;
        const newTab = createEmptyTab(`Sheet${idx}`);
        node.tabs.push(newTab);
        node.activeTabId = newTab.id;
      });
      set({ selection: { anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } } });
    },

    renameTab(tabId, name) {
      const trimmed = name.trim();
      if (!trimmed) return;
      mutateActiveTab((_t, node) => {
        const target = node.tabs.find((t) => t.id === tabId);
        if (target) target.name = trimmed;
      });
    },

    deleteTab(tabId) {
      mutateActiveTab((_t, node) => {
        if (node.tabs.length <= 1) return;
        const idx = node.tabs.findIndex((t) => t.id === tabId);
        if (idx < 0) return;
        node.tabs.splice(idx, 1);
        if (node.activeTabId === tabId) {
          node.activeTabId = node.tabs[Math.max(0, idx - 1)].id;
        }
      });
    },

    duplicateTab(tabId) {
      mutateActiveTab((_t, node) => {
        const src = node.tabs.find((t) => t.id === tabId);
        if (!src) return;
        const copy = JSON.parse(JSON.stringify(src)) as SheetTab;
        copy.id = generateId('tab');
        copy.name = `${src.name} (Copy)`;
        node.tabs.push(copy);
        node.activeTabId = copy.id;
      });
    },

    setTabColor(tabId, color) {
      mutateActiveTab((_t, node) => {
        const target = node.tabs.find((t) => t.id === tabId);
        if (target) target.color = color;
      });
    },

    reorderTab(fromTabId, toTabId) {
      if (fromTabId === toTabId) return;
      const node = get().nodes[get().activeNodeId];
      if (!node) return;
      const fromIdx = node.tabs.findIndex((t) => t.id === fromTabId);
      const toIdx = node.tabs.findIndex((t) => t.id === toTabId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
      mutateActiveTab((_t, activeNode) => {
        const srcIdx = activeNode.tabs.findIndex((t) => t.id === fromTabId);
        const dstIdx = activeNode.tabs.findIndex((t) => t.id === toTabId);
        if (srcIdx < 0 || dstIdx < 0 || srcIdx === dstIdx) return;
        const [moved] = activeNode.tabs.splice(srcIdx, 1);
        activeNode.tabs.splice(dstIdx, 0, moved);
      });
    },

    setColWidth(col, width) {
      mutateActiveTab((tab) => {
        tab.colWidths[col] = Math.max(46, Math.min(600, Math.round(width)));
      }, false);
    },

    setRowHeight(row, height) {
      mutateActiveTab((tab) => {
        const clamped = Math.max(22, Math.min(480, Math.round(height)));
        if (clamped === DEFAULT_ROW_HEIGHT) {
          delete tab.rowHeights[row];
        } else {
          tab.rowHeights[row] = clamped;
        }
      }, false);
    },

    addRows(count) {
      mutateActiveTab((tab) => {
        tab.rowCount += count;
      });
    },

    addCols(count) {
      mutateActiveTab((tab) => {
        tab.colCount += count;
      });
    },

    insertRowAt(rowIndex) {
      mutateActiveTab((tab) => {
        const nextCells: Record<string, CellData> = {};
        const nextHeights: Record<number, number> = {};
        for (const [k, val] of Object.entries(tab.cells)) {
          const { row, col } = parseCellKey(k);
          nextCells[makeCellKey(row >= rowIndex ? row + 1 : row, col)] = val;
        }
        for (const [rStr, h] of Object.entries(tab.rowHeights)) {
          const r = Number(rStr);
          nextHeights[r >= rowIndex ? r + 1 : r] = h;
        }
        tab.cells = nextCells;
        tab.rowHeights = nextHeights;
        tab.rowCount += 1;
      });
    },

    deleteRowAt(rowIndex) {
      mutateActiveTab((tab) => {
        if (tab.rowCount <= 1) return;
        const nextCells: Record<string, CellData> = {};
        const nextHeights: Record<number, number> = {};
        for (const [k, val] of Object.entries(tab.cells)) {
          const { row, col } = parseCellKey(k);
          if (row === rowIndex) continue;
          nextCells[makeCellKey(row > rowIndex ? row - 1 : row, col)] = val;
        }
        for (const [rStr, h] of Object.entries(tab.rowHeights)) {
          const r = Number(rStr);
          if (r === rowIndex) continue;
          nextHeights[r > rowIndex ? r - 1 : r] = h;
        }
        tab.cells = nextCells;
        tab.rowHeights = nextHeights;
        tab.rowCount -= 1;
      });
    },

    insertColAt(colIndex) {
      mutateActiveTab((tab) => {
        const nextCells: Record<string, CellData> = {};
        const nextWidths: Record<number, number> = {};
        for (const [k, val] of Object.entries(tab.cells)) {
          const { row, col } = parseCellKey(k);
          nextCells[makeCellKey(row, col >= colIndex ? col + 1 : col)] = val;
        }
        for (const [cStr, w] of Object.entries(tab.colWidths)) {
          const c = Number(cStr);
          nextWidths[c >= colIndex ? c + 1 : c] = w;
        }
        tab.cells = nextCells;
        tab.colWidths = nextWidths;
        tab.colCount += 1;
      });
    },

    deleteColAt(colIndex) {
      mutateActiveTab((tab) => {
        if (tab.colCount <= 1) return;
        const nextCells: Record<string, CellData> = {};
        const nextWidths: Record<number, number> = {};
        for (const [k, val] of Object.entries(tab.cells)) {
          const { row, col } = parseCellKey(k);
          if (col === colIndex) continue;
          nextCells[makeCellKey(row, col > colIndex ? col - 1 : col)] = val;
        }
        for (const [cStr, w] of Object.entries(tab.colWidths)) {
          const c = Number(cStr);
          if (c === colIndex) continue;
          nextWidths[c > colIndex ? c - 1 : c] = w;
        }
        tab.cells = nextCells;
        tab.colWidths = nextWidths;
        tab.colCount -= 1;
      });
    },

    reorderRow(fromRow, toRow) {
      if (fromRow === toRow) return;
      mutateActiveTab((tab) => {
        const remapIndex = (r: number) => {
          if (r === fromRow) return toRow;
          if (fromRow < toRow && r > fromRow && r <= toRow) return r - 1;
          if (fromRow > toRow && r >= toRow && r < fromRow) return r + 1;
          return r;
        };
        const nextCells: Record<string, CellData> = {};
        for (const [k, val] of Object.entries(tab.cells)) {
          const { row, col } = parseCellKey(k);
          nextCells[makeCellKey(remapIndex(row), col)] = val;
        }
        const nextHeights: Record<number, number> = {};
        for (const [rStr, h] of Object.entries(tab.rowHeights)) {
          nextHeights[remapIndex(Number(rStr))] = h;
        }
        tab.cells = nextCells;
        tab.rowHeights = nextHeights;
      });
    },

    reorderCol(fromCol, toCol) {
      if (fromCol === toCol) return;
      mutateActiveTab((tab) => {
        const remapIndex = (c: number) => {
          if (c === fromCol) return toCol;
          if (fromCol < toCol && c > fromCol && c <= toCol) return c - 1;
          if (fromCol > toCol && c >= toCol && c < fromCol) return c + 1;
          return c;
        };
        const nextCells: Record<string, CellData> = {};
        for (const [k, val] of Object.entries(tab.cells)) {
          const { row, col } = parseCellKey(k);
          nextCells[makeCellKey(row, remapIndex(col))] = val;
        }
        const nextWidths: Record<number, number> = {};
        for (const [cStr, w] of Object.entries(tab.colWidths)) {
          nextWidths[remapIndex(Number(cStr))] = w;
        }
        tab.cells = nextCells;
        tab.colWidths = nextWidths;
      });
    },

    setFrozen(rows, cols) {
      mutateActiveTab((tab) => {
        tab.frozenRows = Math.max(0, rows);
        tab.frozenCols = Math.max(0, cols);
      });
    },

    deleteSubSheetAtCell(row, col) {
      const state = get();
      const tab = getActiveTabFromNodes(state.nodes, state.activeNodeId);
      const key = makeCellKey(row, col);
      const subId = tab?.cells[key]?.subSheetNodeId;
      if (!subId) return;

      pushHistory();
      const nextNodes = cloneNodes(state.nodes);
      const activeNode = nextNodes[state.activeNodeId];
      const activeTab = activeNode.tabs.find((t) => t.id === activeNode.activeTabId) || activeNode.tabs[0];
      if (activeTab.cells[key]) {
        activeTab.cells[key] = {
          ...activeTab.cells[key],
          subSheetNodeId: undefined,
          updatedAt: Date.now(),
        };
      }

      // Collect subId and all descendants
      const toDelete: string[] = [];
      const queue = [subId];
      while (queue.length) {
        const curr = queue.shift()!;
        const node = nextNodes[curr];
        if (!node) continue;
        toDelete.push(curr);
        for (const t of node.tabs) {
          for (const c of Object.values(t.cells)) {
            if (c.subSheetNodeId) queue.push(c.subSheetNodeId);
          }
        }
        delete nextNodes[curr];
      }

      set({ nodes: nextNodes });
      schedulePersist([activeNode.id, ...toDelete]);
    },

    setFullNoteModalOpen(fullNoteModalOpen) {
      if (fullNoteModalOpen && !get().editingCell) return;
      set({ fullNoteModalOpen });
    },

    setNoteBarExpanded(noteBarExpanded) {
      set({ noteBarExpanded });
    },

    setSidebarOpen(sidebarOpen) {
      set({ sidebarOpen });
    },

    setCommandPaletteOpen(commandPaletteOpen) {
      set({ commandPaletteOpen });
    },

    setShortcutsOpen(shortcutsOpen) {
      set({ shortcutsOpen });
    },

    undo() {
      const { past, future, nodes, activeNodeId, breadcrumbs, selection } = get();
      if (past.length === 0) return;
      const prev = past[past.length - 1];
      const currentTabId = getActiveTabFromNodes(nodes, activeNodeId)?.id || '';
      const currentSnap: HistorySnapshot = {
        nodes: prev.isNavOnly ? nodes : cloneNodes(nodes),
        activeNodeId,
        activeTabId: currentTabId,
        breadcrumbs: [...breadcrumbs],
        selection: { anchor: { ...selection.anchor }, focus: { ...selection.focus } },
        isNavOnly: prev.isNavOnly,
      };
      let nextNodes = prev.isNavOnly ? nodes : prev.nodes;
      if (prev.isNavOnly && prev.activeTabId && nextNodes[prev.activeNodeId]) {
        const targetNode = nextNodes[prev.activeNodeId];
        if (targetNode.activeTabId !== prev.activeTabId) {
          nextNodes = {
            ...nextNodes,
            [prev.activeNodeId]: { ...targetNode, activeTabId: prev.activeTabId },
          };
        }
      }
      set({
        nodes: nextNodes,
        activeNodeId: prev.activeNodeId,
        breadcrumbs: prev.breadcrumbs,
        selection: prev.selection,
        past: past.slice(0, -1),
        future: [currentSnap, ...future.slice(0, 59)],
        editingCell: null,
        pulseCellKey: prev.isNavOnly ? makeCellKey(prev.selection.anchor.row, prev.selection.anchor.col) : null,
      });
      if (!prev.isNavOnly) {
        schedulePersist(Object.keys(prev.nodes));
      }
    },

    redo() {
      const { past, future, nodes, activeNodeId, breadcrumbs, selection } = get();
      if (future.length === 0) return;
      const next = future[0];
      const currentTabId = getActiveTabFromNodes(nodes, activeNodeId)?.id || '';
      const currentSnap: HistorySnapshot = {
        nodes: next.isNavOnly ? nodes : cloneNodes(nodes),
        activeNodeId,
        activeTabId: currentTabId,
        breadcrumbs: [...breadcrumbs],
        selection: { anchor: { ...selection.anchor }, focus: { ...selection.focus } },
        isNavOnly: next.isNavOnly,
      };
      let nextNodes = next.isNavOnly ? nodes : next.nodes;
      if (next.isNavOnly && next.activeTabId && nextNodes[next.activeNodeId]) {
        const targetNode = nextNodes[next.activeNodeId];
        if (targetNode.activeTabId !== next.activeTabId) {
          nextNodes = {
            ...nextNodes,
            [next.activeNodeId]: { ...targetNode, activeTabId: next.activeTabId },
          };
        }
      }
      set({
        nodes: nextNodes,
        activeNodeId: next.activeNodeId,
        breadcrumbs: next.breadcrumbs,
        selection: next.selection,
        past: [...past.slice(-59), currentSnap],
        future: future.slice(1),
        editingCell: null,
        pulseCellKey: next.isNavOnly ? makeCellKey(next.selection.anchor.row, next.selection.anchor.col) : null,
      });
      if (!next.isNavOnly) {
        schedulePersist(Object.keys(next.nodes));
      }
    },
  };
});

export { DEFAULT_COLS, DEFAULT_COL_WIDTH, DEFAULT_ROWS, DEFAULT_ROW_HEIGHT };
