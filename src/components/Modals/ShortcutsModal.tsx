import React from 'react';
import { X } from 'lucide-react';
import { useWorkbookStore } from '../../store/useWorkbookStore';

export const ShortcutsModal: React.FC = () => {
  const { shortcutsOpen, setShortcutsOpen } = useWorkbookStore();
  if (!shortcutsOpen) return null;

  const rows: [string, string][] = [
    ['Alt + .', 'Expand / Zoom into selected cell as a nested spreadsheet'],
    ['Ctrl + Alt + . / Alt + ,', 'Zoom out back to parent spreadsheet'],
    ['Alt + ↑ / ↓', 'Traverse bottom sheet tabs (Up: previous sheet, Down: next sheet)'],
    ['Enter / F2', 'Edit cell with Obsidian Live Preview (or commit & move down)'],
    ['Ctrl + Enter', 'Open / expand selected cell note in centered Full-Note Modal'],
    ['Shift + Enter (editing)', 'New line inside cell (auto-continues bullets/tasks/numbers)'],
    ['Tab / Shift + Tab', 'Indent/outdent list lines, or move to next/previous cell'],
    ['Ctrl + .', 'Insert / toggle a bullet (- ) in the active cell'],
    ['Ctrl + /', 'Insert / toggle a numbered list (1. ) in the active cell'],
    ['Ctrl + Shift + X', 'Toggle a task checkbox (- [ ] ) while editing'],
    ['Ctrl + A', 'Select all cells in current sheet (or all text while editing)'],
    ['Home / End', 'Jump to first / last cell of current row (or line start/end while editing)'],
    ['Ctrl + Home / End', 'Jump to A1 / bottom-right data cell'],
    ['Ctrl + Arrow', 'Snap to start / end of every non-empty cell group'],
    ['Ctrl + C / X / V', 'Copy / Cut / Paste cells & images (Google Sheets compatible)'],
    ['Ctrl + K', 'Search all notes, cells, and nested sheets in Vault'],
    ['Ctrl + Z / Ctrl + Y', 'Undo / Redo'],
    ['Ctrl + B / Ctrl + I', 'Bold / Italic (Markdown inside editor, style on cell)'],
    ['> [!note], ==hi==, ```', 'Obsidian callouts, highlights, code blocks, tables & images (drag corner to resize)'],
  ];

  return (
    <div
      onMouseDown={() => setShortcutsOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[1px] p-4"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-xl rounded-2xl border p-5"
        style={{
          backgroundColor: 'var(--bg-menu)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Keyboard Shortcuts &amp; Obsidian Markdown
          </h3>
          <button
            onClick={() => setShortcutsOpen(false)}
            className="rounded-full p-1 hover:bg-black/10"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-1 text-xs">
          {rows.map(([keys, desc]) => (
            <div
              key={keys}
              className="flex items-center justify-between gap-4 border-b pb-2"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <code
                className="shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-semibold"
                style={{
                  backgroundColor: 'var(--bg-code)',
                  color: 'var(--text-accent)',
                }}
              >
                {keys}
              </code>
              <span className="text-right" style={{ color: 'var(--text-secondary)' }}>
                {desc}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
