# MetaSpreadsheet

A local-first 2D spreadsheet where every cell can hold a title, Obsidian-style Markdown notes with `[[wikilinks]]`, and an infinitely nestable child spreadsheet.

**Live app:** https://amaan12.github.io/MetaSpreadsheet/

## Browser Support
- **Local Vault Folder:** Chrome or Edge on `https://` or `http://localhost` (in Brave, enable `brave://flags/#file-system-access-api`).
- **Browser Local Storage (IndexedDB):** Works in any modern browser.

## Key Shortcuts
| Shortcut | Action |
| --- | --- |
| `Enter` / Double-click | Edit cell title & Markdown notes |
| `Shift+Enter` | Move from title to notes / smart newline inside notes |
| `Ctrl+.` / `Ctrl+/` | Bullet list / numbered list |
| `[[Title]]` | Autocomplete & jump to titled cells across sheets (`Ctrl+Z` returns) |
| `Alt+.` / `Ctrl+Alt+.` | Zoom into / out of nested cell spreadsheet |
| `Ctrl+K` | Search sheets, cells, and starred boards |
| Header **Sync** icon (`↻`) | Reload disk changes made by external editors or AI agents |

## Vault Structure
```text
YourVault/
├── vault.json          # Theme, zoom, custom colors, root metadata
├── AGENTS.md           # Schema guide for AI agents editing files on disk
├── sheets/*.json       # Sheet layouts, cell titles, styles, borders, sub-sheet links
├── notes/*.md          # Created/renamed/deleted automatically for cells with note bodies
└── assets/*            # Pasted/dropped images
```

## Run Locally
```bash
npm install
npm run dev
```
Or run `npm run build` and launch `Start-MetaSpreadsheet.bat` on Windows.
