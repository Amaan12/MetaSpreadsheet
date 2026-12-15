export type BlockLine =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string; lineIndex: number; endLineIndex?: number }
  | { kind: 'checkbox'; checked: boolean; indent: number; text: string; lineIndex: number; endLineIndex?: number }
  | { kind: 'bullet'; indent: number; text: string; lineIndex: number; endLineIndex?: number }
  | { kind: 'numbered'; num: string; indent: number; text: string; lineIndex: number; endLineIndex?: number }
  | { kind: 'hr'; lineIndex: number; endLineIndex?: number }
  | { kind: 'blockquote'; text: string; lineIndex: number; endLineIndex?: number }
  | { kind: 'callout'; calloutType: string; title: string; bodyLines: string[]; lineIndex: number; endLineIndex?: number }
  | { kind: 'codeblock'; lang: string; code: string; lineIndex: number; endLineIndex?: number }
  | { kind: 'table'; headers: string[]; rows: string[][]; lineIndex: number; endLineIndex?: number }
  | { kind: 'image'; alt: string; src: string; lineIndex: number; endLineIndex?: number }
  | { kind: 'text'; text: string; lineIndex: number; endLineIndex?: number };

export function parseMarkdownLines(raw: string): BlockLine[] {
  const lines = raw.split(/\r?\n/);
  const blocks: BlockLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Fenced code block ```lang ... ```
    const codeOpen = /^```(.*)$/.exec(line.trim());
    if (codeOpen) {
      const lang = codeOpen[1].trim();
      const codeLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && !/^```\s*$/.test(lines[j].trim())) {
        codeLines.push(lines[j]);
        j++;
      }
      blocks.push({
        kind: 'codeblock',
        lang,
        code: codeLines.join('\n'),
        lineIndex: i,
        endLineIndex: Math.min(j, lines.length - 1),
      });
      i = j;
      continue;
    }

    // Markdown table | a | b | followed by | --- | --- |
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        rows.push(splitRow(lines[j]));
        j++;
      }
      blocks.push({ kind: 'table', headers, rows, lineIndex: i, endLineIndex: j - 1 });
      i = j - 1;
      continue;
    }

    // Obsidian Callout > [!note] Title
    const callout = /^>\s*\[!([a-zA-Z0-9_-]+)\]\s*(.*)$/.exec(line);
    if (callout) {
      const bodyLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && /^>\s?/.test(lines[j])) {
        bodyLines.push(lines[j].replace(/^>\s?/, ''));
        j++;
      }
      blocks.push({
        kind: 'callout',
        calloutType: callout[1].toLowerCase(),
        title: callout[2] || callout[1].toUpperCase(),
        bodyLines,
        lineIndex: i,
        endLineIndex: j - 1,
      });
      i = j - 1;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      blocks.push({ kind: 'hr', lineIndex: i });
      continue;
    }

    // Standalone image ![alt](src)
    const imgMatch = /^\s*!\[([^\]]*)\]\(([^)]+)\)\s*$/.exec(line);
    if (imgMatch) {
      blocks.push({
        kind: 'image',
        alt: imgMatch[1],
        src: imgMatch[2],
        lineIndex: i,
      });
      continue;
    }

    // Heading
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({
        kind: 'heading',
        level: heading[1].length as 1 | 2 | 3,
        text: heading[2],
        lineIndex: i,
      });
      continue;
    }

    // Checkbox
    const checkbox = /^(\s*)[-*]\s+\[([ xX])\]\s*(.*)$/.exec(line);
    if (checkbox) {
      blocks.push({
        kind: 'checkbox',
        indent: Math.floor(checkbox[1].length / 2),
        checked: checkbox[2].toLowerCase() === 'x',
        text: checkbox[3],
        lineIndex: i,
      });
      continue;
    }

    // Bullet
    const bullet = /^(\s*)[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      blocks.push({
        kind: 'bullet',
        indent: Math.floor(bullet[1].length / 2),
        text: bullet[2],
        lineIndex: i,
      });
      continue;
    }

    // Numbered list
    const numbered = /^(\s*)(\d+[.)])\s+(.*)$/.exec(line);
    if (numbered) {
      blocks.push({
        kind: 'numbered',
        indent: Math.floor(numbered[1].length / 2),
        num: numbered[2],
        text: numbered[3],
        lineIndex: i,
      });
      continue;
    }

    // Blockquote
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      blocks.push({
        kind: 'blockquote',
        text: quote[1],
        lineIndex: i,
      });
      continue;
    }

    blocks.push({ kind: 'text', text: line, lineIndex: i });
  }

  return blocks;
}

