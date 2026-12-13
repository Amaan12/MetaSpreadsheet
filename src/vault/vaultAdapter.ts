import { openDB, type IDBPDatabase } from 'idb';
import type { SheetNode, SheetTab, VaultManifest, VaultMode, VaultSnapshot } from '../types/sheet';
import { colIndexToLetter, parseCellKey } from '../utils/coords';
import {
  VAULT_AGENTS_MD,
  buildHybridSavePlan,
  collectOwnedNoteFilenames,
  hydrateNodesWithNotes,
} from './hybridVault';

const DB_NAME = 'meta-spreadsheet-db';
const DB_VERSION = 2;
const STORE_HANDLES = 'handles';
const STORE_BROWSER_VAULT = 'browserVault';
const STORE_ASSETS = 'assets';
const assetUrlCache = new Map<string, string>();

export const DEFAULT_ROWS = 50;
export const DEFAULT_COLS = 26;
export const DEFAULT_COL_WIDTH = 104;
export const DEFAULT_ROW_HEIGHT = 24;

export function generateId(prefix = 'sh'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rand}`;
}

export function createEmptyTab(name = 'Sheet1', id = generateId('tab')): SheetTab {
  return {
    id,
    name,
    rowCount: DEFAULT_ROWS,
    colCount: DEFAULT_COLS,
    colWidths: {},
    rowHeights: {},
    frozenRows: 0,
    frozenCols: 0,
    merges: [],
    cells: {},
  };
}

export function createEmptyNode(
  id: string,
  title: string,
  parentInfo?: { parentNodeId: string; parentTabId: string; parentCellKey: string }
): SheetNode {
  const now = Date.now();
  const tab = createEmptyTab('Sheet1');
  return {
    id,
    title,
    parentNodeId: parentInfo?.parentNodeId,
    parentTabId: parentInfo?.parentTabId,
    parentCellKey: parentInfo?.parentCellKey,
    activeTabId: tab.id,
    tabs: [tab],
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultSnapshot(title = 'Untitled spreadsheet'): VaultSnapshot {
  const now = Date.now();
  const rootNode = createEmptyNode('root', title);
  return {
    manifest: {
      version: 1,
      title,
      rootNodeId: 'root',
      starred: false,
      theme: 'light',
      showGridlines: true,
      zoomPercent: 100,
      createdAt: now,
      updatedAt: now,
    },
    nodes: {
      root: rootNode,
    },
  };
}

async function getDb(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES);
      }
      if (!db.objectStoreNames.contains(STORE_BROWSER_VAULT)) {
        db.createObjectStore(STORE_BROWSER_VAULT);
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS);
      }
    },
  });
}

export function isFolderVaultSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function saveRememberedDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_HANDLES, handle, 'lastVault');
  } catch {
    // Ignore storage quota errors
  }
}

export async function getRememberedDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await getDb();
    const handle = await db.get(STORE_HANDLES, 'lastVault');
    return handle || null;
  } catch {
    return null;
  }
}

export async function clearRememberedDirectoryHandle(): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE_HANDLES, 'lastVault');
  } catch {
    // Ignore
  }
}

export async function verifyDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  requestIfPrompt = true
): Promise<boolean> {
  const opts = { mode: 'readwrite' as const };
  const h = handle as unknown as {
    queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
    requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
  };
  if (h.queryPermission) {
    const current = await h.queryPermission(opts);
    if (current === 'granted') return true;
  }
  if (requestIfPrompt && h.requestPermission) {
    const requested = await h.requestPermission(opts);
    return requested === 'granted';
  }
  return false;
}

async function writeTextFile(
  dir: FileSystemDirectoryHandle,
  filename: string,
  content: string
): Promise<void> {
  const fileHandle = await dir.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

async function readTextFile(dir: FileSystemDirectoryHandle, filename: string): Promise<string | null> {
  try {
    const fileHandle = await dir.getFileHandle(filename, { create: false });
    const file = await fileHandle.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

export interface VaultAdapter {
  mode: VaultMode;
  vaultName: string;
  loadAll(): Promise<VaultSnapshot>;
  saveManifest(manifest: VaultManifest): Promise<void>;
  saveNode(node: SheetNode): Promise<void>;
  deleteNode(nodeId: string): Promise<void>;
  saveAsset(blob: Blob, ext?: string): Promise<string>;
  resolveAssetUrl(assetPath: string): Promise<string | null>;
  exportMarkdownTree?(snapshot: VaultSnapshot): Promise<number>;
}

export async function openOrInitFolderVault(
  dirHandle: FileSystemDirectoryHandle
): Promise<VaultAdapter> {
  void saveRememberedDirectoryHandle(dirHandle);
  const [sheetsDir, notesDir, assetsDir] = await Promise.all([
    dirHandle.getDirectoryHandle('sheets', { create: true }),
    dirHandle.getDirectoryHandle('notes', { create: true }),
    dirHandle.getDirectoryHandle('assets', { create: true }),
  ]);

  const diskNodesCache: Record<string, SheetNode> = {};
  const nodeOwnedNotes = new Map<string, Set<string>>();
  let agentsEnsured = false;

  const ensureAgentsGuide = async () => {
    if (agentsEnsured) return;
    agentsEnsured = true;
    try {
      const existing = await readTextFile(dirHandle, 'AGENTS.md');
      if (!existing || !existing.includes('metaspreadsheet-schema:v1')) {
        await writeTextFile(dirHandle, 'AGENTS.md', VAULT_AGENTS_MD);
      }
    } catch {
      // Ignore write error if read-only
    }
  };

  const adapter: VaultAdapter = {
    mode: 'folder',
    vaultName: dirHandle.name,

    async loadAll(): Promise<VaultSnapshot> {
      void ensureAgentsGuide();
      const manifestRaw = await readTextFile(dirHandle, 'vault.json');
      if (!manifestRaw) {
        const fresh = createDefaultSnapshot(dirHandle.name || 'Untitled spreadsheet');
        await Promise.all([
          adapter.saveManifest(fresh.manifest),
          adapter.saveNode(fresh.nodes.root),
        ]);
        return fresh;
      }

      const manifest = JSON.parse(manifestRaw) as VaultManifest;
      const nodes: Record<string, SheetNode> = {};

      const iter = (sheetsDir as unknown as {
        values: () => AsyncIterable<FileSystemHandle>;
      }).values();

      for await (const entry of iter) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) {
          try {
            const file = await (entry as FileSystemFileHandle).getFile();
            const parsed = JSON.parse(await file.text()) as SheetNode;
            if (parsed && parsed.id) {
              nodes[parsed.id] = parsed;
            }
          } catch {
            // Skip malformed file
          }
        }
      }

      if (!nodes[manifest.rootNodeId]) {
        const fallbackRoot = createEmptyNode(manifest.rootNodeId || 'root', manifest.title);
        nodes[fallbackRoot.id] = fallbackRoot;
        await adapter.saveNode(fallbackRoot);
      }

      // Reset cache & batch-read external notes/*.md files cleanly
      for (const k of Object.keys(diskNodesCache)) delete diskNodesCache[k];
      nodeOwnedNotes.clear();

      const notePathsToRead = new Set<string>();
      for (const node of Object.values(nodes)) {
        diskNodesCache[node.id] = JSON.parse(JSON.stringify(node)) as SheetNode;
        const owned = new Set<string>();
        for (const tab of node.tabs) {
          for (const cell of Object.values(tab.cells)) {
            if (cell.noteFile && cell.noteFile.startsWith('notes/')) {
              notePathsToRead.add(cell.noteFile);
              owned.add(cell.noteFile.slice('notes/'.length));
            }
          }
        }
        nodeOwnedNotes.set(node.id, owned);
      }

      const notesMap = new Map<string, string>();
      const paths = Array.from(notePathsToRead);
      const BATCH_SIZE = 40;
      for (let i = 0; i < paths.length; i += BATCH_SIZE) {
        const chunk = paths.slice(i, i + BATCH_SIZE);
        await Promise.all(
          chunk.map(async (relPath) => {
            const fname = relPath.slice('notes/'.length);
            const mdText = await readTextFile(notesDir, fname);
            if (mdText !== null) {
              notesMap.set(relPath, mdText);
            }
          })
        );
      }
      hydrateNodesWithNotes(nodes, notesMap);

      return { manifest, nodes };
    },

    async saveManifest(manifest: VaultManifest): Promise<void> {
      await writeTextFile(dirHandle, 'vault.json', JSON.stringify(manifest, null, 2));
    },

    async saveNode(node: SheetNode): Promise<void> {
      // Preserve known disk noteFile pointers across repeated in-memory saves
      const prevCached = diskNodesCache[node.id];
      const enrichedNode = JSON.parse(JSON.stringify(node)) as SheetNode;
      if (prevCached) {
        for (const tab of enrichedNode.tabs) {
          const prevTab = prevCached.tabs.find((t) => t.id === tab.id);
          if (!prevTab) continue;
          for (const [key, cell] of Object.entries(tab.cells)) {
            if (!cell.noteFile && prevTab.cells[key]?.noteFile) {
              cell.noteFile = prevTab.cells[key].noteFile;
            }
          }
        }
      }

      const claimedElsewhere = collectOwnedNoteFilenames(diskNodesCache, node.id);
      const plan = buildHybridSavePlan(enrichedNode, claimedElsewhere);

      for (const item of plan.notesToWrite) {
        await writeTextFile(notesDir, item.filename, item.content);
      }

      // Delete obsolete or renamed .md files previously owned by this node
      const prevOwned = nodeOwnedNotes.get(node.id) || new Set<string>();
      const nextOwned = new Set<string>(plan.activeNoteFilenames);
      for (const oldFile of prevOwned) {
        if (!nextOwned.has(oldFile) && !claimedElsewhere.has(oldFile)) {
          try {
            await notesDir.removeEntry(oldFile);
          } catch {
            // Already absent
          }
        }
      }

      diskNodesCache[node.id] = plan.diskNode;
      nodeOwnedNotes.set(node.id, nextOwned);
      await writeTextFile(sheetsDir, `${node.id}.json`, JSON.stringify(plan.diskNode, null, 2));
    },

    async deleteNode(nodeId: string): Promise<void> {
      const claimedElsewhere = collectOwnedNoteFilenames(diskNodesCache, nodeId);
      const owned = nodeOwnedNotes.get(nodeId) || new Set<string>();
      for (const fname of owned) {
        if (!claimedElsewhere.has(fname)) {
          try {
            await notesDir.removeEntry(fname);
          } catch {
            // Already absent
          }
        }
      }
      nodeOwnedNotes.delete(nodeId);
      delete diskNodesCache[nodeId];
      try {
        await sheetsDir.removeEntry(`${nodeId}.json`);
      } catch {
        // Already absent
      }
    },

    async saveAsset(blob: Blob, ext = 'png'): Promise<string> {
      const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
      const filename = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${cleanExt}`;
      const fileHandle = await assetsDir.getFileHandle(filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      const relPath = `assets/${filename}`;
      assetUrlCache.set(`${dirHandle.name}:${relPath}`, URL.createObjectURL(blob));
      return relPath;
    },

    async resolveAssetUrl(assetPath: string): Promise<string | null> {
      const cacheKey = `${dirHandle.name}:${assetPath}`;
      const cached = assetUrlCache.get(cacheKey);
      if (cached) return cached;
      try {
        const filename = assetPath.replace(/^assets\//, '');
        const fileHandle = await assetsDir.getFileHandle(filename, { create: false });
        const file = await fileHandle.getFile();
        const url = URL.createObjectURL(file);
        assetUrlCache.set(cacheKey, url);
        return url;
      } catch {
        return null;
      }
    },

    async exportMarkdownTree(snapshot: VaultSnapshot): Promise<number> {
      const exportsDir = await dirHandle.getDirectoryHandle('exports', { create: true });
      const mdDir = await exportsDir.getDirectoryHandle('markdown', { create: true });
      let count = 0;

      for (const node of Object.values(snapshot.nodes)) {
        const md = renderNodeAsMarkdown(node);
        const safeName = `${node.id}_${node.title.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 40)}.md`;
        await writeTextFile(mdDir, safeName, md);
        count++;
      }
      return count;
    },
  };

  return adapter;
}

