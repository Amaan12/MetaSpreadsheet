import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2, X } from 'lucide-react';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import type { DropdownOption } from '../../types/sheet';
import { isDarkTheme } from '../../utils/colors';
import { formatCellRef, formatSelectionRef, makeCellKey } from '../../utils/coords';
import {
  DROPDOWN_COLOR_PRESETS,
  createDefaultDropdownConfig,
  resolveDropdownPillColors,
} from '../../utils/dropdowns';

export const DropdownEditorModal: React.FC = () => {
  const dropdownEditorTarget = useWorkbookStore((s) => s.dropdownEditorTarget);
  const nodes = useWorkbookStore((s) => s.nodes);
  const activeNodeId = useWorkbookStore((s) => s.activeNodeId);
  const selection = useWorkbookStore((s) => s.selection);
  const theme = useWorkbookStore((s) => s.manifest.theme);
  const closeDropdownEditor = useWorkbookStore((s) => s.closeDropdownEditor);
  const applyDropdownToSelection = useWorkbookStore((s) => s.applyDropdownToSelection);
  const removeDropdownFromSelection = useWorkbookStore((s) => s.removeDropdownFromSelection);

  const darkTheme = isDarkTheme(theme);
  const activeNode = nodes[activeNodeId];
  const activeTab =
    activeNode?.tabs.find((t) => t.id === activeNode.activeTabId) || activeNode?.tabs[0];
  const targetCell =
    dropdownEditorTarget && activeTab
      ? activeTab.cells[makeCellKey(dropdownEditorTarget.row, dropdownEditorTarget.col)]
      : undefined;

  const existingConfig = targetCell?.dropdown;
  const [options, setOptions] = useState<DropdownOption[]>([]);
  const [groupId, setGroupId] = useState<string | undefined>(undefined);
  const [applyToGroup, setApplyToGroup] = useState(true);
  const [openColorForId, setOpenColorForId] = useState<string | null>(null);

  useEffect(() => {
    if (!dropdownEditorTarget) return;
    const cfg = existingConfig
      ? (JSON.parse(JSON.stringify(existingConfig)) as { groupId?: string; options: DropdownOption[] })
      : createDefaultDropdownConfig(targetCell?.title);
    setOptions(cfg.options);
    setGroupId(cfg.groupId);
    setApplyToGroup(true);
    setOpenColorForId(null);
  }, [dropdownEditorTarget, existingConfig, targetCell?.title]);

  useEffect(() => {
    if (!dropdownEditorTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (openColorForId) setOpenColorForId(null);
        else closeDropdownEditor();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dropdownEditorTarget, openColorForId, closeDropdownEditor]);

  if (!dropdownEditorTarget) return null;

  const rangeMatchesTarget =
    selection.anchor.row === dropdownEditorTarget.row &&
    selection.anchor.col === dropdownEditorTarget.col;
  const targetLabel = rangeMatchesTarget
    ? formatSelectionRef(selection)
    : formatCellRef(dropdownEditorTarget.row, dropdownEditorTarget.col);

  const handleAddOption = () => {
    const nextColor =
      DROPDOWN_COLOR_PRESETS[(options.length + 1) % DROPDOWN_COLOR_PRESETS.length].id;
    setOptions((prev) => [
      ...prev,
      {
        id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: `Option ${prev.length + 1}`,
        color: nextColor,
      },
    ]);
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= options.length) return;
    setOptions((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleSave = () => {
    const cleaned = options
      .map((opt) => ({ ...opt, label: opt.label.trim() }))
      .filter((opt) => opt.label !== '');
    if (cleaned.length === 0) {
      removeDropdownFromSelection();
      return;
    }
    applyDropdownToSelection(
      {
        groupId: groupId || `dd_${Math.random().toString(36).slice(2, 9)}`,
        options: cleaned,
      },
      applyToGroup
    );
  };

  return (
    <div
      onMouseDown={closeDropdownEditor}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
    >
      <div
        onMouseDown={(e) => {
          e.stopPropagation();
          setOpenColorForId(null);
        }}
        className="animate-modal-pop flex w-full max-w-md flex-col overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: 'var(--bg-menu)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h2 className="text-sm font-semibold">Dropdown options</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Apply to cell/range <span className="font-medium">{targetLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={closeDropdownEditor}
            aria-label="Close"
            className="rounded-full p-1 hover:bg-black/10"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Options list */}
        <div className="max-h-80 space-y-2 overflow-y-auto px-5 py-4">
          {options.map((opt, idx) => {
            const pill = resolveDropdownPillColors(opt.color, darkTheme);
            return (
              <div key={opt.id} className="relative flex items-center gap-2">
                {/* Color dot + chevron */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    aria-label={`Color for ${opt.label || `option ${idx + 1}`}`}
                    title="Choose option pill color"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenColorForId(openColorForId === opt.id ? null : opt.id);
                    }}
                    className="flex h-8 items-center gap-1 rounded-full border px-2 transition-colors hover:brightness-95"
                    style={{
                      backgroundColor: pill.bg,
                      color: pill.text,
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: pill.text, opacity: 0.75 }}
                    />
                    <ChevronDown size={11} />
                  </button>

                  {openColorForId === opt.id && (
                    <div
                      onMouseDown={(e) => e.stopPropagation()}
                      className="animate-menu-pop absolute left-0 top-full z-50 mt-1 grid w-36 grid-cols-3 gap-1.5 rounded-xl border p-2"
                      style={{
                        backgroundColor: 'var(--bg-menu)',
                        borderColor: 'var(--border-subtle)',
                        boxShadow: 'var(--shadow-menu)',
                      }}
                    >
                      {DROPDOWN_COLOR_PRESETS.map((preset) => {
                        const swatch = darkTheme ? preset.darkBg : preset.lightBg;
                        const textCol = darkTheme ? preset.darkText : preset.lightText;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            title={preset.label}
                            aria-label={`Pill color ${preset.label}`}
                            onClick={() => {
                              setOptions((prev) =>
                                prev.map((item) =>
                                  item.id === opt.id ? { ...item, color: preset.id } : item
                                )
                              );
                              setOpenColorForId(null);
                            }}
                            className="flex h-6 items-center justify-center rounded-full border text-[10px] font-semibold transition-transform hover:scale-105"
                            style={{
                              backgroundColor: swatch,
                              color: textCol,
                              borderColor:
                                opt.color === preset.id
                                  ? 'var(--border-selection)'
                                  : 'transparent',
                            }}
                          >
                            Aa
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Option label input */}
                <input
                  type="text"
                  value={opt.label}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOptions((prev) =>
                      prev.map((item) => (item.id === opt.id ? { ...item, label: val } : item))
                    );
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSave();
                    }
                  }}
                  placeholder={`Option ${idx + 1}`}
                  aria-label={`Dropdown option ${idx + 1}`}
                  className="h-8 min-w-0 flex-1 rounded-lg border px-2.5 text-xs outline-none focus:border-[var(--border-selection)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />

                {/* Reorder / Delete */}
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  title="Move up"
                  className="rounded p-1 hover:bg-black/5 disabled:opacity-30"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  disabled={idx === options.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  title="Move down"
                  className="rounded p-1 hover:bg-black/5 disabled:opacity-30"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  disabled={options.length <= 1}
                  onClick={() =>
                    setOptions((prev) => prev.filter((item) => item.id !== opt.id))
                  }
                  title="Remove option"
                  aria-label={`Delete option ${opt.label || idx + 1}`}
                  className="rounded p-1 hover:bg-black/5 disabled:opacity-30"
                  style={{ color: 'var(--text-danger)' }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddOption}
            className="mt-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-black/5"
            style={{ color: 'var(--text-accent)' }}
          >
            <Plus size={14} />
            <span>Add another item</span>
          </button>

          {existingConfig?.groupId && (
            <label
              className="mt-2 flex cursor-pointer items-center gap-2 pt-2 text-[11px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <input
                type="checkbox"
                checked={applyToGroup}
                onChange={(e) => setApplyToGroup(e.target.checked)}
                style={{ accentColor: 'var(--border-selection)' }}
              />
              <span>Update all linked dropdown cells with these options</span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between border-t px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {existingConfig ? (
            <button
              type="button"
              onClick={removeDropdownFromSelection}
              className="rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-black/5"
              style={{ color: 'var(--text-danger)' }}
            >
              Remove dropdown
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeDropdownEditor}
              className="rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-black/5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg px-4 py-1.5 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--border-selection)' }}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
