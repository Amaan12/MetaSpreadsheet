import { describe, expect, it } from 'vitest';
import {
  applyIndent4,
  applyOutdent4,
  applySmartNewline,
  computeMinimalTextDiff,
  estimateWrappedRowHeight,
  extractWikilinkQueryBeforeCursor,
  hasRichMarkdownSyntax,
  parseImageAltAndSize,
  parseMarkdownLines,
  togglePrefixOnLines,
  updateImageWidthInRaw,
  wrapSelectionMarkdown,
} from './markdown';

describe('Obsidian Markdown parser and editor helpers', () => {
  it('parses callouts, code blocks, tables, and images', () => {
    const raw = [
      '> [!tip] Quick Tip',
      '> Remember ==highlights== and **bold**',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '| Key | Val |',
      '| --- | --- |',
      '| A1 | 42 |',
      '![diagram](assets/img_1.png)',
    ].join('\n');

    const blocks = parseMarkdownLines(raw);
    expect(blocks.map((b) => b.kind)).toEqual([
      'callout',
      'text',
      'codeblock',
      'table',
      'image',
    ]);
    expect(blocks[0]).toMatchObject({
      kind: 'callout',
      calloutType: 'tip',
      title: 'Quick Tip',
      bodyLines: ['Remember ==highlights== and **bold**'],
    });
    expect(blocks[3]).toMatchObject({
      kind: 'table',
      headers: ['Key', 'Val'],
      rows: [['A1', '42']],
    });
    expect(blocks[4]).toMatchObject({
      kind: 'image',
      alt: 'diagram',
      src: 'assets/img_1.png',
    });
  });

  it('toggles bullets, wraps bold markdown, and continues lists on Shift+Enter', () => {
    const bulleted = togglePrefixOnLines('hello', 0, 5, '- ');
    expect(bulleted.nextText).toBe('- hello');
    const unbulleted = togglePrefixOnLines(bulleted.nextText, 2, 2, '- ');
    expect(unbulleted.nextText).toBe('hello');

    const bolded = wrapSelectionMarkdown('hello world', 6, 11, '**');
    expect(bolded.nextText).toBe('hello **world**');

    const cont = applySmartNewline('- [ ] Task 1', 12, 12);
    expect(cont.nextText).toBe('- [ ] Task 1\n- [ ] ');

    const exited = applySmartNewline('- [ ] Task 1\n- [ ] ', 19, 19);
    expect(exited.nextText).toBe('- [ ] Task 1\n');
  });

  it('toggles numbered lists and updates resizable image width syntax', () => {
    const numbered = togglePrefixOnLines('Alpha\nBeta', 0, 10, '1. ');
    expect(numbered.nextText).toBe('1. Alpha\n2. Beta');
    const unnumbered = togglePrefixOnLines(numbered.nextText, 0, 14, '1. ');
    expect(unnumbered.nextText).toBe('Alpha\nBeta');

    const imgRaw = '![diagram|180](assets/img_1.png)';
    expect(parseImageAltAndSize('diagram|180')).toEqual({ alt: 'diagram', width: 180 });
    expect(updateImageWidthInRaw(imgRaw, 0, 320)).toBe('![diagram|320](assets/img_1.png)');
  });

  it('detects wikilinks and extracts active [[ autocomplete queries', () => {
    expect(hasRichMarkdownSyntax('See [[Architecture]] for details')).toBe(true);
    expect(extractWikilinkQueryBeforeCursor('Link to [[Proj', 14)).toEqual({
      query: 'Proj',
      from: 8,
      to: 14,
    });
    expect(extractWikilinkQueryBeforeCursor('Done [[Proj]] next', 18)).toBeNull();
    expect(extractWikilinkQueryBeforeCursor('Multi [[line\nbreak', 18)).toBeNull();
  });

  it('indents and outdents 4 spaces cleanly across plain, list, and multi-line text', () => {
    const plain = applyIndent4('hello', 0, 0);
    expect(plain).toEqual({ nextText: '    hello', nextStart: 4, nextEnd: 4 });
    expect(applyOutdent4(plain.nextText, plain.nextStart, plain.nextEnd)).toEqual({
      nextText: 'hello',
      nextStart: 0,
      nextEnd: 0,
    });

    const list = applyIndent4('- Bullet item', 13, 13);
    expect(list).toEqual({ nextText: '    - Bullet item', nextStart: 17, nextEnd: 17 });
    expect(applyOutdent4(list.nextText, list.nextStart, list.nextEnd)).toEqual({
      nextText: '- Bullet item',
      nextStart: 13,
      nextEnd: 13,
    });

    const multi = applyIndent4('Alpha\nBeta', 1, 8);
    expect(multi).toEqual({ nextText: '    Alpha\n    Beta', nextStart: 5, nextEnd: 16 });
    expect(applyOutdent4(multi.nextText, multi.nextStart, multi.nextEnd)).toEqual({
      nextText: 'Alpha\nBeta',
      nextStart: 1,
      nextEnd: 8,
    });

    expect(computeMinimalTextDiff('Line 1\nLine 2\nLine 3', 'Line 1\n    Line 2\nLine 3')).toEqual({
      from: 7,
      to: 7,
      insert: '    ',
    });
    expect(computeMinimalTextDiff('Line 1\n    Line 2', 'Line 1\nLine 2')).toEqual({
      from: 7,
      to: 11,
      insert: '',
    });
  });

  it('keeps single-line wrapped cells at 24px default height and expands multi-line cells', () => {
    expect(estimateWrappedRowHeight('Short', 104, 12)).toBe(24);
    expect(estimateWrappedRowHeight('Line 1\nLine 2', 104, 12)).toBeGreaterThan(24);
  });
});
