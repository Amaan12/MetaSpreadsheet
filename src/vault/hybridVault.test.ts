import { describe, expect, it } from 'vitest';
import { createDefaultSnapshot } from './vaultAdapter';
import {
  buildHybridSavePlan,
  collectOwnedNoteFilenames,
  hydrateNodesWithNotes,
  sanitizeNoteBasename,
} from './hybridVault';

describe('Hybrid Vault JSON + Markdown storage helpers', () => {
  it('stores title-only cells in JSON with zero .md files, and creates clean Title.md files for cells with notes', () => {
    const snap = createDefaultSnapshot('Work');
    const root = snap.nodes.root;
    const tab = root.tabs[0];

    // Title-only table cell -> should NOT create an .md file
    tab.cells['0:0'] = { title: 'Category', raw: '', updatedAt: 1 };
    // Titled cell with note -> creates notes/Sprint Plan.md
    tab.cells['0:1'] = { title: 'Sprint Plan', raw: '- Ship hybrid storage\n- Sync button', updatedAt: 2 };
    // Duplicate title in another cell -> creates notes/Sprint Plan (C1).md
    tab.cells['0:2'] = { title: 'Sprint Plan', raw: 'Second note', updatedAt: 3 };
    // Untitled note -> creates notes/_untitled_root_A2.md
    tab.cells['1:0'] = { title: '', raw: 'Quick scratch note', updatedAt: 4 };

    const plan = buildHybridSavePlan(root);

    expect(plan.activeNoteFilenames).toEqual([
      'Sprint Plan.md',
      'Sprint Plan (C1).md',
      '_untitled_root_A2.md',
    ]);
    expect(plan.diskNode.tabs[0].cells['0:0'].noteFile).toBeUndefined();
    expect(plan.diskNode.tabs[0].cells['0:1'].noteFile).toBe('notes/Sprint Plan.md');
    expect(plan.diskNode.tabs[0].cells['0:1'].raw).toBe('');
    expect(plan.diskNode.tabs[0].cells['0:2'].noteFile).toBe('notes/Sprint Plan (C1).md');
    expect(plan.diskNode.tabs[0].cells['1:0'].noteFile).toBe('notes/_untitled_root_A2.md');

    // Hydrate from disk back into memory (including external AI edits to Sprint Plan.md)
    const notesMap = new Map<string, string>();
    for (const item of plan.notesToWrite) {
      notesMap.set(item.relPath, item.content);
    }
    notesMap.set('notes/Sprint Plan.md', '- Edited cleanly by AI agent');

    const hydratedNodes = { root: JSON.parse(JSON.stringify(plan.diskNode)) };
    hydrateNodesWithNotes(hydratedNodes, notesMap);
    expect(hydratedNodes.root.tabs[0].cells['0:1'].raw).toBe('- Edited cleanly by AI agent');
    expect(hydratedNodes.root.tabs[0].cells['0:0'].raw).toBe('');
  });

  it('sanitizes illegal filename chars and prevents collisions across different nested nodes', () => {
    expect(sanitizeNoteBasename('Q3: Goals / Alpha*')).toBe('Q3- Goals - Alpha-');

    const snap = createDefaultSnapshot('Multi');
    const root = snap.nodes.root;
    root.tabs[0].cells['0:0'] = {
      title: 'Roadmap',
      raw: 'Root roadmap',
      noteFile: 'notes/Roadmap.md',
      updatedAt: 1,
    };

    const claimedElsewhere = collectOwnedNoteFilenames(snap.nodes, 'sh_child');
    expect(claimedElsewhere.has('Roadmap.md')).toBe(true);
  });
});
