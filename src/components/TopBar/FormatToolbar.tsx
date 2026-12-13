import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  CheckSquare,
  ChevronDown,
  Grid,
  Italic,
  List,
  ListOrdered,
  Merge,
  Minus,
  PaintBucket,
  PaintRoller,
  Percent,
  Plus,
  Redo2,
  Search,
  Sigma,
  Sparkles,
  Strikethrough,
  Type,
  Undo2,
} from 'lucide-react';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { makeCellKey } from '../../utils/coords';
import { hasRichMarkdownSyntax } from '../../utils/markdown';
import type {
  BorderLineStyle,
  BorderPreset,
  HorizontalAlign,
  VerticalWrapMode,
  WrapMode,
} from '../../types/sheet';
import { isDarkTheme, resolveAdaptiveColor } from '../../utils/colors';
import {
  DEFAULT_FONT_OPTIONS,
  extractPrimaryFontName,
  formatFontFamilyCss,
  loadGoogleFontsBatch,
} from '../../utils/fonts';
import { ColorPalettePopover } from './ColorPalettePopover';
import { BorderPopover } from './BorderPopover';
import { MoreFontsModal } from './MoreFontsModal';

const WrapModeIcon: React.FC<{ mode: WrapMode }> = ({ mode }) => {
  if (mode === 'wrap') {
    return (
      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <line x1="3" y1="3.5" x2="3" y2="14.5" />
        <line x1="15" y1="3.5" x2="15" y2="14.5" />
        <path d="M5.5 6.5H10.5C11.8 6.5 12.7 7.4 12.7 8.6C12.7 9.8 11.8 10.7 10.5 10.7H7" />
        <polyline points="8.5 8.9 6.7 10.7 8.5 12.5" />
      </svg>
    );
  }
  if (mode === 'clip') {
    return (
      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <line x1="3.5" y1="3.5" x2="3.5" y2="14.5" />
        <line x1="14.5" y1="3.5" x2="14.5" y2="14.5" />
        <line x1="6" y1="9" x2="14.5" y2="9" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <line x1="3" y1="3.5" x2="3" y2="14.5" />
      <line x1="9" y1="3.5" x2="9" y2="6.3" />
      <line x1="9" y1="11.7" x2="9" y2="14.5" />
      <line x1="5.5" y1="9" x2="15" y2="9" />
      <polyline points="12.5 6.5 15 9 12.5 11.5" />
    </svg>
  );
};

export const FormatToolbar: React.FC = () => {
  const {
    manifest,
    nodes,
    activeNodeId,
    selection,
    past,
    future,
    paintFormatStyle,
    undo,
    redo,
    activatePaintFormat,
    setZoomPercent,
    applyStyleToSelection,
    applyBordersToSelection,
    addCustomColor,
    addCustomFont,
    removeCustomFont,
    mergeSelectedCells,
    openDropdownEditor,
    setCommandPaletteOpen,
    setCellRaw,
  } = useWorkbookStore();

  const [activePopover, setActivePopover] = useState<
    'font' | 'textColor' | 'bgColor' | 'borders' | 'align' | 'wrap' | null
  >(null);
  const [moreFontsOpen, setMoreFontsOpen] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setActivePopover(null);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const activeNode = nodes[activeNodeId];
  const activeTab = activeNode?.tabs.find((t) => t.id === activeNode.activeTabId) || activeNode?.tabs[0];
  const activeCell = activeTab?.cells[makeCellKey(selection.anchor.row, selection.anchor.col)];
  const style = activeCell?.style || {};

  const zoom = manifest.zoomPercent || 100;
  const darkTheme = isDarkTheme(manifest.theme);
  const customColors = manifest.customColors || [];
  const customFonts = manifest.customFonts || [];
  const activeFontName = extractPrimaryFontName(style.fontFamily);
  const effectiveTextColor = resolveAdaptiveColor(style.color, style.colorOriginDark, darkTheme);
  const effectiveBgColor = resolveAdaptiveColor(style.bg, style.bgOriginDark, darkTheme);
  const effectiveBorderColor = resolveAdaptiveColor(
    style.borders?.color,
    style.borders?.colorOriginDark,
    darkTheme
  );
  const currentAlign: HorizontalAlign = style.align || 'left';
  const fontSize = style.fontSize || 11;
  const currentWrap: WrapMode =
    style.wrap ||
    (activeCell?.raw && hasRichMarkdownSyntax(activeCell.raw) ? 'wrap' : 'overflow');
  const currentVerticalWrap: VerticalWrapMode = style.verticalWrap || 'expand';

  const toggleBoolStyle = (key: 'bold' | 'italic' | 'strikethrough') => {
    applyStyleToSelection({ [key]: !style[key] });
  };

  const insertPrefixIntoActiveCell = (prefix: string) => {
    const { row, col } = selection.anchor;
    const raw = activeCell?.raw ?? '';
    const next = raw ? `${raw}\n${prefix}` : prefix;
    setCellRaw(row, col, next);
  };

  const IconBtn: React.FC<{
    active?: boolean;
    disabled?: boolean;
    title: string;
    onClick: () => void;
    children: React.ReactNode;
  }> = ({ active, disabled, title, onClick, children }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      className="flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-xs transition-colors disabled:opacity-35"
      style={{
        backgroundColor: active ? 'var(--bg-toolbar-active)' : 'transparent',
        color: active ? 'var(--text-accent)' : 'var(--text-secondary)',
      }}
      onMouseEnter={(e) => {
        if (!active && !disabled) e.currentTarget.style.backgroundColor = 'var(--bg-toolbar-hover)';
      }}
      onMouseLeave={(e) => {
        if (!active) e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      {children}
    </button>
  );

  const Divider = () => (
    <div className="mx-1 h-4 w-[1px] shrink-0" style={{ backgroundColor: 'var(--border-subtle)' }} />
  );

  return (
    <div ref={toolbarRef} className="px-3 pb-1.5" style={{ backgroundColor: 'var(--bg-chrome)' }}>
      <div
        className="relative flex flex-wrap items-center gap-0.5 rounded-full px-2.5 py-1"
        style={{ backgroundColor: 'var(--bg-toolbar)' }}
      >
        {/* Search Menus pill */}
        <button
          onClick={() => setCommandPaletteOpen(true)}
          className="mr-1 flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
          }}
          title="Search across sheets & notes (Ctrl+K)"
        >
          <Search size={13} />
          <span>Search</span>
        </button>

        <IconBtn title="Undo (Ctrl+Z)" disabled={past.length === 0} onClick={undo}>
          <Undo2 size={15} />
        </IconBtn>
        <IconBtn title="Redo (Ctrl+Y)" disabled={future.length === 0} onClick={redo}>
          <Redo2 size={15} />
        </IconBtn>
        <IconBtn
          title="Paint format"
          active={Boolean(paintFormatStyle)}
          onClick={activatePaintFormat}
        >
          <PaintRoller size={15} />
        </IconBtn>

        <select
          aria-label="Zoom level"
          value={zoom}
          onChange={(e) => setZoomPercent(Number(e.target.value))}
          className="h-7 rounded bg-transparent px-1 text-xs font-medium outline-none"
          style={{ color: 'var(--text-secondary)' }}
        >
          <option value={75}>75%</option>
          <option value={90}>90%</option>
          <option value={100}>100%</option>
          <option value={115}>115%</option>
          <option value={125}>125%</option>
          <option value={150}>150%</option>
        </select>

        <Divider />

        {/* Number Formats */}
        <IconBtn
          title="Format as currency ($)"
          active={style.numberFormat === 'currency'}
          onClick={() =>
            applyStyleToSelection({
              numberFormat: style.numberFormat === 'currency' ? 'auto' : 'currency',
            })
          }
        >
          <span className="font-medium">$</span>
        </IconBtn>
        <IconBtn
          title="Format as percent (%)"
          active={style.numberFormat === 'percent'}
          onClick={() =>
            applyStyleToSelection({
              numberFormat: style.numberFormat === 'percent' ? 'auto' : 'percent',
            })
          }
        >
          <Percent size={13} />
        </IconBtn>
        <IconBtn
          title="Decrease decimal places"
          onClick={() =>
            applyStyleToSelection({ decimals: Math.max(0, (style.decimals ?? 2) - 1) })
          }
        >
          <span className="text-[11px] font-medium">.0</span>
        </IconBtn>
        <IconBtn
          title="Increase decimal places"
          onClick={() =>
            applyStyleToSelection({ decimals: Math.min(6, (style.decimals ?? 1) + 1) })
          }
        >
          <span className="text-[11px] font-medium">.00</span>
        </IconBtn>

        <Divider />

        {/* Font Family (with Google Fonts picker) & Size */}
        <div className="relative">
          <button
            type="button"
            aria-label="Font family"
            title={`Font family (${activeFontName})`}
            onClick={() => {
              const nextOpen = activePopover === 'font' ? null : 'font';
              if (nextOpen === 'font') {
                loadGoogleFontsBatch([
                  ...DEFAULT_FONT_OPTIONS.map((f) => f.name),
                  ...customFonts,
                ]);
              }
              setActivePopover(nextOpen);
            }}
            className="flex h-7 max-w-[138px] items-center gap-1 rounded px-1.5 text-xs transition-colors hover:bg-black/5"
            style={{
              backgroundColor: activePopover === 'font' ? 'var(--bg-toolbar-active)' : 'transparent',
              color: activePopover === 'font' ? 'var(--text-accent)' : 'var(--text-secondary)',
              fontFamily: style.fontFamily || 'inherit',
            }}
          >
            <span className="truncate">{activeFontName}</span>
            <ChevronDown size={11} className="shrink-0" />
          </button>

          {activePopover === 'font' && (
            <div
              className="animate-menu-pop absolute left-0 top-full z-50 mt-1.5 flex w-max min-w-[200px] max-w-[260px] flex-col rounded-xl border py-1 text-xs"
              style={{
                backgroundColor: 'var(--bg-menu)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-menu)',
                color: 'var(--text-primary)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setActivePopover(null);
                  setMoreFontsOpen(true);
                }}
                className="mx-1 mb-1 flex items-center gap-2 rounded-lg border-b px-2.5 py-2 text-left font-medium transition-colors hover:bg-black/5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-accent)',
                }}
              >
                <Sparkles size={13} />
                <span>More fonts (Google Fonts)…</span>
              </button>

              <div className="max-h-64 overflow-y-auto px-1">
                {DEFAULT_FONT_OPTIONS.map((opt) => {
                  const selected =
                    (opt.name === 'Default' && !style.fontFamily) ||
                    activeFontName.toLowerCase() === opt.name.toLowerCase();
                  return (
                    <button
                      key={opt.name}
                      type="button"
                      onClick={() => {
                        applyStyleToSelection({ fontFamily: opt.css || undefined });
                        setActivePopover(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-black/5"
                      style={{
                        backgroundColor: selected ? 'var(--bg-toolbar-active)' : 'transparent',
                        color: selected ? 'var(--text-accent)' : 'var(--text-primary)',
                      }}
                    >
                      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                        {selected && <Check size={12} />}
                      </span>
                      <span className="truncate text-[13px]" style={{ fontFamily: opt.css || 'inherit' }}>
                        {opt.name}
                      </span>
                    </button>
                  );
                })}

                {customFonts.length > 0 && (
                  <div
                    className="my-1 border-t pt-1"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div
                      className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Google Fonts
                    </div>
                    {customFonts.map((fontName) => {
                      const css = formatFontFamilyCss(fontName);
                      const selected = activeFontName.toLowerCase() === fontName.toLowerCase();
                      return (
                        <button
                          key={fontName}
                          type="button"
                          onClick={() => {
                            applyStyleToSelection({ fontFamily: css });
                            setActivePopover(null);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-black/5"
                          style={{
                            backgroundColor: selected ? 'var(--bg-toolbar-active)' : 'transparent',
                            color: selected ? 'var(--text-accent)' : 'var(--text-primary)',
                          }}
                        >
                          <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                            {selected && <Check size={12} />}
                          </span>
                          <span className="truncate text-[13px]" style={{ fontFamily: css }}>
                            {fontName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center">
          <IconBtn
            title="Decrease font size"
            onClick={() => applyStyleToSelection({ fontSize: Math.max(8, fontSize - 1) })}
          >
            <Minus size={12} />
          </IconBtn>
          <span
            className="mx-0.5 flex h-6 w-7 items-center justify-center rounded border text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {fontSize}
          </span>
          <IconBtn
            title="Increase font size"
            onClick={() => applyStyleToSelection({ fontSize: Math.min(28, fontSize + 1) })}
          >
            <Plus size={12} />
          </IconBtn>
        </div>

        <Divider />

        {/* Text formatting */}
        <IconBtn title="Bold (Ctrl+B)" active={style.bold} onClick={() => toggleBoolStyle('bold')}>
          <Bold size={14} />
        </IconBtn>
        <IconBtn title="Italic (Ctrl+I)" active={style.italic} onClick={() => toggleBoolStyle('italic')}>
          <Italic size={14} />
        </IconBtn>
        <IconBtn
          title="Strikethrough"
          active={style.strikethrough}
          onClick={() => toggleBoolStyle('strikethrough')}
        >
          <Strikethrough size={14} />
        </IconBtn>

        {/* Text Color */}
        <div className="relative">
          <IconBtn
            title="Text color"
            active={activePopover === 'textColor'}
            onClick={() => setActivePopover(activePopover === 'textColor' ? null : 'textColor')}
          >
            <div className="flex flex-col items-center">
              <Type size={13} />
              <div
                className="mt-0.5 h-[3px] w-3.5 rounded-full"
                style={{ backgroundColor: effectiveTextColor || 'var(--text-primary)' }}
              />
            </div>
          </IconBtn>
          {activePopover === 'textColor' && (
            <div className="absolute left-0 top-full z-50 mt-1.5 w-max">
              <ColorPalettePopover
                currentColor={effectiveTextColor}
                customColors={customColors}
                onSelect={(hex) => {
                  applyStyleToSelection({
                    color: hex,
                    colorOriginDark: hex !== undefined ? darkTheme : undefined,
                  });
                  setActivePopover(null);
                }}
                onAddCustomColor={addCustomColor}
              />
            </div>
          )}
        </div>

        {/* Fill Color */}
        <div className="relative">
          <IconBtn
            title="Fill color"
            active={activePopover === 'bgColor'}
            onClick={() => setActivePopover(activePopover === 'bgColor' ? null : 'bgColor')}
          >
            <div className="flex flex-col items-center">
              <PaintBucket size={13} />
              <div
                className="mt-0.5 h-[3px] w-3.5 rounded-full"
                style={{ backgroundColor: effectiveBgColor || 'transparent' }}
              />
            </div>
          </IconBtn>
          {activePopover === 'bgColor' && (
            <div className="absolute left-0 top-full z-50 mt-1.5 w-max">
              <ColorPalettePopover
                currentColor={effectiveBgColor}
                customColors={customColors}
                onSelect={(hex) => {
                  applyStyleToSelection({
                    bg: hex,
                    bgOriginDark: hex !== undefined ? darkTheme : undefined,
                  });
                  setActivePopover(null);
                }}
                onAddCustomColor={addCustomColor}
              />
            </div>
          )}
        </div>

        {/* Borders */}
        <div className="relative">
          <IconBtn
            title="Borders"
            active={activePopover === 'borders'}
            onClick={() => setActivePopover(activePopover === 'borders' ? null : 'borders')}
          >
            <Grid size={14} />
          </IconBtn>
          {activePopover === 'borders' && (
            <div className="absolute left-0 top-full z-50 mt-1.5 w-max">
              <BorderPopover
                currentColor={effectiveBorderColor}
                currentLineStyle={style.borders?.lineStyle}
                customColors={customColors}
                onApplyPreset={(preset: BorderPreset, bColor?: string, bLineStyle?: BorderLineStyle) => {
                  applyBordersToSelection(
                    preset,
                    bColor,
                    bLineStyle,
                    bColor !== undefined ? darkTheme : undefined
                  );
                  setActivePopover(null);
                }}
                onAddCustomColor={addCustomColor}
              />
            </div>
          )}
        </div>

        <IconBtn title="Merge / Unmerge cells" onClick={mergeSelectedCells}>
          <Merge size={14} />
        </IconBtn>

        <Divider />

        {/* Condensed Horizontal Alignment Dropdown */}
        <div className="relative">
          <IconBtn
            title="Horizontal align"
            active={activePopover === 'align'}
            onClick={() => setActivePopover(activePopover === 'align' ? null : 'align')}
          >
            <div className="flex items-center gap-0.5">
              {currentAlign === 'center' ? (
                <AlignCenter size={14} />
              ) : currentAlign === 'right' ? (
                <AlignRight size={14} />
              ) : (
                <AlignLeft size={14} />
              )}
              <ChevronDown size={11} />
            </div>
          </IconBtn>

          {activePopover === 'align' && (
            <div
              className="animate-menu-pop absolute left-0 top-full z-50 mt-1.5 flex items-center gap-1 rounded-xl border p-1.5"
              style={{
                backgroundColor: 'var(--bg-menu)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-menu)',
              }}
            >
              {(
                [
                  { mode: 'left', label: 'Left', Icon: AlignLeft },
                  { mode: 'center', label: 'Center', Icon: AlignCenter },
                  { mode: 'right', label: 'Right', Icon: AlignRight },
                ] as const
              ).map(({ mode, label, Icon }) => {
                const isSelected = currentAlign === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    title={`Align ${label.toLowerCase()}`}
                    aria-label={`Align ${label.toLowerCase()}`}
                    onClick={() => {
                      applyStyleToSelection({ align: mode });
                      setActivePopover(null);
                    }}
                    className="flex h-8 w-9 items-center justify-center rounded-md border-2 transition-colors"
                    style={{
                      backgroundColor: isSelected ? 'var(--bg-toolbar-active)' : 'transparent',
                      borderColor: isSelected ? 'var(--border-selection)' : 'transparent',
                      color: isSelected ? 'var(--text-accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <Icon size={14} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Google Sheets 3-Option Text Wrapping Popover (Overflow / Wrap / Clip) */}
        <div className="relative">
          <IconBtn
            title="Text wrapping (Overflow, Wrap, Clip)"
            active={activePopover === 'wrap'}
            onClick={() => setActivePopover(activePopover === 'wrap' ? null : 'wrap')}
          >
            <div className="flex items-center gap-0.5">
              <WrapModeIcon mode={currentWrap} />
              <ChevronDown size={11} />
            </div>
          </IconBtn>

          {activePopover === 'wrap' && (
            <div
              className="animate-menu-pop absolute left-0 top-full z-50 mt-1.5 flex w-52 flex-col gap-2 rounded-xl border p-2"
              style={{
                backgroundColor: 'var(--bg-menu)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-menu)',
              }}
            >
              <div>
                <div
                  className="mb-1 px-0.5 text-[10px] font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Horizontal Wrapping
                </div>
                <div className="flex items-center gap-1">
                  {(['overflow', 'wrap', 'clip'] as WrapMode[]).map((mode) => {
                    const isSelected = currentWrap === mode;
                    const label =
                      mode === 'overflow' ? 'Overflow' : mode === 'wrap' ? 'Wrap' : 'Clip';
                    return (
                      <button
                        key={mode}
                        type="button"
                        title={label}
                        aria-label={`Text wrap: ${label}`}
                        onClick={() => {
                          applyStyleToSelection({ wrap: mode });
                          setActivePopover(null);
                        }}
                        className="flex h-8 flex-1 items-center justify-center gap-1 rounded-md border-2 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: isSelected ? 'var(--bg-toolbar-active)' : 'transparent',
                          borderColor: isSelected ? 'var(--border-selection)' : 'transparent',
                          color: isSelected ? 'var(--text-accent)' : 'var(--text-secondary)',
                        }}
                      >
                        <WrapModeIcon mode={mode} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t pt-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div
                  className="mb-1 px-0.5 text-[10px] font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Vertical Row Height
                </div>
                <div className="flex flex-col gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      applyStyleToSelection({
                        verticalWrap: 'expand',
                        wrap: style.wrap === 'overflow' || style.wrap === 'clip' ? 'wrap' : style.wrap,
                      });
                      setActivePopover(null);
                    }}
                    className="flex items-center justify-between rounded-md px-2 py-1 text-left transition-colors"
                    style={{
                      backgroundColor:
                        currentVerticalWrap === 'expand' &&
                        currentWrap !== 'clip' &&
                        currentWrap !== 'overflow'
                          ? 'var(--bg-toolbar-active)'
                          : 'transparent',
                      color:
                        currentVerticalWrap === 'expand' &&
                        currentWrap !== 'clip' &&
                        currentWrap !== 'overflow'
                          ? 'var(--text-accent)'
                          : 'var(--text-primary)',
                    }}
                  >
                    <span>Auto-expand vertically</span>
                    <span className="text-[10px] opacity-65">Fit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      applyStyleToSelection({ verticalWrap: 'clip' });
                      setActivePopover(null);
                    }}
                    className="flex items-center justify-between rounded-md px-2 py-1 text-left transition-colors"
                    style={{
                      backgroundColor:
                        currentVerticalWrap === 'clip' ||
                        currentWrap === 'clip' ||
                        currentWrap === 'overflow'
                          ? 'var(--bg-toolbar-active)'
                          : 'transparent',
                      color:
                        currentVerticalWrap === 'clip' ||
                        currentWrap === 'clip' ||
                        currentWrap === 'overflow'
                          ? 'var(--text-accent)'
                          : 'var(--text-primary)',
                    }}
                  >
                    <span>Keep default height</span>
                    <span className="text-[10px] opacity-65">24px</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <Divider />

        {/* Note & Meta Helpers */}
        <IconBtn title="Toggle bullet (- ) • Ctrl+." onClick={() => insertPrefixIntoActiveCell('- ')}>
          <List size={14} />
        </IconBtn>
        <IconBtn
          title="Toggle numbered list (1. ) • Ctrl+/"
          onClick={() => insertPrefixIntoActiveCell('1. ')}
        >
          <ListOrdered size={14} />
        </IconBtn>
        <IconBtn
          title="Add checklist item (- [ ] ) • Ctrl+Shift+X"
          onClick={() => insertPrefixIntoActiveCell('- [ ] ')}
        >
          <CheckSquare size={14} />
        </IconBtn>
        <IconBtn
          title="Insert / edit dropdown chips"
          onClick={() => openDropdownEditor()}
        >
          <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
            <rect x="2" y="5" width="14" height="8" rx="4" stroke="currentColor" strokeWidth="1.5" />
            <polygon points="10.5,8 14,8 12.25,10.5" fill="currentColor" />
            <line x1="5" y1="9" x2="9" y2="9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </IconBtn>
        <IconBtn
          title="Insert =SUBCOUNT() rollup"
          onClick={() => setCellRaw(selection.anchor.row, selection.anchor.col, '=SUBCOUNT()')}
        >
          <Sigma size={14} />
        </IconBtn>
      </div>

      <MoreFontsModal
        open={moreFontsOpen}
        customFonts={customFonts}
        activeFontName={activeFontName}
        onClose={() => setMoreFontsOpen(false)}
        onAddFont={addCustomFont}
        onRemoveFont={removeCustomFont}
        onApplyFont={(fontCss) => {
          applyStyleToSelection({ fontFamily: fontCss || undefined });
        }}
      />
    </div>
  );
};
