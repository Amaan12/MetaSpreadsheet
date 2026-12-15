export type TrackedModifierKey = 'Alt' | 'AltGraph' | 'Control' | 'Meta';

export interface ShortcutEventLike {
  key: string;
  code?: string;
  keyCode?: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  getModifierState?: (key: TrackedModifierKey) => boolean;
}

export interface HeldModifierState {
  ctrlOrMeta: boolean;
  alt: boolean;
}

/** Returns true when a keyboard event presses Period or NumpadDecimal without Shift. */
export function isPeriodKeyEvent(e: ShortcutEventLike): boolean {
  if (e.shiftKey) return false;
  return (
    e.key === '.' ||
    e.code === 'Period' ||
    e.code === 'NumpadDecimal' ||
    e.keyCode === 190 ||
    e.keyCode === 110
  );
}

/**
 * Matches Ctrl+Alt+. (or Cmd+Option+.) zoom-out across Windows/macOS/Linux layouts,
 * including Windows layouts where Ctrl+Alt synthesizes AltGraph with ctrlKey/altKey cleared.
 */
export function isZoomOutShortcut(e: ShortcutEventLike, held?: HeldModifierState): boolean {
  if (!isPeriodKeyEvent(e)) return false;

  const isAltGraph =
    typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
  if (isAltGraph) return true;

  const hasCtrlOrMeta =
    e.ctrlKey ||
    e.metaKey ||
    Boolean(held?.ctrlOrMeta) ||
    (typeof e.getModifierState === 'function' &&
      (e.getModifierState('Control') || e.getModifierState('Meta')));
  const hasAlt =
    e.altKey ||
    Boolean(held?.alt) ||
    (typeof e.getModifierState === 'function' && e.getModifierState('Alt'));

  return hasCtrlOrMeta && hasAlt;
}

/** Matches Alt+. zoom-in without hijacking Ctrl+Alt+. or Windows AltGraph+. shortcuts. */
export function isZoomInShortcut(e: ShortcutEventLike, held?: HeldModifierState): boolean {
  if (!isPeriodKeyEvent(e)) return false;
  const isAltGraph =
    typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
  if (isAltGraph || e.ctrlKey || e.metaKey || held?.ctrlOrMeta) return false;
  return (
    e.altKey ||
    (typeof e.getModifierState === 'function' && e.getModifierState('Alt'))
  );
}
