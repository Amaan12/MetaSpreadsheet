import type { SheetNode } from '../types/sheet';
import { colIndexToLetter, parseCellKey } from '../utils/coords';

export const VAULT_AGENTS_MD = `<!-- metaspreadsheet-schema:v1 -->
# MetaSpreadsheet Vault Guide for AI Agents

This folder is a **MetaSpreadsheet Vault** (2D hierarchical spreadsheets + Obsidian-compatible Markdown notes).
You can read, create, style, and edit everything directly on disk—after editing, the user clicks the **Sync** button in MetaSpreadsheet's top bar to reload changes.

## Folder Structure
- \`vault.json\` — Workbook manifest (\`title\`, \`rootNodeId\`, \`theme\`, \`zoomPercent\`, \`showGridlines\`, \`customColors\`).
- \`sheets/<nodeId>.json\` — One JSON file per sheet node (\`root.json\` is the top-level workbook; nested child sheets inside cells use \`sh_<id>.json\`).
- \`notes/<Title>.md\` — Plain Markdown files for cells that contain note content (cell \`raw\` text). Title-only cells stay inline inside \`sheets/*.json\` with no \`.md\` file.
- \`assets/*\` — Pasted/dropped images referenced as \`![alt|width](assets/img_...png)\`.

## Cell Object Format (\`tab.cells["row:col"]\`, 0-indexed)
\`\`\`json
{
  "title": "Q3 Roadmap",
  "raw": "",
  "noteFile": "notes/Q3 Roadmap.md",
  "style": {
    "bold": true,
    "italic": false,
    "strikethrough": false,
    "fontFamily": "Montserrat, sans-serif",
    "fontSize": 12,
    "color": "#990000",
    "bg": "#d9d2e9",
    "align": "left",
    "wrap": "wrap",
    "verticalWrap": "expand",
    "borders": {
      "top": true,
      "right": true,
      "bottom": true,
      "left": true,
      "color": "#1155cc",
      "lineStyle": "medium"
    }
  },
  "dropdown": {
    "groupId": "dd_status",
    "options": [
      { "id": "opt_1", "label": "Pending", "color": "red" },
      { "id": "opt_2", "label": "Done", "color": "green" },
      { "id": "opt_3", "label": "Future", "color": "blue" }
    ]
  },
  "subSheetNodeId": "sh_abc123",
  "updatedAt": 1797173000000
}
\`\`\`

### Rules for Editing Safely
1. **Cell coordinates:** Map keys are \`"row:col"\` (0-indexed, so \`A1\` is \`"0:0"\`, \`B3\` is \`"2:1"\`).
2. **Titles vs. Notes:**
   - Put table labels, numbers, categories, and \`=FORMULAS()\` in \`title\` (with \`raw: ""\` and no \`noteFile\`).
   - For long Markdown notes, edit or create \`notes/<Name>.md\` and set \`"noteFile": "notes/<Name>.md"\` (keeping \`"raw": ""\` in JSON). MetaSpreadsheet also supports inline \`"raw"\` if you write JSON directly.
   - Supported Markdown inside notes: headings, \`- \` bullets, \`- [ ]\` tasks, \`1.\` lists, \`**bold**\`, \`*italic*\`, \`==highlight==\`, tables, callouts (\`> [!note]\`), and wikilinks (\`[[Target Cell Title]]\`).
3. **Nested Sub-Sheets:** To embed a nested spreadsheet inside cell \`r:c\`, create \`sheets/sh_<id>.json\` with \`parentNodeId\`, \`parentTabId\`, \`parentCellKey: "r:c"\`, and set \`subSheetNodeId: "sh_<id>"\` on the parent cell.
4. **Themes & Adaptive Colors:** Setting \`bg\` or \`color\` using Google Sheets hexes (with \`bgOriginDark: false\` / \`colorOriginDark: false\` for light-picked shades, or \`true\` for dark-picked shades) automatically mirrors brightness between Light and Dark themes.
`;

export function sanitizeNoteBasename(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 80)
    .trim();
  return cleaned;
}

export interface HybridSavePlan {
  diskNode: SheetNode;
  notesToWrite: Array<{ relPath: string; filename: string; content: string }>;
  activeNoteFilenames: string[];
  cellNoteFileUpdates: Record<string, Record<string, string | undefined>>;
}

