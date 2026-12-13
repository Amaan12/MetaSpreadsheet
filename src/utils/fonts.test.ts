import { describe, expect, it } from 'vitest';
import {
  buildGoogleFontCssUrl,
  extractPrimaryFontName,
  formatFontFamilyCss,
} from './fonts';

describe('Dynamic Google Fonts helper', () => {
  it('formats Google Font CSS families with matching fallbacks and extracts display labels', () => {
    expect(formatFontFamilyCss('Roboto')).toBe("'Roboto', sans-serif");
    expect(formatFontFamilyCss('Playfair Display')).toBe("'Playfair Display', serif");
    expect(formatFontFamilyCss('Fira Code')).toBe("'Fira Code', monospace");
    expect(formatFontFamilyCss('Default')).toBe('');

    expect(extractPrimaryFontName("'Space Grotesk', sans-serif")).toBe('Space Grotesk');
    expect(extractPrimaryFontName("'Montserrat', sans-serif")).toBe('Montserrat');
    expect(extractPrimaryFontName(undefined)).toBe('Default');
  });

  it('builds valid Google Fonts CSS2 URLs for any font family', () => {
    expect(buildGoogleFontCssUrl('Playfair Display')).toBe(
      'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap'
    );
  });
});
