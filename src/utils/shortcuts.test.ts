import { describe, expect, it } from 'vitest';
import { isPeriodKeyEvent, isZoomInShortcut, isZoomOutShortcut } from './shortcuts';

const makeKeyEvent = (
  overrides: Partial<{
    key: string;
    code: string;
    keyCode: number;
    shiftKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    modifiers: Record<string, boolean>;
  }> = {}
) => {
  const modifiers = overrides.modifiers ?? {};
  return {
    key: overrides.key ?? '.',
    code: overrides.code ?? 'Period',
    keyCode: overrides.keyCode ?? 190,
    shiftKey: overrides.shiftKey ?? false,
    ctrlKey: overrides.ctrlKey ?? false,
    metaKey: overrides.metaKey ?? false,
    altKey: overrides.altKey ?? false,
    getModifierState: (mod: string) => Boolean(modifiers[mod]),
  };
};

describe('zoom shortcut helpers', () => {
  it('matches standard Ctrl+Alt+. and Cmd+Option+. zoom-out', () => {
    expect(isZoomOutShortcut(makeKeyEvent({ ctrlKey: true, altKey: true }))).toBe(true);
    expect(isZoomOutShortcut(makeKeyEvent({ metaKey: true, altKey: true }))).toBe(true);
    expect(
      isZoomOutShortcut(makeKeyEvent({ code: 'NumpadDecimal', keyCode: 110, ctrlKey: true, altKey: true }))
    ).toBe(true);
  });

  it('matches Windows AltGraph Ctrl+Alt+. even when ctrlKey and altKey are cleared', () => {
    expect(
      isZoomOutShortcut(
        makeKeyEvent({
          key: 'Dead',
          code: 'Period',
          ctrlKey: false,
          altKey: false,
          modifiers: { AltGraph: true },
        })
      )
    ).toBe(true);
    expect(
      isZoomInShortcut(
        makeKeyEvent({
          altKey: false,
          modifiers: { AltGraph: true },
        })
      )
    ).toBe(false);
  });

  it('matches Ctrl+Alt+. via held modifier tracking if Windows clears modifier flags on Period', () => {
    const ev = makeKeyEvent({ key: 'Unidentified', code: 'Period', ctrlKey: false, altKey: false });
    expect(isZoomOutShortcut(ev, { ctrlOrMeta: true, alt: true })).toBe(true);
    expect(isZoomInShortcut(makeKeyEvent({ altKey: true }), { ctrlOrMeta: true, alt: true })).toBe(false);
  });

  it('does not hijack Alt+, or Shift+Ctrl+Alt+. or plain Ctrl+. bullets', () => {
    expect(
      isZoomOutShortcut(makeKeyEvent({ key: ',', code: 'Comma', keyCode: 188, altKey: true }))
    ).toBe(false);
    expect(
      isZoomOutShortcut(makeKeyEvent({ key: '>', shiftKey: true, ctrlKey: true, altKey: true }))
    ).toBe(false);
    expect(isZoomOutShortcut(makeKeyEvent({ ctrlKey: true, altKey: false }))).toBe(false);
    expect(isPeriodKeyEvent(makeKeyEvent({ altKey: true }))).toBe(true);
    expect(isZoomInShortcut(makeKeyEvent({ altKey: true }))).toBe(true);
  });
});
