import type { CellDropdownConfig, DropdownOption } from '../types/sheet';
import { isLightHex, resolveAdaptiveColor } from './colors';

export interface DropdownColorSwatch {
  id: string;
  label: string;
  lightBg: string;
  lightText: string;
  darkBg: string;
  darkText: string;
}

export const DROPDOWN_COLOR_PRESETS: DropdownColorSwatch[] = [
  {
    id: 'gray',
    label: 'Gray',
    lightBg: '#e8eaed',
    lightText: '#3c4043',
    darkBg: '#3c4043',
    darkText: '#e8eaed',
  },
  {
    id: 'red',
    label: 'Red',
    lightBg: '#fad2cf',
    lightText: '#a50e0e',
    darkBg: '#5c1f1c',
    darkText: '#f6aea9',
  },
  {
    id: 'orange',
    label: 'Orange',
    lightBg: '#feefc3',
    lightText: '#b06000',
    darkBg: '#59360c',
    darkText: '#fdd663',
  },
  {
    id: 'yellow',
    label: 'Yellow',
    lightBg: '#fef7e0',
    lightText: '#8d6e00',
    darkBg: '#4f400c',
    darkText: '#fde293',
  },
  {
    id: 'green',
    label: 'Green',
    lightBg: '#d7eed2',
    lightText: '#137333',
    darkBg: '#164628',
    darkText: '#81c995',
  },
  {
    id: 'cyan',
    label: 'Cyan',
    lightBg: '#cbf0f8',
    lightText: '#007b83',
    darkBg: '#124652',
    darkText: '#78d9ec',
  },
  {
    id: 'blue',
    label: 'Blue',
    lightBg: '#cce3fc',
    lightText: '#185abc',
    darkBg: '#1a3b68',
    darkText: '#8ab4f8',
  },
  {
    id: 'purple',
    label: 'Purple',
    lightBg: '#e9d8fd',
    lightText: '#6b21a8',
    darkBg: '#3c1e63',
    darkText: '#d8b4fe',
  },
  {
    id: 'pink',
    label: 'Pink',
    lightBg: '#fdcfe8',
    lightText: '#9c1759',
    darkBg: '#591b3b',
    darkText: '#f8a5cf',
  },
];

const PRESET_MAP = new Map(DROPDOWN_COLOR_PRESETS.map((p) => [p.id, p]));

export function resolveDropdownPillColors(
  color: string | undefined,
  darkTheme: boolean
): { bg: string; text: string } {
  const swatch = color ? PRESET_MAP.get(color.toLowerCase()) : undefined;
  if (swatch) {
    return darkTheme
      ? { bg: swatch.darkBg, text: swatch.darkText }
      : { bg: swatch.lightBg, text: swatch.lightText };
  }
  if (color && color.startsWith('#')) {
    const resolved = resolveAdaptiveColor(color, false, darkTheme) || color;
    const text = isLightHex(resolved) ? '#1f1f1f' : '#ffffff';
    return { bg: resolved, text };
  }
  const fallback = PRESET_MAP.get('gray')!;
  return darkTheme
    ? { bg: fallback.darkBg, text: fallback.darkText }
    : { bg: fallback.lightBg, text: fallback.lightText };
}

export function createDefaultDropdownConfig(existingLabel?: string): CellDropdownConfig {
  const clean = existingLabel?.trim();
  const options: DropdownOption[] = clean
    ? [
        { id: 'opt_1', label: clean, color: 'red' },
        { id: 'opt_2', label: 'Done', color: 'green' },
        { id: 'opt_3', label: 'Future', color: 'blue' },
      ]
    : [
        { id: 'opt_1', label: 'Pending', color: 'red' },
        { id: 'opt_2', label: 'Done', color: 'green' },
        { id: 'opt_3', label: 'Future', color: 'blue' },
      ];
  const groupId = `dd_${Math.random().toString(36).slice(2, 9)}`;
  return { groupId, options };
}

export function findMatchingDropdownOption(
  dropdown: CellDropdownConfig | undefined,
  value: string | undefined
): DropdownOption | undefined {
  if (!dropdown || !value) return undefined;
  const clean = value.trim().toLowerCase();
  if (!clean) return undefined;
  return dropdown.options.find((opt) => opt.label.trim().toLowerCase() === clean);
}