export function hasRichMarkdownSyntax(raw: string): boolean {
  if (raw.includes('\n')) return true;
  return /^#{1,3}\s|^\s*[-*]\s|^\s*\d+[.)]\s|^>\s|^```|\*\*|\*|~~|==|`|!\[|\[[^\]]+\]\(|\[\[[^\]]+\]\]|https?:\/\//.test(
    raw
  );
}

/**
 * Extracts an open `[[query` wikilink stub right before the cursor (no closing `]]` or newline).
 * Returns `{ query, from, to }` or `null`.
 */
export function extractWikilinkQueryBeforeCursor(
  text: string,
  cursorPos: number
): { query: string; from: number; to: number } | null {
  const before = text.slice(0, cursorPos);
  const lastOpen = before.lastIndexOf('[[');
  if (lastOpen === -1) return null;
  const fragment = before.slice(lastOpen + 2);
  if (fragment.includes(']]') || fragment.includes('\n') || fragment.includes('\r')) {
    return null;
  }
  return {
    query: fragment,
    from: lastOpen,
    to: cursorPos,
  };
}

export function toggleCheckboxInRaw(raw: string, targetLineIndex: number): string {
  const lines = raw.split(/\r?\n/);
  if (targetLineIndex < 0 || targetLineIndex >= lines.length) return raw;
  const line = lines[targetLineIndex];
  lines[targetLineIndex] = line.replace(/^(\s*[-*]\s+\[)([ xX])(\])/, (_, pre, mark, post) => {
    const next = mark.toLowerCase() === 'x' ? ' ' : 'x';
    return `${pre}${next}${post}`;
  });
  return lines.join('\n');
}

export function countCheckboxesInRaw(raw: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const line of raw.split(/\r?\n/)) {
    const m = /^\s*[-*]\s+\[([ xX])\]/.exec(line);
    if (m) {
      total++;
      if (m[1].toLowerCase() === 'x') done++;
    }
  }
  return { done, total };
}

export function parseImageAltAndSize(rawAlt: string): { alt: string; width?: number } {
  const pipeIdx = rawAlt.lastIndexOf('|');
  if (pipeIdx === -1) return { alt: rawAlt };
  const sizePart = rawAlt.slice(pipeIdx + 1).trim();
  const match = /^(\d+)(?:x\d+)?$/i.exec(sizePart);
  if (!match) return { alt: rawAlt };
  return {
    alt: rawAlt.slice(0, pipeIdx),
    width: Math.max(48, Math.min(800, parseInt(match[1], 10))),
  };
}

export function formatImageMarkdown(rawAlt: string, src: string, width: number): string {
  const { alt } = parseImageAltAndSize(rawAlt);
  return `![${alt || 'image'}|${Math.round(width)}](${src})`;
}

export function updateImageWidthInRaw(
  raw: string,
  lineIndex: number,
  newWidth: number
): string {
  const lines = raw.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return raw;
  const clamped = Math.max(48, Math.min(800, Math.round(newWidth)));
  lines[lineIndex] = lines[lineIndex].replace(
    /!\[([^\]]*)\]\(([^)]+)\)/,
    (_, rawAlt: string, src: string) => formatImageMarkdown(rawAlt, src, clamped)
  );
  return lines.join('\n');
}

export function estimateWrappedRowHeight(raw: string, colWidth: number, fontSize = 11): number {
  if (!raw) return 24;
  const approxCharsPerLine = Math.max(8, Math.floor((colWidth - 14) / (fontSize * 0.58)));
  const rawLines = raw.split(/\r?\n/);
  let visualLines = 0;
  let imageExtra = 0;
  let blockExtra = 0;
  for (const line of rawLines) {
    const imgM = /^\s*!\[([^\]]*)\]\([^)]+\)\s*$/.exec(line);
    if (imgM) {
      const { width } = parseImageAltAndSize(imgM[1]);
      imageExtra += width ? Math.min(180, Math.max(54, Math.round(width * 0.6))) : 64;
    } else {
      if (/^#{1,3}\s/.test(line) || /^>\s/.test(line)) {
        blockExtra += 4;
      }
      visualLines += Math.max(1, Math.ceil(line.length / approxCharsPerLine));
    }
  }
  const lineHeight = Math.ceil(fontSize * 1.35);
  const paddingV = visualLines <= 1 && imageExtra === 0 && blockExtra === 0 ? 6 : 10;
  const computed = paddingV + visualLines * lineHeight + imageExtra + blockExtra;
  return Math.max(24, Math.min(420, computed));
}

