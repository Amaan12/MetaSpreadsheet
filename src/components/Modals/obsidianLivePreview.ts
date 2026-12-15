import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import { RangeSetBuilder } from '@codemirror/state';
import {
  computeMinimalTextDiff,
  formatImageMarkdown,
  parseImageAltAndSize,
} from '../../utils/markdown';

/**
 * Applies a pure text transform using only the minimal diff range and preserves
 * the editor's current scroll position whenever the cursor is already visible.
 */
export function applyCodeMirrorDocTransform(
  view: EditorView,
  fn: (t: string, s: number, e: number) => { nextText: string; nextStart: number; nextEnd: number }
): boolean {
  const sel = view.state.selection.main;
  const docStr = view.state.doc.toString();
  const { nextText, nextStart, nextEnd } = fn(docStr, sel.from, sel.to);
  if (nextText === docStr && nextStart === sel.from && nextEnd === sel.to) {
    return true;
  }

  const scroller = view.scrollDOM;
  const prevScrollTop = scroller.scrollTop;
  const prevScrollLeft = scroller.scrollLeft;
  const scrollerRect = scroller.getBoundingClientRect();
  const headCoords = view.coordsAtPos(sel.head);
  const wasCursorVisible = Boolean(
    headCoords && headCoords.bottom >= scrollerRect.top && headCoords.top <= scrollerRect.bottom
  );

  const change = computeMinimalTextDiff(docStr, nextText);
  view.dispatch({
    changes: change,
    selection: { anchor: nextStart, head: nextEnd },
    scrollIntoView: !wasCursorVisible,
  });

  if (wasCursorVisible) {
    requestAnimationFrame(() => {
      if (scroller.scrollTop !== prevScrollTop) scroller.scrollTop = prevScrollTop;
      if (scroller.scrollLeft !== prevScrollLeft) scroller.scrollLeft = prevScrollLeft;
    });
  }
  return true;
}

class BulletWidget extends WidgetType {
  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.textContent = '•';
    span.className = 'cm-obs-bullet';
    return span;
  }
}

class CheckboxWidget extends WidgetType {
  constructor(
    private readonly checked: boolean,
    private readonly markPos: number
  ) {
    super();
  }

  eq(other: CheckboxWidget): boolean {
    return other.checked === this.checked && other.markPos === this.markPos;
  }

  toDOM(view: EditorView): HTMLElement {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = this.checked;
    input.className = 'cm-obs-checkbox';
    input.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    input.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextChar = this.checked ? ' ' : 'x';
      view.dispatch({
        changes: { from: this.markPos, to: this.markPos + 1, insert: nextChar },
      });
    });
    return input;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

class HrWidget extends WidgetType {
  toDOM(): HTMLElement {
    const hr = document.createElement('div');
    hr.className = 'cm-obs-hr';
    return hr;
  }
}

export interface ParsedStandaloneImage {
  alt: string;
  src: string;
  wikiTarget?: string;
}

export function parseStandaloneImageLine(text: string): ParsedStandaloneImage | null {
  const md = /^\s*!\[([^\]]*)\]\(([^)]+)\)\s*$/.exec(text);
  if (md) {
    return { alt: md[1], src: md[2] };
  }
  const wiki = /^\s*!\[\[([^\]]+)\]\]\s*$/.exec(text);
  if (wiki) {
    const parts = wiki[1].split('|');
    const target = (parts[0] || '').trim();
    if (!target) return null;
    const widthCandidate = parts[1]?.trim();
    const alt = widthCandidate && /^\d+$/.test(widthCandidate) ? `image|${widthCandidate}` : '';
    const src = /^(https?:|data:|blob:|assets\/)/i.test(target) ? target : `assets/${target}`;
    return { alt, src, wikiTarget: target };
  }
  return null;
}

class ImageWidget extends WidgetType {
  constructor(
    private readonly alt: string,
    private readonly src: string,
    private readonly from: number,
    private readonly to: number,
    private readonly resolveAssetUrl: (path: string) => Promise<string | null>,
    private readonly onOpenLightbox: (url: string) => void,
    private readonly inlineBelow = false,
    private readonly wikiTarget?: string
  ) {
    super();
  }

