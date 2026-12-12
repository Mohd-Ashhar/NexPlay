import type { ConnectionStatus as Status } from '../game/session-reducer';

const LABELS: Record<Status, string> = {
  connected: 'Connected',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
};

/** This tab's live connection. Moves are only possible while connected. */
export function ConnectionStatus({ status }: { status: Status }) {
  return (
    <p role="status" className="text-chalk-dim flex items-center gap-2 text-sm">
      <span
        aria-hidden="true"
        className={`inline-block h-2.5 w-2.5 rounded-full ${
          status === 'connected'
            ? 'bg-chalk'
            : status === 'offline'
              ? 'bg-alert'
              : 'border-chalk border-2 motion-safe:animate-pulse'
        }`}
      />
      {LABELS[status]}
    </p>
  );
}
