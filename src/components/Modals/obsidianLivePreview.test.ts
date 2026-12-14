import { describe, expect, it } from 'vitest';
import { parseStandaloneImageLine } from './obsidianLivePreview';

describe('parseStandaloneImageLine', () => {
  it('parses standard markdown images with optional width', () => {
    expect(parseStandaloneImageLine('![image](assets/img_1.png)')).toEqual({
      alt: 'image',
      src: 'assets/img_1.png',
    });
    expect(parseStandaloneImageLine('  ![diagram|320](https://example.com/a.png)  ')).toEqual({
      alt: 'diagram|320',
      src: 'https://example.com/a.png',
    });
  });

  it('parses Obsidian wikilink image embeds (![[image.png]] and ![[file|width]])', () => {
    expect(parseStandaloneImageLine('![[image.png]]')).toEqual({
      alt: '',
      src: 'assets/image.png',
      wikiTarget: 'image.png',
    });
    expect(parseStandaloneImageLine('![[assets/pic.png|280]]')).toEqual({
      alt: 'image|280',
      src: 'assets/pic.png',
      wikiTarget: 'assets/pic.png',
    });
  });

  it('returns null for normal text or regular wikilinks', () => {
    expect(parseStandaloneImageLine('[[Roadmap]]')).toBeNull();
    expect(parseStandaloneImageLine('See ![[image.png]] inline')).toBeNull();
  });
});