/**
 * Splits a SheetNode into its compact JSON payload (storing title/styles/links cleanly with
 * external `noteFile` pointers and `raw: ""`) plus the list of Markdown files under `notes/`
 * that must exist for cells with note content.
 */
export function buildHybridSavePlan(
  node: SheetNode,
  claimedFilenamesElsewhere: Set<string> = new Set()
): HybridSavePlan {
  const diskNode = JSON.parse(JSON.stringify(node)) as SheetNode;
  const notesToWrite: Array<{ relPath: string; filename: string; content: string }> = [];
  const usedInThisNode = new Set<string>(claimedFilenamesElsewhere);
  const cellNoteFileUpdates: Record<string, Record<string, string | undefined>> = {};

  for (const tab of diskNode.tabs) {
    cellNoteFileUpdates[tab.id] = {};
    const entries = Object.entries(tab.cells).sort((a, b) => {
      const ca = parseCellKey(a[0]);
      const cb = parseCellKey(b[0]);
      return ca.row !== cb.row ? ca.row - cb.row : ca.col - cb.col;
    });

    for (const [key, cell] of entries) {
      const hasNoteBody = typeof cell.raw === 'string' && cell.raw.trim() !== '';
      if (!hasNoteBody) {
        delete cell.noteFile;
        cell.raw = '';
        cellNoteFileUpdates[tab.id][key] = undefined;
        continue;
      }

      const { row, col } = parseCellKey(key);
      const cellRef = `${colIndexToLetter(col)}${row + 1}`;
      const baseTitle = cell.title ? sanitizeNoteBasename(cell.title) : '';
      const base = baseTitle || `_untitled_${node.id}_${cellRef}`;

      // Keep existing file if its base still matches or if untitled didn't gain a conflicting title
      const existingFilename = cell.noteFile?.startsWith('notes/')
        ? cell.noteFile.slice('notes/'.length)
        : undefined;

      let chosen = '';
      if (
        existingFilename &&
        !usedInThisNode.has(existingFilename) &&
        (existingFilename === `${base}.md` ||
          existingFilename.startsWith(`${base} (`))
      ) {
        chosen = existingFilename;
      } else {
        const primary = `${base}.md`;
        if (!usedInThisNode.has(primary)) {
          chosen = primary;
        } else {
          const tagged = `${base} (${node.id === 'root' ? cellRef : `${node.id}_${cellRef}`}).md`;
          if (!usedInThisNode.has(tagged)) {
            chosen = tagged;
          } else {
            let n = 2;
            while (usedInThisNode.has(`${base} (${n}).md`)) n++;
            chosen = `${base} (${n}).md`;
          }
        }
      }

      usedInThisNode.add(chosen);
      const relPath = `notes/${chosen}`;
      notesToWrite.push({ relPath, filename: chosen, content: cell.raw });
      cell.noteFile = relPath;
      cell.raw = '';
      cellNoteFileUpdates[tab.id][key] = relPath;
    }
  }

  return {
    diskNode,
    notesToWrite,
    activeNoteFilenames: Array.from(
      new Set(notesToWrite.map((n) => n.filename))
    ),
    cellNoteFileUpdates,
  };
}

/**
 * Collects every filename in `notes/` currently owned by any node EXCEPT `excludeNodeId`.
 */
export function collectOwnedNoteFilenames(
  nodes: Record<string, SheetNode>,
  excludeNodeId?: string
): Set<string> {
  const owned = new Set<string>();
  for (const node of Object.values(nodes)) {
    if (node.id === excludeNodeId) continue;
    for (const tab of node.tabs) {
      for (const cell of Object.values(tab.cells)) {
        if (cell.noteFile && cell.noteFile.startsWith('notes/')) {
          owned.add(cell.noteFile.slice('notes/'.length));
        }
      }
    }
  }
  return owned;
}

/**
 * Hydrates in-memory `SheetNode` cells by loading `cell.raw` from external Markdown text
 * whenever `cell.noteFile` is present (while preserving backwards-compatible inline `cell.raw`).
 */
export function hydrateNodesWithNotes(
  nodes: Record<string, SheetNode>,
  notesByRelPath: Map<string, string>
): void {
  for (const node of Object.values(nodes)) {
    for (const tab of node.tabs) {
      for (const cell of Object.values(tab.cells)) {
        if (cell.noteFile && notesByRelPath.has(cell.noteFile)) {
          cell.raw = notesByRelPath.get(cell.noteFile) ?? '';
        }
      }
    }
  }
}
