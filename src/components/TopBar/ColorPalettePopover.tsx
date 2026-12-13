import React, { useRef } from 'react';
import { Check, Pipette, Plus } from 'lucide-react';
import {
  GOOGLE_SHEETS_PALETTE_ROWS,
  STANDARD_COLORS,
  isLightHex,
} from '../../utils/colors';

interface ColorPalettePopoverProps {
  currentColor?: string;
  customColors: string[];
  onSelect: (hex: string | undefined) => void;
  onAddCustomColor: (hex: string) => void;
}

const DropletOffIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 2.5C9 2.5 4.5 7.6 4.5 11a4.5 4.5 0 0 0 8.1 2.7" />
    <path d="M13.4 10.6c-.2-1.8-1.8-4.5-3.3-6.5" />
    <line x1="2.5" y1="2.5" x2="15.5" y2="15.5" />
  </svg>
);

export const ColorPalettePopover: React.FC<ColorPalettePopoverProps> = ({
  currentColor,
  customColors,
  onSelect,
  onAddCustomColor,
}) => {
  const customInputRef = useRef<HTMLInputElement>(null);
  const activeHex = currentColor?.trim().toLowerCase();

  const renderSwatch = (hex: string, keyPrefix: string) => {
    const isSelected = activeHex === hex.toLowerCase();
    const light = isLightHex(hex);
    return (
      <button
        key={`${keyPrefix}-${hex}`}
        type="button"
        title={hex.toUpperCase()}
        aria-label={`Color ${hex.toUpperCase()}`}
        onClick={() => onSelect(hex)}
        className="relative flex h-[19px] w-[19px] items-center justify-center rounded-full border transition-transform hover:scale-110"
        style={{
          backgroundColor: hex,
          borderColor: light ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.14)',
        }}
      >
        {isSelected && (
          <Check
            size={11}
            strokeWidth={2.75}
            style={{ color: light ? '#1f1f1f' : '#ffffff' }}
          />
        )}
      </button>
    );
  };

  return (
    <div
      className="animate-menu-pop w-[238px] rounded-xl border p-2.5 text-xs"
      style={{
        backgroundColor: 'var(--bg-menu)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-menu)',
        color: 'var(--text-primary)',
      }}
    >
      <button
        type="button"
        onClick={() => onSelect(undefined)}
        className="mb-2 flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12px] font-medium transition-colors hover:bg-black/5"
        style={{ color: 'var(--text-primary)' }}
      >
        <DropletOffIcon />
        <span>Reset</span>
      </button>

      {/* 8x10 Google Sheets color grid */}
      <div className="flex flex-col gap-1">
        {GOOGLE_SHEETS_PALETTE_ROWS.map((rowColors, rIdx) => (
          <div key={rIdx} className="grid grid-cols-10 gap-1">
            {rowColors.map((hex) => renderSwatch(hex, `r${rIdx}`))}
          </div>
        ))}
      </div>

      {/* Standard colors */}
      <div className="mt-2.5">
        <div
          className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          Standard
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {STANDARD_COLORS.map((hex) => renderSwatch(hex, 'std'))}
        </div>
      </div>

      {/* Custom colors */}
      <div
        className="mt-2.5 border-t pt-2"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div
          className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          Custom
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {customColors.map((hex) => renderSwatch(hex, 'cust'))}
          <button
            type="button"
            title="Add a custom color"
            aria-label="Add a custom color"
            onClick={() => customInputRef.current?.click()}
            className="flex h-[19px] w-[19px] items-center justify-center rounded-full border transition-colors hover:bg-black/5"
            style={{
              borderColor: 'var(--border-header)',
              color: 'var(--text-secondary)',
            }}
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            title="Pick custom hex color"
            aria-label="Pick custom hex color"
            onClick={() => customInputRef.current?.click()}
            className="flex h-[19px] w-[19px] items-center justify-center rounded-full transition-colors hover:bg-black/5"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Pipette size={12} />
          </button>
          <input
            ref={customInputRef}
            type="color"
            className="sr-only"
            value={currentColor && /^#[0-9a-f]{6}$/i.test(currentColor) ? currentColor : '#4285f4'}
            onChange={(e) => {
              const hex = e.target.value;
              onAddCustomColor(hex);
              onSelect(hex);
            }}
          />
        </div>
      </div>
    </div>
  );
};
