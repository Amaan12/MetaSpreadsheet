import type { ThemeMode } from '../types/sheet';

/**
 * Exact 8x10 Google Sheets color matrix:
 * Row 0: 10 grayscale steps (black -> white)
 * Row 1: 10 vivid pure hues
 * Rows 2..7: 6 shade steps per hue column running vertically LIGHT -> DARK
 */
export const GOOGLE_SHEETS_PALETTE_ROWS: string[][] = [
  ['#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#cccccc', '#d9d9d9', '#efefef', '#f3f3f3', '#ffffff'],
  ['#980000', '#ff0000', '#ff9900', '#ffff00', '#00ff00', '#00ffff', '#4a86e8', '#0000ff', '#9900ff', '#ff00ff'],
  ['#e6b8af', '#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3', '#c9daf8', '#cfe2f3', '#d9d2e9', '#ead1dc'],
  ['#dd7e6b', '#ea9999', '#f9cb9c', '#ffe599', '#b6d7a8', '#a2c4c9', '#a4c2f4', '#9fc5e8', '#b4a7d6', '#d5a6bd'],
  ['#cc4125', '#e06666', '#f6b26b', '#ffd966', '#93c47d', '#76a5af', '#6d9eeb', '#6fa8dc', '#8e7cc3', '#c27ba0'],
  ['#a61c00', '#cc0000', '#e69138', '#f1c232', '#6aa84f', '#45818e', '#3c78d8', '#3d85c6', '#674ea7', '#a64d79'],
  ['#85200c', '#990000', '#b45f06', '#bf9000', '#38761d', '#134f5c', '#1155cc', '#0b5394', '#351c75', '#741b47'],
  ['#5b0f00', '#660000', '#783f04', '#7f6000', '#274e13', '#0c343d', '#1c4587', '#073763', '#20124d', '#4c1130'],
];

export const STANDARD_COLORS: string[] = [
  '#000000',
  '#ffffff',
  '#4285f4',
  '#ea4335',
  '#fbbc04',
  '#34a853',
  '#ff6d01',
  '#46bdc6',
];

const SHADE_INVERT_MAP = new Map<string, string>();

// Build symmetric inverse lookup for Row 0 (grayscale) & Rows 2..7 (vertical light<->dark shades)
(() => {
  const gray = GOOGLE_SHEETS_PALETTE_ROWS[0];
  for (let c = 0; c < gray.length; c++) {
    SHADE_INVERT_MAP.set(gray[c].toLowerCase(), gray[gray.length - 1 - c]);
  }
  for (let r = 2; r <= 7; r++) {
    const mirrorRow = 9 - r; // 2<->7, 3<->6, 4<->5
    for (let c = 0; c < 10; c++) {
      SHADE_INVERT_MAP.set(
        GOOGLE_SHEETS_PALETTE_ROWS[r][c].toLowerCase(),
        GOOGLE_SHEETS_PALETTE_ROWS[mirrorRow][c]
      );
    }
  }
})();

export function isDarkTheme(theme?: ThemeMode): boolean {
  return theme === 'dark' || theme === 'slate';
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function invertHslLightness(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  const nextL = 1 - l;
  if (s === 0) {
    return rgbToHex(nextL * 255, nextL * 255, nextL * 255);
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = nextL < 0.5 ? nextL * (1 + s) : nextL + s - nextL * s;
  const p = 2 * nextL - q;
  return rgbToHex(
    hue2rgb(p, q, h + 1 / 3) * 255,
    hue2rgb(p, q, h) * 255,
    hue2rgb(p, q, h - 1 / 3) * 255
  );
}

/**
 * Mirrors a color's brightness for Light <-> Dark theme parity.
 * Preset palette shades mirror symmetrically along their hue column (light purple <-> dark purple)
 * and grayscale mirrors along Row 0 (#000000 <-> #ffffff); custom hexes reflect HSL lightness.
 */
export function invertBrightnessForTheme(hex: string): string {
  const norm = hex.trim().toLowerCase();
  const mapped = SHADE_INVERT_MAP.get(norm);
  if (mapped) return mapped;
  return invertHslLightness(norm);
}

/**
 * Resolves a stored color for display in the active theme.
 * If the cell color was picked in light mode and the active theme is dark (or vice versa),
 * its brightness is inverted automatically while keeping hue & original stored value intact.
 */
export function resolveAdaptiveColor(
  hex: string | undefined,
  originIsDark: boolean | undefined,
  currentIsDark: boolean
): string | undefined {
  if (!hex) return undefined;
  if ((originIsDark ?? false) === currentIsDark) return hex;
  return invertBrightnessForTheme(hex);
}

export function isLightHex(hex: string): boolean {
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return luminance > 0.62;
}
