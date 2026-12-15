import { beforeEach, describe, expect, it } from 'vitest';
import { useWorkbookStore } from './useWorkbookStore';
import { createDefaultSnapshot } from '../vault/vaultAdapter';
import { makeCellKey } from '../utils/coords';

describe('useWorkbookStore meta-spreadsheet & editing behavior', () => {
  beforeEach(() => {
    const snap = createDefaultSnapshot('Test Vault');
    useWorkbookStore.setState({
      vaultAdapter: null,
      vaultReady: true,
      showVaultModal: false,
      manifest: snap.manifest,
      nodes: snap.nodes,
      activeNodeId: 'root',
      breadcrumbs: [{ nodeId: 'root', tabId: snap.nodes.root.activeTabId, label: 'Test Vault' }],
      selection: { anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } },
      editingCell: null,
      editingDraft: '',
      past: [],
      future: [],
    });
  });

  it('supports multiline cell notes, checkbox toggling, and undo/redo', () => {
    const store = useWorkbookStore.getState();
    store.setCellRaw(0, 0, '# Ideas\n- [ ] Write docs\n- [ ] Ship');

    let tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0'].raw).toBe('# Ideas\n- [ ] Write docs\n- [ ] Ship');

    useWorkbookStore.getState().toggleCellCheckbox(0, 0, 1);
    tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0'].raw).toBe('# Ideas\n- [x] Write docs\n- [ ] Ship');

    useWorkbookStore.getState().undo();
    tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0'].raw).toBe('# Ideas\n- [ ] Write docs\n- [ ] Ship');

    useWorkbookStore.getState().redo();
    tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0'].raw).toBe('# Ideas\n- [x] Write docs\n- [ ] Ship');
  });

  it('zooms into a cell to create a nested spreadsheet and zooms back out', () => {
    const store = useWorkbookStore.getState();
    store.setCellRaw(1, 2, 'Roadmap');

    useWorkbookStore.getState().zoomIntoCell(1, 2, { left: 100, top: 80, width: 104, height: 24 });
    let state = useWorkbookStore.getState();

    expect(state.activeNodeId).not.toBe('root');
    expect(state.breadcrumbs.length).toBe(2);
    expect(state.breadcrumbs[1].label).toBe('C2: Roadmap');
    expect(state.morphTransition?.direction).toBe('in');

    // Add a cell inside the nested sheet and zoom into a 3rd level
    state.setCellRaw(0, 0, 'Q1 Goals');
    useWorkbookStore.getState().zoomIntoCell(0, 0);
    state = useWorkbookStore.getState();
    expect(state.breadcrumbs.length).toBe(3);

    // Zoom back out twice to root
    useWorkbookStore.getState().zoomOut();
    expect(useWorkbookStore.getState().breadcrumbs.length).toBe(2);
    useWorkbookStore.getState().zoomOut();
    state = useWorkbookStore.getState();
    expect(state.activeNodeId).toBe('root');
    expect(state.selection.anchor).toEqual({ row: 1, col: 2 });
    expect(state.pulseCellKey).toBe(makeCellKey(1, 2));
  });

  it('auto-prunes empty child sheets when zooming out so parent does not keep an empty link', () => {
    useWorkbookStore.getState().zoomIntoCell(2, 2);
    let state = useWorkbookStore.getState();
    expect(state.breadcrumbs.length).toBe(2);
    const tempChildId = state.activeNodeId;
    expect(state.nodes[tempChildId]).toBeDefined();

    // Zoom right back out without entering anything in the child sheet
    useWorkbookStore.getState().zoomOut();
    state = useWorkbookStore.getState();
    expect(state.activeNodeId).toBe('root');
    expect(state.nodes[tempChildId]).toBeUndefined();
    expect(state.nodes.root.tabs[0].cells['2:2']?.subSheetNodeId).toBeUndefined();
  });

  it('navigates Home, End, Ctrl+Home, and Ctrl+Arrow like Google Sheets', () => {
    const store = useWorkbookStore.getState();
    // Row 2: A3="x", B3="y", C3="z", (D3, E3 empty), F3="w"
    store.setCellRaw(2, 0, 'x');
    store.setCellRaw(2, 1, 'y');
    store.setCellRaw(2, 2, 'z');
    store.setCellRaw(2, 5, 'w');
    // Col A: A1="top", A2="mid", A3="x"
    store.setCellRaw(0, 0, 'top');
    store.setCellRaw(1, 0, 'mid');

    // Start at C3 -> Home goes to A3, End goes to Z3 (col 25)
    store.setSelection({ anchor: { row: 2, col: 2 }, focus: { row: 2, col: 2 } });
    useWorkbookStore.getState().moveSelectionToRowEdge('start');
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 0 });
    useWorkbookStore.getState().moveSelectionToRowEdge('end');
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 25 });

    // Ctrl+Home goes to A1
    useWorkbookStore.getState().moveSelectionToTableOrigin();
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 0, col: 0 });

    // Ctrl+Down from A1 -> A3 (end of vertical block), Ctrl+Right -> C3 -> F3 -> Z3
    useWorkbookStore.getState().jumpSelectionByData(1, 0);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 0 });

    useWorkbookStore.getState().jumpSelectionByData(0, 1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 2 });

    useWorkbookStore.getState().jumpSelectionByData(0, 1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 5 });

    useWorkbookStore.getState().jumpSelectionByData(0, 1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 25 });

    // Ctrl+Left from Z3 skips empty cells back to F3 -> C3 -> A3
    useWorkbookStore.getState().jumpSelectionByData(0, -1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 5 });
    useWorkbookStore.getState().jumpSelectionByData(0, -1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 2 });
    useWorkbookStore.getState().jumpSelectionByData(0, -1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 2, col: 0 });

    // Row 4 with leading empty A5, then group B5:D5, empty E5, island F5:
    store.setCellRaw(4, 1, 'b');
    store.setCellRaw(4, 2, 'c');
    store.setCellRaw(4, 3, 'd');
    store.setCellRaw(4, 5, 'f');
    store.setSelection({ anchor: { row: 4, col: 5 }, focus: { row: 4, col: 5 } });
    useWorkbookStore.getState().jumpSelectionByData(0, -1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 4, col: 3 });
    useWorkbookStore.getState().jumpSelectionByData(0, -1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 4, col: 1 });
    useWorkbookStore.getState().jumpSelectionByData(0, -1);
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 4, col: 0 });
  });

  it('pastes TSV blocks into cell.title and reorders rows preserving subSheet links', () => {
    const store = useWorkbookStore.getState();
    store.setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
    store.pasteTsvAtSelection('Name\tScore\nAlice\t10\nBob\t20');

    let tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0'].title).toBe('Name');
    expect(tab.cells['0:0'].raw).toBe('');
    expect(tab.cells['1:1'].title).toBe('10');
    expect(tab.cells['2:0'].title).toBe('Bob');

    useWorkbookStore.getState().reorderRow(2, 1);
    tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['1:0'].title).toBe('Bob');
    expect(tab.cells['2:0'].title).toBe('Alice');
  });

  it('applies Google Sheets border presets across cell ranges cleanly', () => {
    const store = useWorkbookStore.getState();
    store.setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 1, col: 1 } });
    store.applyBordersToSelection('outer', '#cc0000', 'medium', false);

    let tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0'].style?.borders).toMatchObject({ top: true, left: true, color: '#cc0000', lineStyle: 'medium' });
    expect(tab.cells['0:0'].style?.borders?.right).toBeUndefined();
    expect(tab.cells['1:1'].style?.borders).toMatchObject({ bottom: true, right: true, color: '#cc0000', lineStyle: 'medium' });

    store.applyBordersToSelection('clear');
    tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0']).toBeUndefined();
  });

  it('supports Cut/Copy/Paste of cell groups preserving styles & moving sub-sheets, plus tiling and Ctrl+. bullets', () => {
    const store = useWorkbookStore.getState();
    store.setCellRaw(0, 0, 'Header');
    store.applyStyleToSelection({ bold: true, bg: '#e8f0fe' });
    store.setCellRaw(0, 1, 'Details');

    // Create a non-empty child sheet in A1
    useWorkbookStore.getState().zoomIntoCell(0, 0);
    useWorkbookStore.getState().setCellRaw(0, 0, 'Inside');
    useWorkbookStore.getState().zoomOut();

    // Cut A1:B1 and paste at C3
    useWorkbookStore.getState().setSelection({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 1 },
    });
    const { tsv } = useWorkbookStore.getState().copySelection(true);
    expect(useWorkbookStore.getState().cutRange).not.toBeNull();

    useWorkbookStore.getState().setSelection({
      anchor: { row: 2, col: 2 },
      focus: { row: 2, col: 2 },
    });
    useWorkbookStore.getState().pasteFromClipboard(tsv);

    const tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0']).toBeUndefined();
    expect(tab.cells['0:1']).toBeUndefined();
    expect(tab.cells['2:2'].raw).toBe('Header');
    expect(tab.cells['2:2'].style?.bold).toBe(true);
    expect(tab.cells['2:2'].subSheetNodeId).toBeDefined();
    expect(tab.cells['2:3'].raw).toBe('Details');

    // Single cell copy -> tile paste across 2x2 range
    useWorkbookStore.getState().setSelection({
      anchor: { row: 2, col: 3 },
      focus: { row: 2, col: 3 },
    });
    const single = useWorkbookStore.getState().copySelection(false);
    useWorkbookStore.getState().setSelection({
      anchor: { row: 4, col: 0 },
      focus: { row: 5, col: 1 },
    });
    useWorkbookStore.getState().pasteFromClipboard(single.tsv);
    const updatedTab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(updatedTab.cells['4:0'].raw).toBe('Details');
    expect(updatedTab.cells['5:1'].raw).toBe('Details');

    // Ctrl+. bullet toggle on E1
    useWorkbookStore.getState().setSelection({
      anchor: { row: 0, col: 4 },
      focus: { row: 0, col: 4 },
    });
    useWorkbookStore.getState().toggleBulletOnSelectedCell();
    expect(useWorkbookStore.getState().editingDraft).toBe('- ');
  });

  it('supports Obsidian-style cell titles, single & ambiguous [[backlinks]], and Ctrl+Z undo navigation', () => {
    const store = useWorkbookStore.getState();

    // Create a titled cell at A1 inside a nested sheet at B2
    store.setCellTitleAndRaw(1, 1, 'Project Hub', 'See [[Roadmap]] for Q3');
    store.zoomIntoCell(1, 1);
    const hubNodeId = useWorkbookStore.getState().activeNodeId;
    useWorkbookStore.getState().setCellTitleAndRaw(3, 2, 'Roadmap', '- Ship backlinks\n- Verify undo');
    useWorkbookStore.getState().zoomOut();

    // Ensure starting at root B2
    useWorkbookStore.getState().setSelection({
      anchor: { row: 1, col: 1 },
      focus: { row: 1, col: 1 },
    });

    // Follow unique [[Roadmap]] backlink -> jumps to C4 inside hubNodeId
    useWorkbookStore.getState().followBacklink('Roadmap');
    let st = useWorkbookStore.getState();
    expect(st.activeNodeId).toBe(hubNodeId);
    expect(st.selection.anchor).toEqual({ row: 3, col: 2 });
    expect(st.backlinkChoices).toBeNull();

    // Undo (Ctrl+Z) brings us right back to root B2
    st.undo();
    st = useWorkbookStore.getState();
    expect(st.activeNodeId).toBe('root');
    expect(st.selection.anchor).toEqual({ row: 1, col: 1 });

    // Create a duplicate title "Roadmap" on root E5 -> following shows disambiguation picker
    st.setCellTitleAndRaw(4, 4, 'Roadmap', 'Root duplicate note');
    useWorkbookStore.getState().followBacklink('Roadmap');
    st = useWorkbookStore.getState();
    expect(st.backlinkChoices).not.toBeNull();
    expect(st.backlinkChoices?.matches.length).toBe(2);

    // Selecting second match navigates there and Ctrl+Z returns cleanly
    const second = st.backlinkChoices!.matches[1];
    st.jumpToBacklinkMatch(second);
    st = useWorkbookStore.getState();
    expect(st.backlinkChoices).toBeNull();
    expect(st.selection.anchor).toEqual({ row: second.row, col: second.col });

    st.undo();
    expect(useWorkbookStore.getState().selection.anchor).toEqual({ row: 1, col: 1 });
  });

  it('preserves cell.title on formatting and restores tab on Ctrl+Z across Sheet tabs', () => {
    const store = useWorkbookStore.getState();
    const sheet1Id = store.nodes.root.activeTabId;

    // Add Sheet2 and put a titled cell there
    store.addTab();
    const sheet2Id = useWorkbookStore.getState().nodes.root.activeTabId;
    expect(sheet2Id).not.toBe(sheet1Id);
    useWorkbookStore.getState().setCellTitleAndRaw(2, 3, 'Sheet2 Target', 'Cross-sheet body');

    // Switch back to Sheet1, create a styled cell referencing [[Sheet2 Target]]
    useWorkbookStore.getState().switchTab(sheet1Id);
    useWorkbookStore.getState().setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
    useWorkbookStore.getState().setCellTitleAndRaw(0, 0, 'Origin', 'See [[Sheet2 Target]]');
    useWorkbookStore.getState().applyStyleToSelection({ bold: true, fontFamily: 'Montserrat' });
    expect(useWorkbookStore.getState().nodes.root.tabs[0].cells['0:0'].title).toBe('Origin');

    // Follow backlink from Sheet1 -> jumps to Sheet2 D3
    useWorkbookStore.getState().followBacklink('Sheet2 Target');
    let st = useWorkbookStore.getState();
    expect(st.nodes.root.activeTabId).toBe(sheet2Id);
    expect(st.selection.anchor).toEqual({ row: 2, col: 3 });

    // Undo (Ctrl+Z) returns to Sheet1 A1
    st.undo();
    st = useWorkbookStore.getState();
    expect(st.nodes.root.activeTabId).toBe(sheet1Id);
    expect(st.selection.anchor).toEqual({ row: 0, col: 0 });
  });

  it('stars/pins individual nested sheets and tabs cleanly via toggleStarred', () => {
    const store = useWorkbookStore.getState();
    store.setCellTitleAndRaw(0, 0, 'Hub', 'Details');
    store.zoomIntoCell(0, 0);
    const childId = useWorkbookStore.getState().activeNodeId;
    useWorkbookStore.getState().setCellTitleAndRaw(0, 0, 'Item', '');

    // Star the currently active nested sheet's active tab
    useWorkbookStore.getState().toggleStarred();
    let st = useWorkbookStore.getState();
    expect(st.nodes[childId].tabs[0].starred).toBe(true);
    expect(st.nodes.root.tabs[0].starred).toBeFalsy();

    // Unstar explicitly by nodeId & tabId
    st.toggleStarred(childId, st.nodes[childId].tabs[0].id);
    expect(useWorkbookStore.getState().nodes[childId].tabs[0].starred).toBe(false);
  });

  it('persists custom Google Fonts on manifest cleanly without duplicates', () => {
    const store = useWorkbookStore.getState();
    store.addCustomFont('Space Grotesk');
    store.addCustomFont('space grotesk'); // duplicate check (case-insensitive)
    store.addCustomFont('Lora');
    expect(useWorkbookStore.getState().manifest.customFonts).toEqual(['Space Grotesk', 'Lora']);

    useWorkbookStore.getState().removeCustomFont('Space Grotesk');
    expect(useWorkbookStore.getState().manifest.customFonts).toEqual(['Lora']);
  });

  it('supports cell Dropdown options across ranges, value selection, group updates, and preservation', () => {
    const store = useWorkbookStore.getState();
    store.setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 1, col: 0 } });
    store.applyDropdownToSelection({
      groupId: 'dd_status',
      options: [
        { id: 'opt_1', label: 'Pending', color: 'red' },
        { id: 'opt_2', label: 'Done', color: 'green' },
        { id: 'opt_3', label: 'Future', color: 'blue' },
      ],
    });

    // Both A1 and A2 share the dropdown group
    let tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['0:0'].dropdown?.options.length).toBe(3);
    expect(tab.cells['1:0'].dropdown?.groupId).toBe('dd_status');

    // Select option "Pending" on A1, then clear values (Delete) -> dropdown remains!
    useWorkbookStore.getState().selectDropdownOption(0, 0, 'Pending');
    expect(useWorkbookStore.getState().nodes.root.tabs[0].cells['0:0'].title).toBe('Pending');

    useWorkbookStore.getState().setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
    useWorkbookStore.getState().clearSelectionValues();
    expect(useWorkbookStore.getState().nodes.root.tabs[0].cells['0:0'].title).toBeUndefined();
    expect(useWorkbookStore.getState().nodes.root.tabs[0].cells['0:0'].dropdown?.options.length).toBe(3);

    // Updating linked group from A1 updates A2 too
    useWorkbookStore.getState().openDropdownEditor({ row: 0, col: 0 });
    useWorkbookStore.getState().applyDropdownToSelection(
      {
        groupId: 'dd_status',
        options: [
          { id: 'opt_1', label: 'Pending', color: 'red' },
          { id: 'opt_4', label: 'Blocked', color: 'orange' },
        ],
      },
      true
    );
    tab = useWorkbookStore.getState().nodes.root.tabs[0];
    expect(tab.cells['1:0'].dropdown?.options.map((o) => o.label)).toEqual(['Pending', 'Blocked']);
  });

  it('traverses bottom tabs with switchTabByOffset and reorders tabs with reorderTab', () => {
    const store = useWorkbookStore.getState();
    const t1 = store.nodes.root.tabs[0].id;
    store.addTab();
    const t2 = useWorkbookStore.getState().nodes.root.activeTabId;
    useWorkbookStore.getState().addTab();
    const t3 = useWorkbookStore.getState().nodes.root.activeTabId;

    // Order is [t1, t2, t3], currently on t3
    expect(useWorkbookStore.getState().nodes.root.tabs.map((t) => t.id)).toEqual([t1, t2, t3]);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t3);

    // Alt+Up (-1): Sheet3 -> Sheet2 -> Sheet1, clamps at Sheet1
    useWorkbookStore.getState().switchTabByOffset(-1);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t2);
    useWorkbookStore.getState().switchTabByOffset(-1);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t1);
    useWorkbookStore.getState().switchTabByOffset(-1);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t1);

    // Alt+Down (+1): Sheet1 -> Sheet2 -> Sheet3, clamps at Sheet3
    useWorkbookStore.getState().switchTabByOffset(1);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t2);
    useWorkbookStore.getState().switchTabByOffset(1);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t3);
    useWorkbookStore.getState().switchTabByOffset(1);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t3);

    // Reorder: drag t3 onto t1 -> [t3, t1, t2]
    useWorkbookStore.getState().reorderTab(t3, t1);
    expect(useWorkbookStore.getState().nodes.root.tabs.map((t) => t.id)).toEqual([t3, t1, t2]);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t3);

    // Traverse down from t3 after reorder -> goes to t1 -> t2
    useWorkbookStore.getState().switchTabByOffset(1);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t1);
    useWorkbookStore.getState().switchTabByOffset(1);
    expect(useWorkbookStore.getState().nodes.root.activeTabId).toBe(t2);

    // Reorder: drag t3 onto t2 -> [t1, t2, t3]
    useWorkbookStore.getState().reorderTab(t3, t2);
    expect(useWorkbookStore.getState().nodes.root.tabs.map((t) => t.id)).toEqual([t1, t2, t3]);
  });

  it('opens and collapses fullNoteModalOpen without losing in-progress drafts', () => {
    const store = useWorkbookStore.getState();
    store.setCellTitleAndRaw(0, 0, 'Initial Title', 'Initial Body');
    store.startEditing({ row: 0, col: 0 });
    expect(useWorkbookStore.getState().fullNoteModalOpen).toBe(false);

    useWorkbookStore.getState().setEditingTitleDraft('Updated Title');
    useWorkbookStore.getState().setEditingDraft('Updated Body\n![image](assets/pic.png)');
    useWorkbookStore.getState().setFullNoteModalOpen(true);
    expect(useWorkbookStore.getState().fullNoteModalOpen).toBe(true);
    expect(useWorkbookStore.getState().editingTitleDraft).toBe('Updated Title');

    // Collapse back to inline cell editor preserving draft
    useWorkbookStore.getState().setFullNoteModalOpen(false);
    expect(useWorkbookStore.getState().fullNoteModalOpen).toBe(false);
    expect(useWorkbookStore.getState().editingDraft).toBe('Updated Body\n![image](assets/pic.png)');

    // Expand again and commit
    useWorkbookStore.getState().setFullNoteModalOpen(true);
    useWorkbookStore.getState().commitEditing();
    const saved = useWorkbookStore.getState().nodes.root.tabs[0].cells['0:0'];
    expect(useWorkbookStore.getState().fullNoteModalOpen).toBe(false);
    expect(useWorkbookStore.getState().editingCell).toBeNull();
    expect(saved.title).toBe('Updated Title');
    expect(saved.raw).toBe('Updated Body\n![image](assets/pic.png)');
  });

  it('clears manual rowHeights when verticalWrap clip or expand is applied and supports resetting row height', () => {
    const store = useWorkbookStore.getState();
    store.setRowHeight(2, 96);
    expect(useWorkbookStore.getState().nodes.root.tabs[0].rowHeights[2]).toBe(96);

    store.setSelection({ anchor: { row: 2, col: 0 }, focus: { row: 2, col: 5 } });
    store.applyStyleToSelection({ verticalWrap: 'clip' });
    expect(useWorkbookStore.getState().nodes.root.tabs[0].rowHeights[2]).toBeUndefined();

    store.setRowHeight(4, 120);
    expect(useWorkbookStore.getState().nodes.root.tabs[0].rowHeights[4]).toBe(120);
    store.setRowHeight(4, undefined);
    expect(useWorkbookStore.getState().nodes.root.tabs[0].rowHeights[4]).toBeUndefined();
  });
});
