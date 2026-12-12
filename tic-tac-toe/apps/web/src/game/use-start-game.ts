import { useState } from 'react';
import { useNavigate } from 'react-router';

import { errorCodeOf, gameApi, type ClientErrorCode } from '../api/http-client';
import { saveSeat } from '../session/seat-store';

/** Creates a room (this tab becomes X), remembers the seat, and opens the game page. */
export function useStartGame() {
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<ClientErrorCode | null>(null);

  async function start(): Promise<void> {
    setStarting(true);
    setError(null);
    try {
      const created = await gameApi.createGame();
      saveSeat(created.roomCode, { playerToken: created.playerToken, symbol: created.you.symbol });
      await navigate(`/game/${created.roomCode}`);
    } catch (caught) {
      setError(errorCodeOf(caught));
      setStarting(false);
    }
  }

  return { start, starting, error };
}