export function createBrowserVaultAdapter(): VaultAdapter {
  return {
    mode: 'browser',
    vaultName: 'Browser Local Storage',

    async loadAll(): Promise<VaultSnapshot> {
      const db = await getDb();
      const manifest = (await db.get(STORE_BROWSER_VAULT, 'manifest')) as VaultManifest | undefined;
      const nodesMap = (await db.get(STORE_BROWSER_VAULT, 'nodes')) as
        | Record<string, SheetNode>
        | undefined;

      if (!manifest || !nodesMap || !nodesMap[manifest.rootNodeId]) {
        const fresh = createDefaultSnapshot('Untitled spreadsheet');
        await db.put(STORE_BROWSER_VAULT, fresh.manifest, 'manifest');
        await db.put(STORE_BROWSER_VAULT, fresh.nodes, 'nodes');
        return fresh;
      }
      return { manifest, nodes: nodesMap };
    },

    async saveManifest(manifest: VaultManifest): Promise<void> {
      const db = await getDb();
      await db.put(STORE_BROWSER_VAULT, manifest, 'manifest');
    },

    async saveNode(node: SheetNode): Promise<void> {
      const db = await getDb();
      const nodes = ((await db.get(STORE_BROWSER_VAULT, 'nodes')) as Record<string, SheetNode>) || {};
      nodes[node.id] = node;
      await db.put(STORE_BROWSER_VAULT, nodes, 'nodes');
    },

    async deleteNode(nodeId: string): Promise<void> {
      const db = await getDb();
      const nodes = ((await db.get(STORE_BROWSER_VAULT, 'nodes')) as Record<string, SheetNode>) || {};
      delete nodes[nodeId];
      await db.put(STORE_BROWSER_VAULT, nodes, 'nodes');
    },

    async saveAsset(blob: Blob, ext = 'png'): Promise<string> {
      const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
      const filename = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${cleanExt}`;
      const relPath = `assets/${filename}`;
      const db = await getDb();
      await db.put(STORE_ASSETS, blob, relPath);
      assetUrlCache.set(`browser:${relPath}`, URL.createObjectURL(blob));
      return relPath;
    },

    async resolveAssetUrl(assetPath: string): Promise<string | null> {
      const cacheKey = `browser:${assetPath}`;
      const cached = assetUrlCache.get(cacheKey);
      if (cached) return cached;
      try {
        const db = await getDb();
        const blob = (await db.get(STORE_ASSETS, assetPath)) as Blob | undefined;
        if (!blob) return null;
        const url = URL.createObjectURL(blob);
        assetUrlCache.set(cacheKey, url);
        return url;
      } catch {
        return null;
      }
    },
  };
}

export function renderNodeAsMarkdown(node: SheetNode): string {
  const lines: string[] = [`# ${node.title} (${node.id})`, ''];
  for (const tab of node.tabs) {
    lines.push(`## ${tab.name}`, '');
    const entries = Object.entries(tab.cells).sort((a, b) => {
      const ca = parseCellKey(a[0]);
      const cb = parseCellKey(b[0]);
      return ca.row !== cb.row ? ca.row - cb.row : ca.col - cb.col;
    });
    for (const [key, cell] of entries) {
      if (!cell.title && !cell.raw && !cell.subSheetNodeId) continue;
      const { row, col } = parseCellKey(key);
      const ref = `${colIndexToLetter(col)}${row + 1}`;
      const subNote = cell.subSheetNodeId ? ` *(nested sheet: \`${cell.subSheetNodeId}\`)*` : '';
      const headingSuffix = cell.title ? ` — ${cell.title}` : '';
      lines.push(`### ${ref}${headingSuffix}${subNote}`);
      if (cell.raw) lines.push(cell.raw);
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function exportTabAsCsv(tab: SheetTab): string {
  let maxRow = 0;
  let maxCol = 0;
  for (const key of Object.keys(tab.cells)) {
    const { row, col } = parseCellKey(key);
    if (row > maxRow) maxRow = row;
    if (col > maxCol) maxCol = col;
  }
  const rows: string[] = [];
  for (let r = 0; r <= maxRow; r++) {
    const cols: string[] = [];
    for (let c = 0; c <= maxCol; c++) {
      const cell = tab.cells[`${r}:${c}`];
      const raw = cell?.title && cell?.raw
        ? `${cell.title}\n${cell.raw}`
        : cell?.title || cell?.raw || '';
      if (/[",\n\r]/.test(raw)) {
        cols.push(`"${raw.replace(/"/g, '""')}"`);
      } else {
        cols.push(raw);
      }
    }
    rows.push(cols.join(','));
  }
  return rows.join('\n');
}
