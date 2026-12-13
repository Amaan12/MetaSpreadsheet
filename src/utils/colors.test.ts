import { describe, expect, it } from 'vitest';
import {
  invertBrightnessForTheme,
  isDarkTheme,
  resolveAdaptiveColor,
} from './colors';

describe('Google Sheets theme-adaptive color inversion', () => {
  it('detects dark vs light themes cleanly', () => {
    expect(isDarkTheme('dark')).toBe(true);
    expect(isDarkTheme('slate')).toBe(true);
    expect(isDarkTheme('light')).toBe(false);
    expect(isDarkTheme('sepia')).toBe(false);
  });

  it('mirrors vertical palette shades and grayscale symmetrically across Light/Dark themes', () => {
    // Light purple (#d9d2e9) in row 2 col 8 <-> Dark purple (#20124d) in row 7 col 8
    expect(invertBrightnessForTheme('#d9d2e9')).toBe('#20124d');
    expect(invertBrightnessForTheme('#20124d')).toBe('#d9d2e9');

    // Grayscale row 0: black <-> white
    expect(invertBrightnessForTheme('#000000')).toBe('#ffffff');
    expect(invertBrightnessForTheme('#ffffff')).toBe('#000000');

    // Adaptive resolution only inverts when origin polarity differs from active theme
    expect(resolveAdaptiveColor('#d9d2e9', false, false)).toBe('#d9d2e9');
    expect(resolveAdaptiveColor('#d9d2e9', false, true)).toBe('#20124d');
    expect(resolveAdaptiveColor('#20124d', true, true)).toBe('#20124d');
    expect(resolveAdaptiveColor('#20124d', true, false)).toBe('#d9d2e9');
  });
});