  eq(other: ImageWidget): boolean {
    return (
      other.src === this.src &&
      other.alt === this.alt &&
      other.from === this.from &&
      other.to === this.to &&
      other.inlineBelow === this.inlineBelow &&
      other.wikiTarget === this.wikiTarget
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = this.inlineBelow ? 'cm-obs-img-wrap cm-obs-img-wrap-block' : 'cm-obs-img-wrap';
    const img = document.createElement('img');
    const { alt: cleanAlt, width } = parseImageAltAndSize(this.alt);
    img.alt = cleanAlt || 'note image';
    img.className = 'cm-obs-img';
    if (width) {
      img.style.width = `${width}px`;
      img.style.maxHeight = 'none';
    }

    const notifyMeasure = () => {
      view.requestMeasure();
    };
    img.addEventListener('load', notifyMeasure);

    if (this.src.startsWith('assets/')) {
      void this.resolveAssetUrl(this.src).then((url) => {
        if (url) {
          img.src = url;
          if (img.complete) notifyMeasure();
        }
      });
    } else {
      img.src = this.src;
      if (img.complete) {
        requestAnimationFrame(notifyMeasure);
      }
    }

    img.addEventListener('mousedown', (e) => e.stopPropagation());
    img.addEventListener('click', (e) => {
      e.stopPropagation();
      if (img.src) this.onOpenLightbox(img.src);
    });

    const handle = document.createElement('div');
    handle.className = 'cm-obs-img-resize';
    handle.title = 'Drag to resize image';
    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startW = img.getBoundingClientRect().width || width || 140;
      let latestW = startW;

      const onMove = (ev: MouseEvent) => {
        latestW = Math.max(48, Math.min(720, Math.round(startW + (ev.clientX - startX))));
        img.style.width = `${latestW}px`;
        img.style.maxHeight = 'none';
        view.requestMeasure();
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (Math.round(latestW) !== Math.round(startW)) {
          const replacement = this.wikiTarget
            ? `![[${this.wikiTarget}|${Math.round(latestW)}]]`
            : formatImageMarkdown(this.alt, this.src, latestW);
          view.dispatch({
            changes: { from: this.from, to: this.to, insert: replacement },
          });
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    wrap.appendChild(img);
    wrap.appendChild(handle);
    return wrap;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

export function createObsidianLivePreview(options: {
  resolveAssetUrl: (path: string) => Promise<string | null>;
  onOpenLightbox: (url: string) => void;
}) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = this.buildDecorations(view);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = this.buildDecorations(update.view);
        }
      }

      buildDecorations(view: EditorView): DecorationSet {
        const doc = view.state.doc;
        if (doc.sliceString(0, 1) === '=') {
          return Decoration.none;
        }
        const items: Array<{ from: number; to: number; deco: Decoration }> = [];
        const selection = view.state.selection.ranges;

        const isLineActive = (from: number, to: number) =>
          selection.some((r) => r.from <= to && r.to >= from);

        const seenLines = new Set<number>();

        for (const { from, to } of view.visibleRanges) {
          let lineNum = doc.lineAt(from).number;
          const endLineNum = doc.lineAt(to).number;

          while (lineNum <= endLineNum) {
            if (!seenLines.has(lineNum)) {
              seenLines.add(lineNum);
              const line = doc.line(lineNum);
              const text = line.text;
              const active = isLineActive(line.from, line.to);

              // Heading line styling (always styled, markers hidden when inactive)
              const heading = /^(#{1,3})\s+/.exec(text);
              if (heading) {
                const lvl = heading[1].length;
                items.push({
                  from: line.from,
                  to: line.from,
                  deco: Decoration.line({ class: `cm-obs-h${lvl}` }),
                });
                if (!active) {
                  items.push({
                    from: line.from,
                    to: line.from + heading[0].length,
                    deco: Decoration.replace({}),
                  });
                }
              }

              // Horizontal rule
              if (!active && /^\s*(?:---|\*\*\*|___)\s*$/.test(text)) {
                items.push({
                  from: line.from,
                  to: line.to,
                  deco: Decoration.replace({ widget: new HrWidget() }),
                });
                lineNum++;
                continue;
              }

              // Standalone Image (![alt](src) or ![[image.png]])
              // When cursor is off the line (!active), hide markdown syntax;
              // when cursor is on the line (active), keep markdown visible AND render image below it so it still contributes height.
              const imgMatch = parseStandaloneImageLine(text);
              if (imgMatch) {
                if (!active) {
                  items.push({
                    from: line.from,
                    to: line.to,
                    deco: Decoration.replace({
                      widget: new ImageWidget(
                        imgMatch.alt,
                        imgMatch.src,
                        line.from,
                        line.to,
                        options.resolveAssetUrl,
                        options.onOpenLightbox,
                        false,
                        imgMatch.wikiTarget
                      ),
                    }),
                  });
                } else {
                  items.push({
                    from: line.to,
                    to: line.to,
                    deco: Decoration.widget({
                      widget: new ImageWidget(
                        imgMatch.alt,
                        imgMatch.src,
                        line.from,
                        line.to,
                        options.resolveAssetUrl,
                        options.onOpenLightbox,
                        true,
                        imgMatch.wikiTarget
                      ),
                      side: 1,
                    }),
                  });
                }
                lineNum++;
                continue;
              }

              // Style leading indentation with monospace width so 4 spaces read as a true 4-space tab stop
              const leadingWs = /^( +)/.exec(text);
              if (leadingWs) {
                items.push({
                  from: line.from,
                  to: line.from + leadingWs[1].length,
                  deco: Decoration.mark({ class: 'cm-obs-indent' }),
                });
              }

              // Task checkbox (- [ ] or - [x])
              const task = /^(\s*)([-*]\s+\[)([ xX])(\]\s?)/.exec(text);
              if (task) {
                const checked = task[3].toLowerCase() === 'x';
                if (checked) {
                  items.push({
                    from: line.from,
                    to: line.from,
                    deco: Decoration.line({ class: 'cm-obs-task-done' }),
                  });
                }
                if (!active) {
                  const prefixStart = line.from + task[1].length;
                  const markPos = prefixStart + task[2].length;
                  const prefixEnd = line.from + task[0].length;
                  items.push({
                    from: prefixStart,
                    to: prefixEnd,
                    deco: Decoration.replace({ widget: new CheckboxWidget(checked, markPos) }),
                  });
                }
              } else {
                // Bullet (- or *)
                const bullet = /^(\s*)([-*]\s+)/.exec(text);
                if (bullet && !active) {
                  const bStart = line.from + bullet[1].length;
                  const bEnd = line.from + bullet[0].length;
                  items.push({
                    from: bStart,
                    to: bEnd,
                    deco: Decoration.replace({ widget: new BulletWidget() }),
                  });
                }
              }

              // Callout or Blockquote
              const callout = /^>\s*\[!([a-zA-Z0-9_-]+)\]\s*/.exec(text);
              const quote = /^>\s?/.exec(text);
              if (callout) {
                items.push({
                  from: line.from,
                  to: line.from,
                  deco: Decoration.line({ class: 'cm-obs-callout' }),
                });
                if (!active) {
                  items.push({
                    from: line.from,
                    to: line.from + 2,
                    deco: Decoration.replace({}),
                  });
                }
              } else if (quote) {
                items.push({
                  from: line.from,
                  to: line.from,
                  deco: Decoration.line({ class: 'cm-obs-quote' }),
                });
                if (!active) {
                  items.push({
                    from: line.from,
                    to: line.from + quote[0].length,
                    deco: Decoration.replace({}),
                  });
                }
              }

              // Always render clickable [[wikilinks]] unless the cursor is actively inside that link's brackets
              const sel = view.state.selection.main;
              const wikiRegex = /\[\[([^\]]+)\]\]/g;
              let wm: RegExpExecArray | null;
              while ((wm = wikiRegex.exec(text)) !== null) {
                if (wm.index > 0 && text[wm.index - 1] === '!') continue;
                const full = wm[0];
                const inner = wm[1];
                const mFrom = line.from + wm.index;
                const mTo = mFrom + full.length;
                const cursorInsideLink = sel.from > mFrom && sel.to < mTo;
                if (cursorInsideLink) continue;

                const pipeIdx = inner.indexOf('|');
                const targetTitle = (pipeIdx !== -1 ? inner.slice(0, pipeIdx) : inner).trim();
                if (!targetTitle) continue;
                const markDeco = Decoration.mark({
                  class: 'cm-obs-wikilink',
                  attributes: {
                    'data-wikilink': targetTitle,
                    title: `Click to open [[${targetTitle}]] (Ctrl+Z returns)`,
                  },
                });
                items.push({ from: mFrom, to: mFrom + 2, deco: Decoration.replace({}) });
                if (pipeIdx !== -1) {
                  items.push({
                    from: mFrom + 2,
                    to: mFrom + 2 + pipeIdx + 1,
                    deco: Decoration.replace({}),
                  });
                  items.push({
                    from: mFrom + 2 + pipeIdx + 1,
                    to: mTo - 2,
                    deco: markDeco,
                  });
                } else {
                  items.push({
                    from: mFrom + 2,
                    to: mTo - 2,
                    deco: markDeco,
                  });
                }
                items.push({ from: mTo - 2, to: mTo, deco: Decoration.replace({}) });
              }

              // Inline formatting (**bold**, *italic*, ~~strike~~, ==highlight==, `code`, [link](url))
              if (!active) {
                const inlineRegex =
                  /(\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|==[^=]+==|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
                let m: RegExpExecArray | null;
                while ((m = inlineRegex.exec(text)) !== null) {
                  const full = m[0];
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + full.length;

                  if (full.startsWith('**') && full.endsWith('**')) {
                    items.push({ from: mFrom, to: mFrom + 2, deco: Decoration.replace({}) });
                    items.push({
                      from: mFrom + 2,
                      to: mTo - 2,
                      deco: Decoration.mark({ class: 'cm-obs-bold' }),
                    });
                    items.push({ from: mTo - 2, to: mTo, deco: Decoration.replace({}) });
                  } else if (full.startsWith('*') && full.endsWith('*')) {
                    items.push({ from: mFrom, to: mFrom + 1, deco: Decoration.replace({}) });
                    items.push({
                      from: mFrom + 1,
                      to: mTo - 1,
                      deco: Decoration.mark({ class: 'cm-obs-italic' }),
                    });
                    items.push({ from: mTo - 1, to: mTo, deco: Decoration.replace({}) });
                  } else if (full.startsWith('~~') && full.endsWith('~~')) {
                    items.push({ from: mFrom, to: mFrom + 2, deco: Decoration.replace({}) });
                    items.push({
                      from: mFrom + 2,
                      to: mTo - 2,
                      deco: Decoration.mark({ class: 'cm-obs-strike' }),
                    });
                    items.push({ from: mTo - 2, to: mTo, deco: Decoration.replace({}) });
                  } else if (full.startsWith('==') && full.endsWith('==')) {
                    items.push({ from: mFrom, to: mFrom + 2, deco: Decoration.replace({}) });
                    items.push({
                      from: mFrom + 2,
                      to: mTo - 2,
                      deco: Decoration.mark({ class: 'cm-obs-highlight' }),
                    });
                    items.push({ from: mTo - 2, to: mTo, deco: Decoration.replace({}) });
                  } else if (full.startsWith('`') && full.endsWith('`')) {
                    items.push({ from: mFrom, to: mFrom + 1, deco: Decoration.replace({}) });
                    items.push({
                      from: mFrom + 1,
                      to: mTo - 1,
                      deco: Decoration.mark({ class: 'cm-obs-code' }),
                    });
                    items.push({ from: mTo - 1, to: mTo, deco: Decoration.replace({}) });
                  } else if (full.startsWith('[')) {
                    const lm = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(full);
                    if (lm) {
                      items.push({ from: mFrom, to: mFrom + 1, deco: Decoration.replace({}) });
                      items.push({
                        from: mFrom + 1,
                        to: mFrom + 1 + lm[1].length,
                        deco: Decoration.mark({ class: 'cm-obs-link' }),
                      });
                      items.push({
                        from: mFrom + 1 + lm[1].length,
                        to: mTo,
                        deco: Decoration.replace({}),
                      });
                    }
                  }
                }
              }
            }
            lineNum++;
          }
        }

        // RangeSetBuilder requires sorted by from ascending, then to ascending
        items.sort((a, b) => (a.from !== b.from ? a.from - b.from : a.to - b.to));
        const builder = new RangeSetBuilder<Decoration>();
        let lastPos = 0;
        for (const it of items) {
          if (it.from < lastPos && it.to > it.from) continue; // skip overlapping replace
          builder.add(it.from, it.to, it.deco);
          if (it.to > it.from) lastPos = it.to;
        }
        return builder.finish();
      }
    },
    {
      decorations: (v) => v.decorations,
    }
  );
}

const sharedObsidianThemeRules = {
  '&': {
    height: '100%',
    width: '100%',
    backgroundColor: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    fontFamily: 'inherit',
    fontWeight: '400',
    fontStyle: 'normal',
    textDecoration: 'none',
  },
  '.cm-content': {
    padding: '0',
    caretColor: 'var(--border-selection)',
    tabSize: '4',
  },
  '.cm-obs-indent': {
    fontFamily: "'JetBrains Mono', 'Inconsolata', monospace",
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-line': {
    padding: '0',
  },
  '.cm-obs-h1': {
    fontSize: '1.18em',
    fontWeight: '700',
    lineHeight: '1.35',
  },
  '.cm-obs-h2': {
    fontSize: '1.08em',
    fontWeight: '600',
    lineHeight: '1.38',
  },
  '.cm-obs-h3': {
    fontSize: '1.02em',
    fontWeight: '600',
  },
  '.cm-obs-bold': {
    fontWeight: '700',
  },
  '.cm-obs-italic': {
    fontStyle: 'italic',
  },
  '.cm-obs-strike': {
    textDecoration: 'line-through',
    opacity: '0.65',
  },
  '.cm-obs-highlight': {
    backgroundColor: 'rgba(251, 188, 4, 0.34)',
    borderRadius: '3px',
    padding: '0 2px',
  },
  '.cm-obs-code': {
    fontFamily: "'JetBrains Mono', 'Inconsolata', monospace",
    fontSize: '0.9em',
    backgroundColor: 'var(--bg-code)',
    borderRadius: '3px',
    padding: '0 3px',
  },
  '.cm-obs-link': {
    color: 'var(--text-accent)',
    textDecoration: 'underline',
  },
  '.cm-obs-wikilink': {
    color: 'var(--text-accent)',
    backgroundColor: 'var(--bg-badge)',
    borderRadius: '3px',
    padding: '0 2px',
    textDecoration: 'underline dotted',
    fontWeight: '500',
    cursor: 'pointer',
  },
  '.cm-obs-bullet': {
    color: 'var(--text-primary)',
    opacity: '0.82',
    fontSize: '1.45em',
    lineHeight: '0.8',
    display: 'inline-block',
    verticalAlign: '-0.06em',
    marginRight: '5px',
    fontWeight: '700',
  },
  '.cm-obs-checkbox': {
    verticalAlign: 'middle',
    marginRight: '4px',
    width: '12px',
    height: '12px',
    accentColor: 'var(--border-selection)',
    cursor: 'pointer',
  },
  '.cm-obs-task-done': {
    textDecoration: 'line-through',
    opacity: '0.6',
  },
  '.cm-obs-quote': {
    borderLeft: '2px solid var(--border-selection)',
    paddingLeft: '8px',
    fontStyle: 'italic',
    color: 'var(--text-secondary)',
  },
  '.cm-obs-callout': {
    borderLeft: '2px solid var(--sheets-green)',
    backgroundColor: 'var(--bg-badge)',
    paddingLeft: '6px',
    borderRadius: '3px',
  },
  '.cm-obs-hr': {
    borderTop: '1px solid var(--border-subtle)',
    margin: '6px 0',
    height: '1px',
  },
  '.cm-obs-img-wrap': {
    margin: '4px 0',
    position: 'relative',
    display: 'inline-block',
    maxWidth: '100%',
  },
  '.cm-obs-img-wrap-block': {
    display: 'block',
    width: 'fit-content',
  },
  '.cm-obs-img-wrap:hover .cm-obs-img-resize': {
    opacity: '1',
  },
  '.cm-obs-img': {
    maxHeight: '220px',
    maxWidth: '100%',
    height: 'auto',
    borderRadius: '6px',
    border: '1px solid var(--border-subtle)',
    cursor: 'zoom-in',
    display: 'block',
  },
  '.cm-obs-img-resize': {
    position: 'absolute',
    right: '4px',
    bottom: '4px',
    width: '10px',
    height: '10px',
    borderRadius: '2px',
    border: '1px solid #fff',
    backgroundColor: 'var(--border-selection)',
    cursor: 'nwse-resize',
    opacity: '0',
    transition: 'opacity 120ms ease',
    boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
  },
};

export const miniCellEditorTheme = EditorView.theme({
  ...sharedObsidianThemeRules,
  '&': {
    ...sharedObsidianThemeRules['&'],
    fontSize: '12px',
  },
  '.cm-scroller': {
    overflow: 'auto',
    overscrollBehavior: 'none',
    padding: '4px 6px',
    fontFamily: 'inherit',
  },
  '.cm-content': {
    ...sharedObsidianThemeRules['.cm-content'],
    lineHeight: '1.42',
  },
});

export const fullNoteEditorTheme = EditorView.theme({
  ...sharedObsidianThemeRules,
  '&': {
    ...sharedObsidianThemeRules['&'],
    fontSize: '14px',
  },
  '.cm-scroller': {
    overflow: 'auto',
    overscrollBehavior: 'none',
    padding: '16px 24px 32px',
    fontFamily: 'inherit',
  },
  '.cm-content': {
    ...sharedObsidianThemeRules['.cm-content'],
    lineHeight: '1.65',
  },
  '.cm-obs-img': {
    ...sharedObsidianThemeRules['.cm-obs-img'],
    maxHeight: '460px',
  },
});
