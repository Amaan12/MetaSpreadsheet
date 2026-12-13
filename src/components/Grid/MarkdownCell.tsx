import React, { useEffect, useRef, useState } from 'react';
import { Info, Lightbulb, AlertTriangle } from 'lucide-react';
import { parseImageAltAndSize, parseMarkdownLines } from '../../utils/markdown';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface MarkdownCellProps {
  raw: string;
  onToggleCheckbox: (lineIndex: number) => void;
  onResizeImage?: (lineIndex: number, newWidth: number) => void;
  fullSizeImages?: boolean;
}

const VaultImage: React.FC<{
  src: string;
  alt: string;
  fullSize?: boolean;
  onResizeWidth?: (newWidth: number) => void;
}> = ({ src, alt, fullSize, onResizeWidth }) => {
  const resolveAssetUrl = useWorkbookStore((s) => s.resolveAssetUrl);
  const setLightboxSrc = useWorkbookStore((s) => s.setLightboxSrc);
  const imgRef = useRef<HTMLImageElement>(null);
  const { alt: cleanAlt, width: parsedWidth } = parseImageAltAndSize(alt);
  const [liveWidth, setLiveWidth] = useState<number | undefined>(parsedWidth);
  const [resolved, setResolved] = useState<string | null>(
    src.startsWith('assets/') ? null : src
  );

  useEffect(() => {
    setLiveWidth(parsedWidth);
  }, [parsedWidth]);

  useEffect(() => {
    let active = true;
    if (!src.startsWith('assets/')) {
      setResolved(src);
      return;
    }
    void resolveAssetUrl(src).then((url) => {
      if (active) setResolved(url);
    });
    return () => {
      active = false;
    };
  }, [src, resolveAssetUrl]);

  if (!resolved) {
    return (
      <span className="inline-block rounded bg-black/5 px-1.5 py-0.5 text-[10px] opacity-70">
        Loading image…
      </span>
    );
  }

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const initialW = imgRef.current?.getBoundingClientRect().width || liveWidth || 120;
    let latestW = initialW;

    const onMove = (ev: MouseEvent) => {
      latestW = Math.max(48, Math.min(600, Math.round(initialW + (ev.clientX - startX))));
      setLiveWidth(latestW);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (onResizeWidth && Math.round(latestW) !== Math.round(initialW)) {
        onResizeWidth(latestW);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      className="group/img relative my-0.5 inline-block max-w-full"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <img
        ref={imgRef}
        src={resolved}
        alt={cleanAlt || 'note attachment'}
        onClick={(e) => {
          e.stopPropagation();
          setLightboxSrc(resolved);
        }}
        className="block cursor-zoom-in rounded border object-contain transition-transform hover:brightness-95"
        style={{
          width: liveWidth ? `${liveWidth}px` : undefined,
          maxHeight: liveWidth ? undefined : fullSize ? '260px' : '84px',
          maxWidth: '100%',
          height: 'auto',
          borderColor: 'var(--border-subtle)',
        }}
      />
      {onResizeWidth && (
        <div
          onMouseDown={startResize}
          onClick={(e) => e.stopPropagation()}
          title="Drag to resize image"
          className="absolute bottom-1 right-1 h-2.5 w-2.5 cursor-nwse-resize rounded-sm border border-white opacity-0 shadow-sm transition-opacity group-hover/img:opacity-100"
          style={{ backgroundColor: 'var(--border-selection)' }}
        />
      )}
    </div>
  );
};

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const pattern =
    /(!\[[^\]]*\]\([^)]+\)|\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|==[^=]+==|`[^`]+`|https?:\/\/[^\s<>)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];

    if (token.startsWith('[[')) {
      const m = /^\[\[([^\]]+)\]\]$/.exec(token);
      if (m) {
        const inner = m[1];
        const targetTitle = inner.split('|')[0].trim();
        const label = inner.includes('|') ? inner.split('|').slice(1).join('|').trim() : targetTitle;
        parts.push(
          <button
            key={key++}
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              useWorkbookStore.getState().followBacklink(targetTitle);
            }}
            title={`Jump to [[${targetTitle}]] (Ctrl+Z returns)`}
            className="inline cursor-pointer rounded px-0.5 font-medium underline decoration-dotted underline-offset-2 transition-colors hover:opacity-85"
            style={{
              color: 'var(--text-accent)',
              backgroundColor: 'var(--bg-badge)',
            }}
          >
            {label}
          </button>
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('![')) {
      const m = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      if (m) {
        parts.push(<VaultImage key={key++} alt={m[1]} src={m[2]} />);
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (m) {
        parts.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="underline"
            style={{ color: 'var(--text-accent)' }}
          >
            {m[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      parts.push(
        <a
          key={key++}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="underline"
          style={{ color: 'var(--text-accent)' }}
        >
          {token}
        </a>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      parts.push(
        <del key={key++} className="opacity-65">
          {token.slice(2, -2)}
        </del>
      );
    } else if (token.startsWith('==') && token.endsWith('==')) {
      parts.push(
        <mark
          key={key++}
          className="rounded px-0.5"
          style={{ backgroundColor: 'rgba(251, 188, 4, 0.32)', color: 'inherit' }}
        >
          {token.slice(2, -2)}
        </mark>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded px-1 py-[1px] font-mono text-[0.88em]"
          style={{ backgroundColor: 'var(--bg-code)' }}
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export const MarkdownCell: React.FC<MarkdownCellProps> = ({
  raw,
  onToggleCheckbox,
  onResizeImage,
  fullSizeImages = false,
}) => {
  const blocks = parseMarkdownLines(raw);

  return (
    <div className="flex flex-col gap-[2px] leading-[1.4]">
      {blocks.map((block) => {
        switch (block.kind) {
          case 'heading': {
            const cls =
              block.level === 1
                ? 'font-bold text-[1.12em]'
                : block.level === 2
                  ? 'font-semibold text-[1.04em]'
                  : 'font-semibold';
            return (
              <div key={block.lineIndex} className={cls}>
                {renderInline(block.text)}
              </div>
            );
          }

          case 'checkbox':
            return (
              <div
                key={block.lineIndex}
                className="flex items-start gap-1.5"
                style={{ paddingLeft: `${block.indent * 10}px` }}
              >
                <input
                  type="checkbox"
                  checked={block.checked}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => onToggleCheckbox(block.lineIndex)}
                  className="mt-[3px] h-3 w-3 shrink-0 cursor-pointer accent-[#0b57d0]"
                />
                <span className={block.checked ? 'line-through opacity-55' : ''}>
                  {renderInline(block.text)}
                </span>
              </div>
            );

          case 'bullet':
            return (
              <div
                key={block.lineIndex}
                className="flex items-start gap-1.5"
                style={{ paddingLeft: `${block.indent * 10}px` }}
              >
                <span className="mt-[1px] select-none text-[1.45em] leading-[0.8] opacity-80">
                  •
                </span>
                <span>{renderInline(block.text)}</span>
              </div>
            );

          case 'numbered':
            return (
              <div
                key={block.lineIndex}
                className="flex items-start gap-1"
                style={{ paddingLeft: `${block.indent * 10}px` }}
              >
                <span className="shrink-0 select-none opacity-70">{block.num}</span>
                <span>{renderInline(block.text)}</span>
              </div>
            );

          case 'hr':
            return (
              <hr
                key={block.lineIndex}
                className="my-1 border-0 border-t"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            );

          case 'blockquote':
            return (
              <div
                key={block.lineIndex}
                className="border-l-2 pl-2 italic opacity-85"
                style={{ borderColor: 'var(--border-selection)' }}
              >
                {renderInline(block.text)}
              </div>
            );

          case 'callout': {
            const isWarn = block.calloutType === 'warning' || block.calloutType === 'caution';
            const isTip = block.calloutType === 'tip';
            const accent = isWarn ? '#ea8600' : isTip ? '#137333' : 'var(--border-selection)';
            const bg = isWarn
              ? 'rgba(251, 188, 4, 0.12)'
              : isTip
                ? 'rgba(15, 157, 88, 0.1)'
                : 'var(--bg-badge)';
            return (
              <div
                key={block.lineIndex}
                className="my-0.5 rounded border-l-2 px-2 py-1"
                style={{ borderColor: accent, backgroundColor: bg }}
              >
                <div className="flex items-center gap-1 font-semibold" style={{ color: accent }}>
                  {isWarn ? (
                    <AlertTriangle size={11} />
                  ) : isTip ? (
                    <Lightbulb size={11} />
                  ) : (
                    <Info size={11} />
                  )}
                  <span>{block.title}</span>
                </div>
                {block.bodyLines.map((b, bi) => (
                  <div key={bi} className="mt-0.5">
                    {renderInline(b)}
                  </div>
                ))}
              </div>
            );
          }

          case 'codeblock':
            return (
              <pre
                key={block.lineIndex}
                className="my-0.5 overflow-x-auto rounded px-2 py-1 font-mono text-[0.86em]"
                style={{ backgroundColor: 'var(--bg-code)' }}
              >
                <code>{block.code}</code>
              </pre>
            );

          case 'table':
            return (
              <table
                key={block.lineIndex}
                className="my-0.5 border-collapse text-[0.9em]"
              >
                <thead>
                  <tr>
                    {block.headers.map((h, hi) => (
                      <th
                        key={hi}
                        className="border px-1.5 py-0.5 text-left font-semibold"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-header)',
                        }}
                      >
                        {renderInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((c, ci) => (
                        <td
                          key={ci}
                          className="border px-1.5 py-0.5"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          {renderInline(c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );

          case 'image':
            return (
              <VaultImage
                key={block.lineIndex}
                alt={block.alt}
                src={block.src}
                fullSize={fullSizeImages}
                onResizeWidth={
                  onResizeImage ? (w) => onResizeImage(block.lineIndex, w) : undefined
                }
              />
            );

          default:
            return (
              <div key={block.lineIndex} className="min-h-[1em]">
                {block.text ? renderInline(block.text) : '\u00A0'}
              </div>
            );
        }
      })}
    </div>
  );
};
