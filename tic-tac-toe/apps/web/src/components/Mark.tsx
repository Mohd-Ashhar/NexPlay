import type { PlayerSymbol } from '@ttt/shared';
import type { CSSProperties } from 'react';

/**
 * An X or O drawn as chalk strokes. With `animate`, the strokes draw themselves (used when the
 * server confirms a move). Paths use pathLength={1} so the CSS dash animation fits any shape.
 */
interface MarkProps {
  symbol: PlayerSymbol;
  animate?: boolean;
  /** Delay before drawing starts, e.g. to sequence several marks. */
  delayMs?: number;
  className?: string;
}

const strokeStyle = (delayMs: number): CSSProperties =>
  ({ '--draw-delay': `${delayMs}ms` }) as CSSProperties;

export function Mark({ symbol, animate = false, delayMs = 0, className = '' }: MarkProps) {
  const stroke = animate ? 'chalk-stroke' : undefined;
  const colour = symbol === 'X' ? 'text-x' : 'text-o';

  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`${colour} ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={9}
      strokeLinecap="round"
      filter="url(#chalk-texture)"
    >
      {symbol === 'X' ? (
        <>
          <path
            d="M25 23 Q51 49 76 78"
            pathLength={1}
            className={stroke}
            style={strokeStyle(delayMs)}
          />
          <path
            d="M76 24 Q50 51 24 77"
            pathLength={1}
            className={stroke}
            style={strokeStyle(delayMs + 150)}
          />
        </>
      ) : (
        <path
          d="M52 21 C71 21 80 35 79 51 C78 69 64 80 48 79 C31 78 21 65 22 49 C23 33 35 22 55 24"
          pathLength={1}
          className={stroke}
          style={strokeStyle(delayMs)}
        />
      )}
    </svg>
  );
}

/**
 * Shared SVG filter that roughens stroke edges like chalk on slate. Rendered once per page;
 * marks reference it by id.
 */
export function ChalkTextureFilter() {
  return (
    <svg width="0" height="0" aria-hidden="true" className="absolute">
      <filter id="chalk-texture">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="2.2" />
      </filter>
    </svg>
  );
}
