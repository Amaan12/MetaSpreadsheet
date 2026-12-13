import React, { useEffect } from 'react';
import { CornerDownLeft, Link2, Layers, X } from 'lucide-react';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { formatCellRef } from '../../utils/coords';

export const BacklinkPickerModal: React.FC = () => {
  const backlinkChoices = useWorkbookStore((s) => s.backlinkChoices);
  const backlinkToast = useWorkbookStore((s) => s.backlinkToast);
  const setBacklinkChoices = useWorkbookStore((s) => s.setBacklinkChoices);
  const jumpToBacklinkMatch = useWorkbookStore((s) => s.jumpToBacklinkMatch);

  useEffect(() => {
    if (!backlinkChoices) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setBacklinkChoices(null);
      } else if (e.key === 'Enter' && backlinkChoices.matches.length > 0) {
        e.preventDefault();
        jumpToBacklinkMatch(backlinkChoices.matches[0]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [backlinkChoices, jumpToBacklinkMatch, setBacklinkChoices]);

  return (
    <>
      {backlinkToast && (
        <div
          role="status"
          className="fixed bottom-12 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-md"
          style={{
            backgroundColor: 'var(--bg-menu)',
            borderColor: 'var(--border-selection)',
            color: 'var(--text-primary)',
          }}
        >
          <Link2 size={13} style={{ color: 'var(--text-accent)' }} />
          <span>{backlinkToast}</span>
        </div>
      )}

      {backlinkChoices && (
        <div
          onMouseDown={() => setBacklinkChoices(null)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 p-4 pt-24 backdrop-blur-[1px]"
        >
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="animate-modal-pop w-full max-w-lg overflow-hidden rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-menu)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-modal)',
            }}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2">
                <Link2 size={16} style={{ color: 'var(--text-accent)' }} />
                <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Choose target for [[{backlinkChoices.query}]]
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBacklinkChoices(null)}
                className="rounded p-1 hover:bg-black/5"
                style={{ color: 'var(--text-secondary)' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto p-1.5">
              {backlinkChoices.matches.map((m, idx) => {
                const ref = m.cellRef || formatCellRef(m.row, m.col);
                return (
                  <button
                    key={`${m.nodeId}-${m.tabId}-${m.cellRef}`}
                    type="button"
                    onClick={() => jumpToBacklinkMatch(m)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-black/5"
                    style={{
                      backgroundColor: idx === 0 ? 'var(--bg-toolbar-hover)' : 'transparent',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                        <span>{m.title}</span>
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: 'var(--bg-badge)',
                            color: 'var(--text-badge)',
                          }}
                        >
                          {ref} · {m.tabName}
                        </span>
                      </div>
                      <div className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {m.path}
                        {m.snippet ? ` — ${m.snippet}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      <Layers size={12} />
                      <CornerDownLeft size={12} />
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center justify-between border-t px-4 py-2 text-[11px]"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <span>Multiple cells share this title. Pick one to navigate.</span>
              <span>Ctrl+Z brings you back</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
