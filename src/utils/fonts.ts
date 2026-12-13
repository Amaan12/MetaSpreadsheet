import type { SheetNode, VaultManifest } from '../types/sheet';

export type FontCategory = 'sans' | 'serif' | 'mono' | 'display';

export interface FontOption {
  name: string;
  css: string;
  category: FontCategory;
  isGoogleFont?: boolean;
}

export const DEFAULT_FONT_OPTIONS: FontOption[] = [
  { name: 'Default', css: '', category: 'sans', isGoogleFont: false },
  { name: 'Inter', css: "'Inter', sans-serif", category: 'sans', isGoogleFont: true },
  {
    name: 'Trebuchet MS',
    css: "'Trebuchet MS', Helvetica, sans-serif",
    category: 'sans',
    isGoogleFont: false,
  },
  { name: 'Montserrat', css: "'Montserrat', sans-serif", category: 'sans', isGoogleFont: true },
  {
    name: 'Inconsolata for Powerline',
    css: "'Inconsolata for Powerline', 'Inconsolata', monospace",
    category: 'mono',
    isGoogleFont: false,
  },
  { name: 'Georgia', css: 'Georgia, serif', category: 'serif', isGoogleFont: false },
  {
    name: 'JetBrains Mono',
    css: "'JetBrains Mono', monospace",
    category: 'mono',
    isGoogleFont: true,
  },
];

export const GOOGLE_FONTS_CATALOG: Array<{ name: string; category: FontCategory }> = [
  // Sans Serif
  { name: 'Roboto', category: 'sans' },
  { name: 'Open Sans', category: 'sans' },
  { name: 'Lato', category: 'sans' },
  { name: 'Poppins', category: 'sans' },
  { name: 'Nunito', category: 'sans' },
  { name: 'DM Sans', category: 'sans' },
  { name: 'Plus Jakarta Sans', category: 'sans' },
  { name: 'Work Sans', category: 'sans' },
  { name: 'Raleway', category: 'sans' },
  { name: 'Ubuntu', category: 'sans' },
  { name: 'Rubik', category: 'sans' },
  { name: 'Manrope', category: 'sans' },
  { name: 'Outfit', category: 'sans' },
  { name: 'Space Grotesk', category: 'sans' },
  { name: 'Karla', category: 'sans' },
  { name: 'Quicksand', category: 'sans' },
  { name: 'Barlow', category: 'sans' },
  { name: 'Mulish', category: 'sans' },
  { name: 'Jost', category: 'sans' },
  { name: 'Figtree', category: 'sans' },
  { name: 'Lexend', category: 'sans' },
  { name: 'Sora', category: 'sans' },
  { name: 'Oswald', category: 'sans' },
  { name: 'PT Sans', category: 'sans' },
  { name: 'Noto Sans', category: 'sans' },
  { name: 'Source Sans 3', category: 'sans' },
  { name: 'IBM Plex Sans', category: 'sans' },
  { name: 'Instrument Sans', category: 'sans' },
  { name: 'Geist', category: 'sans' },
  { name: 'Public Sans', category: 'sans' },

  // Serif
  { name: 'Merriweather', category: 'serif' },
  { name: 'Lora', category: 'serif' },
  { name: 'Playfair Display', category: 'serif' },
  { name: 'PT Serif', category: 'serif' },
  { name: 'Libre Baskerville', category: 'serif' },
  { name: 'EB Garamond', category: 'serif' },
  { name: 'Crimson Pro', category: 'serif' },
  { name: 'Cormorant Garamond', category: 'serif' },
  { name: 'Bitter', category: 'serif' },
  { name: 'Spectral', category: 'serif' },
  { name: 'Source Serif 4', category: 'serif' },
  { name: 'IBM Plex Serif', category: 'serif' },
  { name: 'Instrument Serif', category: 'serif' },
  { name: 'Fraunces', category: 'serif' },
  { name: 'Newsreader', category: 'serif' },
  { name: 'Noto Serif', category: 'serif' },
  { name: 'DM Serif Display', category: 'serif' },

  // Display / Handwriting
  { name: 'Bebas Neue', category: 'display' },
  { name: 'Anton', category: 'display' },
  { name: 'Righteous', category: 'display' },
  { name: 'Syne', category: 'display' },
  { name: 'Bricolage Grotesque', category: 'display' },
  { name: 'Abril Fatface', category: 'display' },
  { name: 'Lobster', category: 'display' },
  { name: 'Pacifico', category: 'display' },
  { name: 'Caveat', category: 'display' },
  { name: 'Dancing Script', category: 'display' },
  { name: 'Shadows Into Light', category: 'display' },
  { name: 'Indie Flower', category: 'display' },
  { name: 'Permanent Marker', category: 'display' },
  { name: 'Comfortaa', category: 'display' },
  { name: 'Cinzel', category: 'display' },
  { name: 'Press Start 2P', category: 'display' },

  // Monospace
  { name: 'Fira Code', category: 'mono' },
  { name: 'Source Code Pro', category: 'mono' },
  { name: 'IBM Plex Mono', category: 'mono' },
  { name: 'Space Mono', category: 'mono' },
  { name: 'Roboto Mono', category: 'mono' },
  { name: 'Courier Prime', category: 'mono' },
  { name: 'DM Mono', category: 'mono' },
  { name: 'Geist Mono', category: 'mono' },
  { name: 'Victor Mono', category: 'mono' },
  { name: 'Ubuntu Mono', category: 'mono' },
  { name: 'Silkscreen', category: 'mono' },
];

