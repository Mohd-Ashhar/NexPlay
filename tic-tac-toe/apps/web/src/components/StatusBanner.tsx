import type { StatusText } from '../game/status';

const TONE = { X: 'text-x', O: 'text-o', neutral: 'text-chalk' } as const;

/**
 * Whose turn it is, or how the game ended: the most important information on the page, so it
 * sits above the board in the casual chalk voice. Announced politely to screen readers.
 */
export function StatusBanner({ status }: { status: StatusText }) {
  return (
    <div aria-live="polite" aria-atomic="true">
      <h1
        className={`type-chalk text-4xl leading-tight font-extrabold sm:text-5xl ${TONE[status.tone ?? 'neutral']}`}
      >
        {status.headline}
      </h1>
      <p className="text-chalk-dim mt-2 text-lg">{status.detail}</p>
    </div>
  );
}
