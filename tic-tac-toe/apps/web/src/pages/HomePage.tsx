import { roomCodeSchema } from '@ttt/shared';
import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '../components/Button';
import { HeroBoard } from '../components/HeroBoard';
import { useStartGame } from '../game/use-start-game';
import { messageFor } from '../lib/error-messages';

export function HomePage() {
  const navigate = useNavigate();
  const { start, starting, error } = useStartGame();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  function joinWithCode(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = roomCodeSchema.safeParse(code);
    if (!parsed.success) {
      setCodeError('Room codes are 6 letters and numbers, like K7MP2Q.');
      return;
    }
    // The player asked to join, so the game page takes the open seat without a second click.
    void navigate(`/game/${parsed.data}`, { state: { autoJoin: true } });
  }

  return (
    <div className="pt-4 sm:pt-8">
      <HeroBoard />

      <h1 className="type-chalk mt-8 text-6xl leading-none font-extrabold sm:text-7xl">
        Tic Tac Toe
      </h1>
      <p className="text-chalk-dim mt-4 max-w-[36ch] text-lg">
        Play a friend in real time. Start a game, send them the link, and take turns from your own
        screens.
      </p>

      <div className="mt-8">
        <Button onClick={() => void start()} disabled={starting}>
          {starting ? 'Starting game…' : 'Start a new game'}
        </Button>
        {error ? (
          <p role="alert" className="text-alert mt-3">
            {messageFor(error)}
          </p>
        ) : null}
      </div>

      <form onSubmit={joinWithCode} noValidate className="border-chalk/15 mt-12 border-t pt-8">
        <label htmlFor="room-code" className="text-lg font-bold">
          Have a room code?
        </label>
        <p id="room-code-hint" className="text-chalk-dim mt-1">
          Enter the 6 characters your friend sent you.
        </p>
        <div className="mt-4 flex gap-2">
          <input
            id="room-code"
            value={code}
            onChange={(event) => {
              setCode(event.target.value.toUpperCase());
              setCodeError(null);
            }}
            maxLength={6}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="K7MP2Q"
            aria-invalid={codeError !== null}
            aria-describedby={codeError ? 'room-code-hint room-code-error' : 'room-code-hint'}
            className="type-code bg-board-raised placeholder:text-chalk-dim/50 focus:border-chalk min-h-12 w-full min-w-0 rounded-md border-2 border-transparent px-4 text-xl tracking-[0.3em] uppercase"
          />
          <Button variant="secondary" type="submit" className="shrink-0">
            Join game
          </Button>
        </div>
        {codeError ? (
          <p id="room-code-error" role="alert" className="text-alert mt-2">
            {codeError}
          </p>
        ) : null}
      </form>
    </div>
  );
}
