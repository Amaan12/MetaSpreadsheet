import React, { useState } from 'react';
import { ChevronDown, Pencil } from 'lucide-react';
import type { BorderLineStyle, BorderPreset } from '../../types/sheet';
import { ColorPalettePopover } from './ColorPalettePopover';

interface BorderPopoverProps {
  currentColor?: string;
  currentLineStyle?: BorderLineStyle;
  customColors: string[];
  onApplyPreset: (preset: BorderPreset, color?: string, lineStyle?: BorderLineStyle) => void;
  onAddCustomColor: (hex: string) => void;
}

const BORDER_PRESET_LABELS: { preset: BorderPreset; label: string }[] = [
  { preset: 'all', label: 'All borders' },
  { preset: 'inner', label: 'Inner borders' },
  { preset: 'horizontal', label: 'Horizontal borders' },
  { preset: 'vertical', label: 'Vertical borders' },
  { preset: 'outer', label: 'Outer borders' },
  { preset: 'left', label: 'Left border' },
  { preset: 'top', label: 'Top border' },
  { preset: 'right', label: 'Right border' },
  { preset: 'bottom', label: 'Bottom border' },
  { preset: 'clear', label: 'Clear borders' },
];

const BORDER_STYLES: { value: BorderLineStyle; label: string; dash?: string; h: number }[] = [
  { value: 'solid', label: 'Thin', h: 1.5 },
  { value: 'medium', label: 'Medium', h: 2.5 },
  { value: 'thick', label: 'Thick', h: 3.5 },
  { value: 'dashed', label: 'Dashed', h: 1.5, dash: '4 2.5' },
  { value: 'dotted', label: 'Dotted', h: 1.5, dash: '1.5 2' },
];

const BorderPresetIcon: React.FC<{ preset: BorderPreset }> = ({ preset }) => {
  const solid = 'currentColor';
  const muted = 'rgba(128, 134, 139, 0.42)';
  const d = '1.6 1.6';

  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
      {/* Subtle inner grid guide lines */}
      <line x1="9" y1="3" x2="9" y2="15" stroke={preset === 'all' || preset === 'inner' || preset === 'vertical' ? solid : muted} strokeWidth={preset === 'all' || preset === 'inner' || preset === 'vertical' ? 1.5 : 1.1} strokeDasharray={preset === 'all' || preset === 'inner' || preset === 'vertical' ? undefined : d} />
      <line x1="3" y1="9" x2="15" y2="9" stroke={preset === 'all' || preset === 'inner' || preset === 'horizontal' ? solid : muted} strokeWidth={preset === 'all' || preset === 'inner' || preset === 'horizontal' ? 1.5 : 1.1} strokeDasharray={preset === 'all' || preset === 'inner' || preset === 'horizontal' ? undefined : d} />

      {/* Outer perimeter edges */}
      <line x1="3" y1="3" x2="15" y2="3" stroke={preset === 'all' || preset === 'outer' || preset === 'top' ? solid : muted} strokeWidth={preset === 'all' || preset === 'outer' || preset === 'top' ? 1.7 : 1.1} strokeDasharray={preset === 'all' || preset === 'outer' || preset === 'top' ? undefined : d} />
      <line x1="3" y1="15" x2="15" y2="15" stroke={preset === 'all' || preset === 'outer' || preset === 'bottom' ? solid : muted} strokeWidth={preset === 'all' || preset === 'outer' || preset === 'bottom' ? 1.7 : 1.1} strokeDasharray={preset === 'all' || preset === 'outer' || preset === 'bottom' ? undefined : d} />
      <line x1="3" y1="3" x2="3" y2="15" stroke={preset === 'all' || preset === 'outer' || preset === 'left' ? solid : muted} strokeWidth={preset === 'all' || preset === 'outer' || preset === 'left' ? 1.7 : 1.1} strokeDasharray={preset === 'all' || preset === 'outer' || preset === 'left' ? undefined : d} />
      <line x1="15" y1="3" x2="15" y2="15" stroke={preset === 'all' || preset === 'outer' || preset === 'right' ? solid : muted} strokeWidth={preset === 'all' || preset === 'outer' || preset === 'right' ? 1.7 : 1.1} strokeDasharray={preset === 'all' || preset === 'outer' || preset === 'right' ? undefined : d} />
    </svg>
  );
};

