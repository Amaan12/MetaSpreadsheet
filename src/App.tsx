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
