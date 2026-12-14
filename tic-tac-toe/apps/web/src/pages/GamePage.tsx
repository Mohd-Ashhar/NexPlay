import { isTerminalStatus, roomCodeSchema } from '@ttt/shared';
import { useLocation, useParams } from 'react-router';

import { Board } from '../components/Board';
import { Button } from '../components/Button';
import { ConnectionStatus } from '../components/ConnectionStatus';
import { InviteLink } from '../components/InviteLink';
import { NoticeBanner } from '../components/NoticeBanner';
import { SeatList } from '../components/SeatList';
import { StatusBanner } from '../components/StatusBanner';
import { statusFor, type StatusText } from '../game/status';
import { useGameSession } from '../game/use-game-session';
import { useStartGame } from '../game/use-start-game';
import { messageFor } from '../lib/error-messages';
import { NotFoundContent } from './NotFoundPage';

/** `/game/:roomCode`. Each room gets a fresh component instance (keyed), so no state leaks. */
export function GamePage() {
  const { roomCode = '' } = useParams();
  const parsed = roomCodeSchema.safeParse(roomCode);
  if (!parsed.success) return <RoomNotFound roomCode={roomCode} />;
  return <GameRoom key={parsed.data} roomCode={parsed.data} />;
}

function RoomNotFound({ roomCode }: { roomCode: string }) {
  return (
    <NotFoundContent
      title={`No game with code ${roomCode.toUpperCase()}`}
      detail="Check the code with the person who sent it, or start a new game."
    />
  );
}

function GameRoom({ roomCode }: { roomCode: string }) {
  const location = useLocation();
  const autoJoin = (location.state as { autoJoin?: boolean } | null)?.autoJoin === true;
  const { state, canPlay, canAttemptMove, play, join, dismissNotice } = useGameSession(roomCode, {
    autoJoin,
  });
  const newGame = useStartGame();
  const { phase, game, seat } = state;

  if (phase === 'not_found') return <RoomNotFound roomCode={roomCode} />;

  if (phase === 'loading' || (phase !== 'failed' && !game)) {
    return (
      <p role="status" className="text-chalk-dim pt-8 text-lg">
        Loading game {roomCode}…
      </p>
    );
  }

  if (phase === 'failed' || !game) {
    return (
      <div className="pt-8">
        <h1 className="type-chalk text-4xl font-extrabold">This game didn&apos;t load</h1>
        <p className="text-chalk-dim mt-3 text-lg">
          {messageFor(state.notice?.code ?? 'NETWORK_ERROR')}
        </p>
        <Button
          className="mt-8"
          onClick={() => {
            window.location.reload();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  const status: StatusText =
    phase === 'join_prompt'
      ? {
          headline: 'Join this game',
          detail: "X is waiting for an opponent. You'll play as O.",
          tone: 'O',
        }
      : phase === 'unavailable' && !isTerminalStatus(game.status)
        ? {
            headline: 'This game is full',
            detail: 'Two players are already in this room. Start your own game instead.',
            tone: null,
          }
        : statusFor(game, seat, state.presence);

  const waitingForOpponent = phase === 'playing' && game.status === 'WAITING_FOR_PLAYER';
  const offerNewGame = isTerminalStatus(game.status) || phase === 'unavailable';

  return (
    <div className="flex flex-col gap-6 pt-2">
      <div className="flex min-h-6 items-center justify-between gap-4">
        <p className="text-chalk-dim text-sm">
          Room <span className="type-code text-chalk text-base tracking-widest">{roomCode}</span>
        </p>
        {seat ? <ConnectionStatus status={state.connection} /> : null}
      </div>

      <StatusBanner status={status} />

      {state.notice ? <NoticeBanner notice={state.notice} onDismiss={dismissNotice} /> : null}

      {waitingForOpponent ? <InviteLink roomCode={roomCode} /> : null}

      {phase === 'join_prompt' ? (
        <Button onClick={join} disabled={state.joining} className="self-start">
          {state.joining ? 'Joining…' : 'Join as O'}
        </Button>
      ) : null}

      <Board
        board={game.board}
        winningLine={game.winningLine}
        winner={game.winner}
        interactive={canPlay}
        acceptsInput={canAttemptMove}
        busy={state.pendingMove}
        previewSymbol={seat}
        onPlay={play}
      />

      <SeatList game={game} presence={state.presence} seat={seat} />

      {offerNewGame ? (
        <div>
          <Button onClick={() => void newGame.start()} disabled={newGame.starting}>
            {newGame.starting ? 'Starting game…' : 'Start a new game'}
          </Button>
          {newGame.error ? (
            <p role="alert" className="text-alert mt-3">
              {messageFor(newGame.error)}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
