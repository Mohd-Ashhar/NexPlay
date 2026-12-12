import { useEffect, useState } from 'react';

import { Button } from './Button';

/**
 * The room code and a shareable link. The code is set in Recursive's monospaced voice because
 * people read it aloud and type it character by character. The link is also shown in a read-only
 * field so it can be copied by hand where the clipboard API is unavailable.
 */
export function InviteLink({ roomCode }: { roomCode: string }) {
  const url = `${window.location.origin}/game/${roomCode}`;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, 2_500);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard blocked or unavailable: the field below remains for manual copying.
    }
  }

  return (
    <section aria-labelledby="invite-heading" className="bg-board-raised rounded-lg p-4">
      <h2 id="invite-heading" className="font-bold">
        Invite a friend
      </h2>
      <p className="text-chalk-dim mt-1 text-sm">
        Room code <span className="type-code text-chalk text-base tracking-widest">{roomCode}</span>
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="invite-url" className="sr-only">
          Invite link
        </label>
        <input
          id="invite-url"
          readOnly
          value={url}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
          className="border-chalk/30 text-chalk-dim min-h-12 min-w-0 flex-1 rounded-md border bg-transparent px-3 text-sm"
        />
        <Button variant="secondary" onClick={() => void copy()} aria-live="polite">
          {copied ? 'Link copied' : 'Copy invite link'}
        </Button>
      </div>
    </section>
  );
}
