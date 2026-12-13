import React, { useEffect, useRef } from 'react';
import type { MorphTransitionState } from '../../types/sheet';

interface MorphTransitionLayerProps {
  transition: MorphTransitionState | null;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onComplete: () => void;
}

export const MorphTransitionLayer: React.FC<MorphTransitionLayerProps> = ({
  transition,
  containerRef,
  onComplete,
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!transition || !overlayRef.current || !containerRef.current) return;

    const targetBox = containerRef.current.getBoundingClientRect();
    const cellRect = transition.rect;

    const dx = cellRect.left - targetBox.left;
    const dy = cellRect.top - targetBox.top;
    const sx = Math.max(0.05, cellRect.width / Math.max(1, targetBox.width));
    const sy = Math.max(0.03, cellRect.height / Math.max(1, targetBox.height));

    const el = overlayRef.current;

    const fromTransform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
    const toTransform = 'translate(0px, 0px) scale(1, 1)';

    const anim = el.animate(
      transition.direction === 'in'
        ? [
            {
              transform: fromTransform,
              borderRadius: '10px',
              opacity: 0.96,
              boxShadow: 'var(--shadow-morph)',
            },
            {
              transform: toTransform,
              borderRadius: '0px',
              opacity: 0,
              boxShadow: 'none',
            },
          ]
        : [
            {
              transform: toTransform,
              borderRadius: '0px',
              opacity: 0.85,
              boxShadow: 'none',
            },
            {
              transform: fromTransform,
              borderRadius: '10px',
              opacity: 0.15,
              boxShadow: 'var(--shadow-morph)',
            },
          ],
      {
        duration: transition.direction === 'in' ? 310 : 250,
        easing:
          transition.direction === 'in'
            ? 'cubic-bezier(0.22, 1, 0.36, 1)'
            : 'cubic-bezier(0.4, 0, 0.2, 1)',
        fill: 'forwards',
      }
    );

    anim.onfinish = () => {
      onComplete();
    };

    return () => {
      anim.cancel();
    };
  }, [transition, containerRef, onComplete]);

  if (!transition) return null;

  return (
    <div
      ref={overlayRef}
      className="pointer-events-none absolute inset-0 z-40 origin-top-left border-2"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-selection)',
      }}
    />
  );
};