export const BorderPopover: React.FC<BorderPopoverProps> = ({
  currentColor,
  currentLineStyle = 'solid',
  customColors,
  onApplyPreset,
  onAddCustomColor,
}) => {
  const [selectedColor, setSelectedColor] = useState<string | undefined>(currentColor);
  const [selectedStyle, setSelectedStyle] = useState<BorderLineStyle>(currentLineStyle);
  const [subMenu, setSubMenu] = useState<'color' | 'style' | null>(null);

  return (
    <div
      className="animate-menu-pop relative flex w-max items-stretch gap-2 rounded-xl border p-2.5 text-xs"
      style={{
        backgroundColor: 'var(--bg-menu)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-menu)',
        color: 'var(--text-primary)',
      }}
    >
      {/* 5x2 Border Presets */}
      <div className="grid shrink-0 grid-cols-5 gap-1">
        {BORDER_PRESET_LABELS.map(({ preset, label }) => (
          <button
            key={preset}
            type="button"
            title={label}
            aria-label={label}
            onClick={() => onApplyPreset(preset, selectedColor, selectedStyle)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-black/5"
            style={{ color: 'var(--text-secondary)' }}
          >
            <BorderPresetIcon preset={preset} />
          </button>
        ))}
      </div>

      {/* Vertical Divider */}
      <div className="my-1 w-[1px] shrink-0" style={{ backgroundColor: 'var(--border-subtle)' }} />

      {/* Right controls: Border color + Border style */}
      <div className="flex shrink-0 flex-col justify-between gap-1.5">
        <div className="relative">
          <button
            type="button"
            title="Border color"
            aria-label="Border color"
            onClick={() => setSubMenu(subMenu === 'color' ? null : 'color')}
            className="flex h-8 items-center gap-1 rounded-md px-1.5 transition-colors hover:bg-black/5"
            style={{
              backgroundColor: subMenu === 'color' ? 'var(--bg-toolbar-active)' : 'transparent',
            }}
          >
            <div className="flex flex-col items-center">
              <Pencil size={13} />
              <div
                className="mt-0.5 h-[3px] w-4 rounded-full"
                style={{ backgroundColor: selectedColor || 'var(--text-primary)' }}
              />
            </div>
            <ChevronDown size={11} />
          </button>

          {subMenu === 'color' && (
            <div className="absolute left-0 top-full z-50 mt-1">
              <ColorPalettePopover
                currentColor={selectedColor}
                customColors={customColors}
                onSelect={(hex) => {
                  setSelectedColor(hex);
                  setSubMenu(null);
                }}
                onAddCustomColor={onAddCustomColor}
              />
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            title="Border style"
            aria-label="Border style"
            onClick={() => setSubMenu(subMenu === 'style' ? null : 'style')}
            className="flex h-8 items-center gap-1 rounded-md px-1.5 transition-colors hover:bg-black/5"
            style={{
              backgroundColor: subMenu === 'style' ? 'var(--bg-toolbar-active)' : 'transparent',
            }}
          >
            <svg width="16" height="14" viewBox="0 0 18 14" fill="none">
              <line x1="1" y1="2.5" x2="17" y2="2.5" stroke="currentColor" strokeWidth="1.6" />
              <line x1="1" y1="7" x2="17" y2="7" stroke="currentColor" strokeWidth="1.4" strokeDasharray="4 2" />
              <line x1="1" y1="11.5" x2="17" y2="11.5" stroke="currentColor" strokeWidth="1.4" strokeDasharray="1.5 2" />
            </svg>
            <ChevronDown size={11} />
          </button>

          {subMenu === 'style' && (
            <div
              className="animate-menu-pop absolute left-0 top-full z-50 mt-1 flex w-36 flex-col gap-0.5 rounded-xl border p-1.5"
              style={{
                backgroundColor: 'var(--bg-menu)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-menu)',
              }}
            >
              {BORDER_STYLES.map((st) => {
                const active = selectedStyle === st.value;
                return (
                  <button
                    key={st.value}
                    type="button"
                    aria-label={`Border style: ${st.label}`}
                    onClick={() => {
                      setSelectedStyle(st.value);
                      setSubMenu(null);
                    }}
                    className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-black/5"
                    style={{
                      backgroundColor: active ? 'var(--bg-toolbar-active)' : 'transparent',
                      color: active ? 'var(--text-accent)' : 'var(--text-primary)',
                    }}
                  >
                    <svg width="46" height="8" viewBox="0 0 46 8" fill="none">
                      <line
                        x1="0"
                        y1="4"
                        x2="46"
                        y2="4"
                        stroke="currentColor"
                        strokeWidth={st.h}
                        strokeDasharray={st.dash}
                      />
                    </svg>
                    <span className="text-[10px] opacity-75">{st.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
