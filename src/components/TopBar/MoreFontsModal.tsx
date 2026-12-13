import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Search, Sparkles, X } from 'lucide-react';
import {
  DEFAULT_FONT_OPTIONS,
  GOOGLE_FONTS_CATALOG,
  type FontCategory,
  formatFontFamilyCss,
  loadGoogleFont,
} from '../../utils/fonts';

interface MoreFontsModalProps {
  open: boolean;
  customFonts: string[];
  activeFontName: string;
  onClose: () => void;
  onAddFont: (fontName: string) => void;
  onRemoveFont: (fontName: string) => void;
  onApplyFont: (fontCss: string, fontName: string) => void;
}

const FontCatalogRow: React.FC<{
  name: string;
  category: FontCategory;
  inMyFonts: boolean;
  isSelected: boolean;
  onToggle: () => void;
  onDoubleClick: () => void;
}> = ({ name, category, inMyFonts, isSelected, onToggle, onDoubleClick }) => {
  const rowRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = rowRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      loadGoogleFont(name);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadGoogleFont(name);
          obs.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [name]);

  return (
    <button
      ref={rowRef}
      type="button"
      onClick={onToggle}
      onDoubleClick={onDoubleClick}
      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-black/5"
      style={{
        backgroundColor: isSelected ? 'var(--bg-toolbar-active)' : 'transparent',
        color: isSelected ? 'var(--text-accent)' : 'var(--text-primary)',
      }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-4 w-4 shrink-0 items-center justify-center">
          {inMyFonts && <Check size={14} style={{ color: 'var(--text-accent)' }} />}
        </span>
        <span
          className="truncate text-[14px]"
          style={{ fontFamily: formatFontFamilyCss(name, category) }}
        >
          {name}
        </span>
      </div>
      <span
        className="shrink-0 rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
        style={{
          backgroundColor: 'var(--bg-toolbar)',
          color: 'var(--text-muted)',
        }}
      >
        {category}
      </span>
    </button>
  );
};