export function togglePrefixOnLines(
  text: string,
  selStart: number,
  selEnd: number,
  prefix: '- ' | '- [ ] ' | '1. '
): { nextText: string; nextStart: number; nextEnd: number } {
  const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
  const nextNl = text.indexOf('\n', selEnd);
  const lineEnd = nextNl === -1 ? text.length : nextNl;

  const slice = text.slice(lineStart, lineEnd);
  const lines = slice.split('\n');
  const allHave = lines.every((l) => {
    if (prefix === '- [ ] ') return /^\s*[-*]\s+\[[ xX]\]\s/.test(l);
    if (prefix === '1. ') return /^\s*\d+[.)]\s+/.test(l);
    return /^\s*[-*]\s+(?!\[[ xX]\])/.test(l);
  });

  let deltaStart = 0;
  let deltaTotal = 0;

  const updated = lines.map((line, idx) => {
    let nextLine = line;
    if (allHave) {
      if (prefix === '- [ ] ') {
        nextLine = line.replace(/^(\s*)[-*]\s+\[[ xX]\]\s?/, '$1');
      } else if (prefix === '1. ') {
        nextLine = line.replace(/^(\s*)\d+[.)]\s+/, '$1');
      } else {
        nextLine = line.replace(/^(\s*)[-*]\s+/, '$1');
      }
    } else {
      const indentMatch = /^(\s*)/.exec(line);
      const indent = indentMatch ? indentMatch[1] : '';
      // Strip any conflicting list prefix before applying the requested prefix
      const stripped = line
        .slice(indent.length)
        .replace(/^(?:[-*]\s+\[[ xX]\]\s?|[-*]\s+|\d+[.)]\s+)/, '');
      const appliedPrefix = prefix === '1. ' ? `${idx + 1}. ` : prefix;
      nextLine = `${indent}${appliedPrefix}${stripped}`;
    }
    const diff = nextLine.length - line.length;
    if (idx === 0) deltaStart = diff;
    deltaTotal += diff;
    return nextLine;
  });

  const nextText = text.slice(0, lineStart) + updated.join('\n') + text.slice(lineEnd);
  return {
    nextText,
    nextStart: Math.max(lineStart, selStart + deltaStart),
    nextEnd: Math.max(lineStart, selEnd + deltaTotal),
  };
}

export function wrapSelectionMarkdown(
  text: string,
  selStart: number,
  selEnd: number,
  wrapper: string
): { nextText: string; nextStart: number; nextEnd: number } {
  const before = text.slice(0, selStart);
  const selected = text.slice(selStart, selEnd);
  const after = text.slice(selEnd);
  const wLen = wrapper.length;

  if (before.endsWith(wrapper) && after.startsWith(wrapper)) {
    const nextText = before.slice(0, -wLen) + selected + after.slice(wLen);
    return {
      nextText,
      nextStart: selStart - wLen,
      nextEnd: selEnd - wLen,
    };
  }

  const nextText = `${before}${wrapper}${selected}${wrapper}${after}`;
  return {
    nextText,
    nextStart: selStart + wLen,
    nextEnd: selEnd + wLen,
  };
}

