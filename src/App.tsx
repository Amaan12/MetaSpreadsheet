import React, { useCallback, useEffect, useRef } from 'react';
import { useWorkbookStore } from './store/useWorkbookStore';
import { HeaderBar } from './components/TopBar/HeaderBar';
import { FormatToolbar } from './components/TopBar/FormatToolbar';
import { SpreadsheetGrid } from './components/Grid/SpreadsheetGrid';
import { SheetTabsBar } from './components/BottomBar/SheetTabsBar';
import { HierarchyTreeSidebar } from './components/Sidebar/HierarchyTreeSidebar';
import { VaultLauncherModal } from './components/Vault/VaultLauncherModal';
import { CommandPalette } from './components/Modals/CommandPalette';
import { ShortcutsModal } from './components/Modals/ShortcutsModal';
import { ImageLightbox } from './components/Modals/ImageLightbox';
import { BacklinkPickerModal } from './components/Modals/BacklinkPickerModal';
import { DropdownEditorModal } from './components/Modals/DropdownEditorModal';
import { FullNoteModal } from './components/Modals/FullNoteModal';

export const App: React.FC = () => {
  const { initApp, zoomOut } = useWorkbookStore();
  const gridContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  const getCellRectByKey = useCallback((cellKey: string) => {
    const el = gridContainerRef.current?.querySelector(`[data-cell-key="${cellKey}"]`);
    if (!el) return undefined;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }, []);

  const handleZoomOut = useCallback(() => {
    zoomOut(getCellRectByKey);
  }, [zoomOut, getCellRectByKey]);

  // Prevent horizontal trackpad overscroll from triggering browser history back/forward
  useEffect(() => {
    const findScrollableX = (startEl: HTMLElement | null, dx: number): HTMLElement | null => {
      let el = startEl;
      while (el && el !== document.documentElement) {
        const ovX = window.getComputedStyle(el).overflowX;
        if ((ovX === 'auto' || ovX === 'scroll') && el.scrollWidth > el.clientWidth + 1) {
          if (dx < 0 && el.scrollLeft > 0) return el;
          if (dx > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return el;
        }
        el = el.parentElement;
      }
      return null;
    };

    const findScrollableY = (startEl: HTMLElement | null, dy: number): HTMLElement | null => {
      let el = startEl;
      while (el && el !== document.documentElement) {
        const ovY = window.getComputedStyle(el).overflowY;
        if ((ovY === 'auto' || ovY === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
          if (dy < 0 && el.scrollTop > 0) return el;
          if (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return el;
        }
        el = el.parentElement;
      }
      return null;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      const dx = e.deltaX;
      if (dx === 0) return;

      const targetEl =
        e.target instanceof HTMLElement
          ? e.target
          : (e.target as Node | null)?.parentElement ?? null;
      const hScroller = findScrollableX(targetEl, dx);

      const normalizeDelta = (val: number, el: HTMLElement | null) => {
        if (e.deltaMode === 1) return val * 24;
        if (e.deltaMode === 2) return val * (el?.clientHeight || window.innerHeight);
        return val;
      };

      const normDx = normalizeDelta(dx, hScroller);
      const wouldOverscroll =
        !hScroller ||
        (normDx < 0 && hScroller.scrollLeft + normDx <= 0) ||
        (normDx > 0 &&
          hScroller.scrollLeft + hScroller.clientWidth + normDx >= hScroller.scrollWidth);

      if (wouldOverscroll) {
        e.preventDefault();
        if (hScroller) {
          hScroller.scrollLeft = Math.max(
            0,
            Math.min(hScroller.scrollWidth - hScroller.clientWidth, hScroller.scrollLeft + normDx)
          );
        }
        if (e.deltaY !== 0) {
          const vScroller = findScrollableY(targetEl, e.deltaY);
          if (vScroller) {
            vScroller.scrollTop += normalizeDelta(e.deltaY, vScroller);
          }
        }
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, []);

  // Capture-phase Ctrl+Alt+. (and Cmd+Option+.) zoom-out so editors/keyboard layouts cannot swallow it
  useEffect(() => {
    let handledDown = false;

    const matchesCtrlAltPeriod = (e: KeyboardEvent) => {
      const isAltGraph =
        typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
      const isPeriod =
        !e.shiftKey &&
        (e.key === '.' ||
          e.code === 'Period' ||
          e.code === 'NumpadDecimal' ||
          e.keyCode === 190 ||
          e.keyCode === 110);
      const hasCtrlOrMeta =
        e.ctrlKey ||
        e.metaKey ||
        (typeof e.getModifierState === 'function' &&
          (e.getModifierState('Control') || e.getModifierState('Meta')));
      const hasAlt =
        e.altKey ||
        (typeof e.getModifierState === 'function' && e.getModifierState('Alt'));
      return isPeriod && ((hasCtrlOrMeta && hasAlt) || (isAltGraph && (hasCtrlOrMeta || hasAlt)));
    };

    const isBlockedByModal = () => {
      const state = useWorkbookStore.getState();
      return (
        state.showVaultModal ||
        state.commandPaletteOpen ||
        state.shortcutsOpen ||
        state.backlinkChoices !== null ||
        state.dropdownEditorTarget !== null
      );
    };

    const onCaptureKeyDown = (e: KeyboardEvent) => {
      if (isBlockedByModal()) return;
      if (matchesCtrlAltPeriod(e)) {
        handledDown = true;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        useWorkbookStore.getState().zoomOut(getCellRectByKey);
      }
    };

    const onCaptureKeyUp = (e: KeyboardEvent) => {
      if (handledDown) {
        handledDown = false;
        return;
      }
      if (isBlockedByModal()) return;
      if (matchesCtrlAltPeriod(e)) {
        e.preventDefault();
        e.stopPropagation();
        useWorkbookStore.getState().zoomOut(getCellRectByKey);
      }
    };

    window.addEventListener('keydown', onCaptureKeyDown, { capture: true });
    window.addEventListener('keyup', onCaptureKeyUp, { capture: true });
    return () => {
      window.removeEventListener('keydown', onCaptureKeyDown, { capture: true });
      window.removeEventListener('keyup', onCaptureKeyUp, { capture: true });
    };
  }, [getCellRectByKey]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden">
      <HeaderBar />
      <FormatToolbar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <HierarchyTreeSidebar />
        <SpreadsheetGrid gridContainerRef={gridContainerRef} />
      </div>

      <SheetTabsBar onZoomOutWithMorph={handleZoomOut} />

      <VaultLauncherModal />
      <CommandPalette />
      <ShortcutsModal />
      <ImageLightbox />
      <BacklinkPickerModal />
      <DropdownEditorModal />
      <FullNoteModal />
    </div>
  );
};

export default App;