export const MoreFontsModal: React.FC<MoreFontsModalProps> = ({
  open,
  customFonts,
  activeFontName,
  onClose,
  onAddFont,
  onRemoveFont,
  onApplyFont,
}) => {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FontCategory>('all');
  const [selectedName, setSelectedName] = useState<string>(activeFontName || 'Default');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCategoryFilter('all');
      setSelectedName(activeFontName || 'Default');
      setTimeout(() => searchInputRef.current?.focus(), 15);
    }
  }, [open, activeFontName]);

  const myFontNamesSet = useMemo(() => {
    const s = new Set<string>(DEFAULT_FONT_OPTIONS.map((f) => f.name.toLowerCase()));
    for (const f of customFonts) s.add(f.toLowerCase());
    return s;
  }, [customFonts]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GOOGLE_FONTS_CATALOG.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [query, categoryFilter]);

  const trimmedQuery = query.trim();
  const hasExactCatalogOrDefault = useMemo(() => {
    if (!trimmedQuery) return true;
    const q = trimmedQuery.toLowerCase();
    return (
      DEFAULT_FONT_OPTIONS.some((f) => f.name.toLowerCase() === q) ||
      GOOGLE_FONTS_CATALOG.some((f) => f.name.toLowerCase() === q) ||
      customFonts.some((f) => f.toLowerCase() === q)
    );
  }, [trimmedQuery, customFonts]);

  useEffect(() => {
    if (open && trimmedQuery && !hasExactCatalogOrDefault) {
      loadGoogleFont(trimmedQuery);
    }
  }, [open, trimmedQuery, hasExactCatalogOrDefault]);

  if (!open) return null;

  const handleToggleFont = (name: string, cat?: FontCategory) => {
    loadGoogleFont(name);
    setSelectedName(name);
    const isDefault = DEFAULT_FONT_OPTIONS.some((d) => d.name.toLowerCase() === name.toLowerCase());
    if (!isDefault) {
      if (myFontNamesSet.has(name.toLowerCase())) {
        onRemoveFont(name);
      } else {
        onAddFont(name);
      }
    }
    void cat;
  };

  const handleConfirm = () => {
    if (selectedName && selectedName !== 'Default') {
      const isDefault = DEFAULT_FONT_OPTIONS.some(
        (d) => d.name.toLowerCase() === selectedName.toLowerCase()
      );
      if (!isDefault && !myFontNamesSet.has(selectedName.toLowerCase())) {
        onAddFont(selectedName);
      }
      onApplyFont(formatFontFamilyCss(selectedName), selectedName);
    }
    onClose();
  };

  return (
    <div
      onMouseDown={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="animate-modal-pop flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border"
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
          <div className="flex items-center gap-2">
            <Sparkles size={16} style={{ color: 'var(--text-accent)' }} />
            <h2 className="text-base font-semibold">Google Fonts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 hover:bg-black/10"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Search & Category Filters */}
        <div
          className="flex flex-wrap items-center gap-2 border-b px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div
            className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-2.5 py-1.5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search size={14} style={{ color: 'var(--text-muted)' }} />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  onClose();
                } else if (e.key === 'Enter' && trimmedQuery) {
                  e.preventDefault();
                  const pick = filteredCatalog[0]?.name || trimmedQuery;
                  onAddFont(pick);
                  onApplyFont(formatFontFamilyCss(pick), pick);
                  onClose();
                }
              }}
              placeholder="Search or type any Google Font name (e.g. Caveat, Syne)…"
              aria-label="Search Google Fonts"
              className="w-full bg-transparent text-xs outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'sans', label: 'Sans' },
                { id: 'serif', label: 'Serif' },
                { id: 'display', label: 'Display' },
                { id: 'mono', label: 'Mono' },
              ] as const
            ).map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--bg-toolbar-active)' : 'var(--bg-toolbar)',
                    color: active ? 'var(--text-accent)' : 'var(--text-secondary)',
                  }}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Two-pane Google Sheets Font Selector */}
        <div className="grid h-80 grid-cols-1 sm:grid-cols-12">
          {/* Left: Catalog + Direct Any-Font Loader */}
          <div
            className="overflow-y-auto border-b p-2 sm:col-span-8 sm:border-b-0 sm:border-r"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {trimmedQuery && !hasExactCatalogOrDefault && (
              <button
                type="button"
                onClick={() => {
                  onAddFont(trimmedQuery);
                  setSelectedName(trimmedQuery);
                }}
                onDoubleClick={() => {
                  onAddFont(trimmedQuery);
                  onApplyFont(formatFontFamilyCss(trimmedQuery), trimmedQuery);
                  onClose();
                }}
                className="mb-2 flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-black/5"
                style={{
                  borderColor: 'var(--border-selection)',
                  backgroundColor: 'var(--bg-badge)',
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-accent)' }}>
                    <Plus size={13} />
                    <span>Load &amp; add &ldquo;{trimmedQuery}&rdquo; from Google Fonts</span>
                  </div>
                  <div
                    className="mt-0.5 truncate text-[13px]"
                    style={{ fontFamily: formatFontFamilyCss(trimmedQuery), color: 'var(--text-primary)' }}
                  >
                    Live preview: {trimmedQuery} — The quick brown fox 123
                  </div>
                </div>
              </button>
            )}

            {filteredCatalog.length === 0 && !trimmedQuery ? (
              <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No fonts match this filter.
              </div>
            ) : (
              filteredCatalog.map((item) => (
                <FontCatalogRow
                  key={item.name}
                  name={item.name}
                  category={item.category}
                  inMyFonts={myFontNamesSet.has(item.name.toLowerCase())}
                  isSelected={selectedName.toLowerCase() === item.name.toLowerCase()}
                  onToggle={() => handleToggleFont(item.name, item.category)}
                  onDoubleClick={() => {
                    onAddFont(item.name);
                    onApplyFont(formatFontFamilyCss(item.name, item.category), item.name);
                    onClose();
                  }}
                />
              ))
            )}
          </div>

          {/* Right: My Fonts list */}
          <div className="flex flex-col overflow-y-auto p-3 sm:col-span-4">
            <div
              className="mb-2 text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              My fonts ({DEFAULT_FONT_OPTIONS.length - 1 + customFonts.length})
            </div>
            <div className="space-y-1 text-xs">
              {DEFAULT_FONT_OPTIONS.filter((f) => f.name !== 'Default').map((f) => (
                <button
                  key={f.name}
                  type="button"
                  onClick={() => setSelectedName(f.name)}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1 text-left transition-colors hover:bg-black/5"
                  style={{
                    fontFamily: f.css,
                    backgroundColor:
                      selectedName.toLowerCase() === f.name.toLowerCase()
                        ? 'var(--bg-toolbar-active)'
                        : 'transparent',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
              {customFonts.map((fontName) => (
                <div
                  key={fontName}
                  className="flex items-center justify-between gap-1 rounded-md px-2 py-1 transition-colors hover:bg-black/5"
                  style={{
                    backgroundColor:
                      selectedName.toLowerCase() === fontName.toLowerCase()
                        ? 'var(--bg-toolbar-active)'
                        : 'transparent',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      loadGoogleFont(fontName);
                      setSelectedName(fontName);
                    }}
                    className="flex-1 truncate text-left text-xs"
                    style={{
                      fontFamily: formatFontFamilyCss(fontName),
                      color: 'var(--text-primary)',
                    }}
                  >
                    {fontName}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveFont(fontName)}
                    title={`Remove ${fontName}`}
                    aria-label={`Remove ${fontName}`}
                    className="rounded p-0.5 opacity-60 hover:bg-black/10 hover:opacity-100"
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between border-t px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
            Preview:{' '}
            <span
              className="font-medium"
              style={{
                fontFamily: formatFontFamilyCss(selectedName),
                color: 'var(--text-primary)',
              }}
            >
              {selectedName} — The quick brown fox 123
            </span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-black/5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="rounded-lg px-4 py-1.5 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--border-selection)' }}
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