export function applySmartNewline(
  text: string,
  selStart: number,
  selEnd: number
): { nextText: string; nextCursor: number } {
  const before = text.slice(0, selStart);
  const after = text.slice(selEnd);
  const lineStart = before.lastIndexOf('\n') + 1;
  const currentLine = before.slice(lineStart);

  // Empty checkbox / bullet / numbered line -> exit list cleanly
  const emptyList = /^(\s*)(?:[-*]\s+\[[ xX]\]|[-*]|\d+[.)])\s*$/.exec(currentLine);
  if (emptyList) {
    const nextBefore = before.slice(0, lineStart);
    return { nextText: nextBefore + after, nextCursor: nextBefore.length };
  }

  const checkbox = /^(\s*)[-*]\s+\[[ xX]\]\s+/.exec(currentLine);
  if (checkbox) {
    const ins = `\n${checkbox[1]}- [ ] `;
    return { nextText: before + ins + after, nextCursor: before.length + ins.length };
  }

  const bullet = /^(\s*)([-*])\s+/.exec(currentLine);
  if (bullet) {
    const ins = `\n${bullet[1]}${bullet[2]} `;
    return { nextText: before + ins + after, nextCursor: before.length + ins.length };
  }

  const numbered = /^(\s*)(\d+)([.)])\s+/.exec(currentLine);
  if (numbered) {
    const nextNum = parseInt(numbered[2], 10) + 1;
    const ins = `\n${numbered[1]}${nextNum}${numbered[3]} `;
    return { nextText: before + ins + after, nextCursor: before.length + ins.length };
  }

  return { nextText: `${before}\n${after}`, nextCursor: before.length + 1 };
}

export function applyIndent4(
  text: string,
  selStart: number,
  selEnd: number
): { nextText: string; nextStart: number; nextEnd: number } {
  const indent = '    ';
  const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
  const nextNl = text.indexOf('\n', selEnd);
  const lineEnd = nextNl === -1 ? text.length : nextNl;
  const slice = text.slice(lineStart, lineEnd);
  const lines = slice.split('\n');
  const isMultiLine = lines.length > 1;
  const isList = /^\s*(?:[-*]|\d+[.)])\s/.test(lines[0]);

  if (isMultiLine || isList) {
    const updated = lines.map((l) => `${indent}${l}`).join('\n');
    return {
      nextText: text.slice(0, lineStart) + updated + text.slice(lineEnd),
      nextStart: selStart + 4,
      nextEnd: selStart === selEnd ? selStart + 4 : selEnd + 4 * lines.length,
    };
  }

  return {
    nextText: text.slice(0, selStart) + indent + text.slice(selEnd),
    nextStart: selStart + 4,
    nextEnd: selStart + 4,
  };
}

export function applyOutdent4(
  text: string,
  selStart: number,
  selEnd: number
): { nextText: string; nextStart: number; nextEnd: number } {
  const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
  const nextNl = text.indexOf('\n', selEnd);
  const lineEnd = nextNl === -1 ? text.length : nextNl;
  const slice = text.slice(lineStart, lineEnd);
  const lines = slice.split('\n');

  let firstRemoved = 0;
  let totalRemoved = 0;
  const updated = lines.map((l, idx) => {
    const match = /^(?: {1,4}|\t)/.exec(l);
    if (!match) return l;
    const len = match[0].length;
    if (idx === 0) firstRemoved = len;
    totalRemoved += len;
    return l.slice(len);
  });

  if (totalRemoved === 0) {
    return { nextText: text, nextStart: selStart, nextEnd: selEnd };
  }

  const nextStart = Math.max(lineStart, selStart - firstRemoved);
  const nextEnd =
    selStart === selEnd ? nextStart : Math.max(nextStart, selEnd - totalRemoved);
  return {
    nextText: text.slice(0, lineStart) + updated.join('\n') + text.slice(lineEnd),
    nextStart,
    nextEnd,
  };
}

/**
 * Computes the minimal single edit range between two document strings
 * so CodeMirror can mutate only the affected characters without tearing down scroll/DOM.
 */
export function computeMinimalTextDiff(
  prevText: string,
  nextText: string
): { from: number; to: number; insert: string } {
  let prefix = 0;
  const minLen = Math.min(prevText.length, nextText.length);
  while (prefix < minLen && prevText.charCodeAt(prefix) === nextText.charCodeAt(prefix)) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < prevText.length - prefix &&
    suffix < nextText.length - prefix &&
    prevText.charCodeAt(prevText.length - 1 - suffix) ===
      nextText.charCodeAt(nextText.length - 1 - suffix)
  ) {
    suffix++;
  }
  return {
    from: prefix,
    to: prevText.length - suffix,
    insert: nextText.slice(prefix, nextText.length - suffix),
  };
}
