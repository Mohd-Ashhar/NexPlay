import { useEffect, useEffectEvent } from 'react';

import type { Notice } from '../game/session-reducer';
import { messageFor } from '../lib/error-messages';

const AUTO_DISMISS_MS = 6_000;

/** A problem worth telling the player about (invalid move, lost connection). Dismisses itself. */
export function NoticeBanner({
  notice,
  onDismiss,
}: {
  notice: Notice;
  onDismiss: (id: number) => void;
}) {
  // The timer restarts only for a new notice, not whenever the parent re-renders with a new
  // callback (presence and state updates re-render the page constantly during play).
  const dismissCurrent = useEffectEvent(() => {
    onDismiss(notice.id);
  });
  useEffect(() => {
    const timer = setTimeout(dismissCurrent, AUTO_DISMISS_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notice.id]);

  return (
    <div
      role="alert"
      className="border-alert text-chalk flex items-start justify-between gap-4 rounded-lg border-2 px-4 py-3"
    >
      <p>{messageFor(notice.code)}</p>
      <button
        type="button"
        onClick={() => {
          onDismiss(notice.id);
        }}
        className="text-chalk-dim hover:text-chalk shrink-0 text-sm font-bold underline-offset-4 hover:underline"
      >
        Dismiss
      </button>
    </div>
  );
}