const SYSTEM_FAMILIES = new Set([
  'default',
  'inherit',
  'sans-serif',
  'serif',
  'monospace',
  'arial',
  'helvetica',
  'georgia',
  'trebuchet ms',
  'times new roman',
  'courier new',
  'inconsolata for powerline',
]);

const CATALOG_CATEGORY_MAP = new Map<string, FontCategory>(
  GOOGLE_FONTS_CATALOG.map((f) => [f.name.toLowerCase(), f.category])
);

const loadedGoogleFonts = new Set<string>(['inconsolata', 'montserrat']);

export function buildGoogleFontCssUrl(familyName: string): string {
  const encoded = familyName.trim().replace(/\s+/g, '+');
  return `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap`;
}

export function formatFontFamilyCss(
  familyName: string,
  category?: FontCategory
): string {
  const clean = familyName.trim();
  if (!clean || clean.toLowerCase() === 'default') return '';
  const preset = DEFAULT_FONT_OPTIONS.find(
    (opt) => opt.name.toLowerCase() === clean.toLowerCase()
  );
  if (preset) return preset.css;

  const resolvedCat =
    category || CATALOG_CATEGORY_MAP.get(clean.toLowerCase()) || 'sans';
  const fallback =
    resolvedCat === 'mono'
      ? 'monospace'
      : resolvedCat === 'serif'
        ? 'serif'
        : 'sans-serif';
  return `'${clean.replace(/'/g, '')}', ${fallback}`;
}

export function extractPrimaryFontName(fontFamilyCss?: string): string {
  if (!fontFamilyCss) return 'Default';
  const preset = DEFAULT_FONT_OPTIONS.find((opt) => opt.css === fontFamilyCss);
  if (preset) return preset.name;
  const first = fontFamilyCss.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '') || 'Default';
  return first || 'Default';
}

/**
 * Dynamically injects a Google Fonts <link> stylesheet for `familyName` into `<head>`.
 * Safe to call repeatedly; each font is injected only once.
 */
export function loadGoogleFont(familyName: string): void {
  const primary = extractPrimaryFontName(familyName);
  const norm = primary.toLowerCase();
  if (!primary || SYSTEM_FAMILIES.has(norm) || loadedGoogleFonts.has(norm)) {
    return;
  }
  loadedGoogleFonts.add(norm);

  if (typeof document === 'undefined') return;
  const existing = document.querySelector(
    `link[data-google-font="${CSS.escape(norm)}"]`
  );
  if (existing) return;

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = buildGoogleFontCssUrl(primary);
  link.setAttribute('data-google-font', norm);
  document.head.appendChild(link);
}

/**
 * Loads multiple Google Fonts in one batched stylesheet request or individually.
 */
export function loadGoogleFontsBatch(familyNames: Iterable<string>): void {
  const toLoad: string[] = [];
  for (const raw of familyNames) {
    const primary = extractPrimaryFontName(raw);
    const norm = primary.toLowerCase();
    if (!primary || SYSTEM_FAMILIES.has(norm) || loadedGoogleFonts.has(norm)) {
      continue;
    }
    loadedGoogleFonts.add(norm);
    toLoad.push(primary);
  }
  if (toLoad.length === 0 || typeof document === 'undefined') return;

  // Individual cached <link>s avoid failing an entire batch if one custom font name has a typo
  for (const name of toLoad) {
    const norm = name.toLowerCase();
    if (document.querySelector(`link[data-google-font="${CSS.escape(norm)}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = buildGoogleFontCssUrl(name);
    link.setAttribute('data-google-font', norm);
    document.head.appendChild(link);
  }
}

/**
 * Scans vault manifest + all sheet cells and loads every referenced Google Font on open/sync.
 */
export function loadFontsForSnapshot(
  manifest: VaultManifest,
  nodes: Record<string, SheetNode>
): void {
  const names = new Set<string>();
  for (const name of manifest.customFonts || []) {
    names.add(name);
  }
  for (const node of Object.values(nodes)) {
    for (const tab of node.tabs) {
      for (const cell of Object.values(tab.cells)) {
        if (cell.style?.fontFamily) {
          names.add(cell.style.fontFamily);
        }
      }
    }
  }
  loadGoogleFontsBatch(names);
}
