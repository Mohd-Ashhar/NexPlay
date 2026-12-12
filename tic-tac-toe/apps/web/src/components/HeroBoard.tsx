import type { CSSProperties } from 'react';

import { Mark } from './Mark';

const GRID_LINES = [
  'M34 5 Q33.2 50 34.4 95',
  'M66.4 4.5 Q67.3 51 66 95.5',
  'M5 33.8 Q50 32.8 95 34.3',
  'M4.5 66.3 Q51 67.2 95.5 65.9',
];

/**
 * The home page's single orchestrated moment: a grid is chalked up, then the opening moves of a
 * game. Purely decorative (hidden from assistive technology); static with reduced motion.
 */
export function HeroBoard() {
  return (
    <div aria-hidden="true" className="relative aspect-square w-44 sm:w-52">
      <svg
        viewBox="0 0 100 100"
        className="text-chalk/85 absolute inset-0 h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        filter="url(#chalk-texture)"
      >
        {GRID_LINES.map((d, index) => (
          <path
            key={d}
            d={d}
            pathLength={1}
            className="chalk-stroke"
            style={
              { '--draw-delay': `${index * 130}ms`, '--draw-duration': '380ms' } as CSSProperties
            }
          />
        ))}
      </svg>
      <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
        <Mark symbol="X" animate delayMs={750} className="h-full w-full p-[6%]" />
        <span />
        <Mark symbol="X" animate delayMs={1450} className="h-full w-full p-[6%]" />
        <span />
        <Mark symbol="O" animate delayMs={1100} className="h-full w-full p-[6%]" />
      </div>
    </div>
  );
}
