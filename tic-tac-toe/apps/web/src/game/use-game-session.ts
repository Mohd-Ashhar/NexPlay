import { ErrorCode, SocketEvent, type ErrorCode as ErrorCodeType } from '@ttt/shared';
import { useEffect, useReducer, useRef, useState, type ActionDispatch } from 'react';

import { errorCodeOf, gameApi } from '../api/http-client';
import {
  createGameSocket,
  requestSync,
  sendMove,
  type GameConnectError,
  type GameSocket,
} from '../api/socket-client';
import { clearSeat, loadSeat, saveSeat } from '../session/seat-store';
import {
  canAttemptMove,
  canPlay,
  initialSessionState,
  sessionReducer,
  type SessionAction,
} from './session-reducer';

const ACK_TIMEOUT_MS = 5_000;
const HANDSHAKE_RETRY_MS = 3_000;

/** Handshake rejections meaning the stored seat is no longer valid for this room. */
const SEAT_REJECTIONS = new Set<ErrorCodeType>([
  ErrorCode.UNAUTHORIZED,
  ErrorCode.NOT_A_PLAYER,
  ErrorCode.VALIDATION_ERROR,
]);

type Dispatch = ActionDispatch<[action: SessionAction]>;

/** Takes the open seat via REST, then hands the new token to the socket effect. */
async function joinSeat(
  roomCode: string,
  token: string | null,
  dispatch: Dispatch,
  setToken: (token: string) => void,
): Promise<void> {
  dispatch({ type: 'join_started' });
  try {
    const result = await gameApi.joinGame(roomCode, token);
    saveSeat(roomCode, { playerToken: result.playerToken, symbol: result.you.symbol });
    setToken(result.playerToken);
    dispatch({ type: 'joined', game: result.game, seat: result.you.symbol });
  } catch (error) {
    dispatch({ type: 'join_failed', code: errorCodeOf(error) });
    // Refresh the read-only view so it shows why (e.g. someone else took the seat).
    await gameApi.getGame(roomCode, null).then(
      (snapshot) => {
        dispatch({ type: 'state_received', game: snapshot.game });
      },
      () => undefined,
    );
  }
}

/** Asks for the latest state after a lost acknowledgement. */
function resync(socket: GameSocket, dispatch: Dispatch): void {
  requestSync(socket, ACK_TIMEOUT_MS).then(
    (response) => {
      if (!response.ok) return;
      dispatch({ type: 'state_received', game: response.data.game });
      dispatch({ type: 'presence_received', presence: response.data.presence });
    },
    () => undefined, // still offline: the reconnect push will bring the state back
  );
}

/**
 * Everything the game page needs: the server's state, this tab's seat, the live connection, and
 * the two player actions (join, play). Moves are not shown optimistically: a mark appears when
 * the server has accepted it.
 */
export function useGameSession(roomCode: string, { autoJoin = false } = {}) {
  const [state, dispatch] = useReducer(sessionReducer, initialSessionState);
  const [token, setToken] = useState<string | null>(() => loadSeat(roomCode)?.playerToken ?? null);
  const socketRef = useRef<GameSocket | null>(null);

  // 1. Load the snapshot. With a stored token this is also how a page refresh recovers the seat.
  useEffect(() => {
    let cancelled = false;
    const stored = loadSeat(roomCode);

    gameApi.getGame(roomCode, stored?.playerToken ?? null).then(
      (snapshot) => {
        if (cancelled) return;
        if (stored && !snapshot.you) {
          // The stored seat no longer exists (e.g. the database was reset): forget it.
          clearSeat(roomCode);
          setToken(null);
        }
        const seat = snapshot.you?.symbol ?? null;
        dispatch({ type: 'loaded', game: snapshot.game, presence: snapshot.presence, seat });

        // Arriving from the home page's join form: take the open seat without a second click.
        if (autoJoin && !seat && snapshot.game.status === 'WAITING_FOR_PLAYER') {
          void joinSeat(roomCode, null, dispatch, setToken);
        }
      },
      (error: unknown) => {
        if (cancelled) return;
        const code = errorCodeOf(error);
        dispatch(
          code === ErrorCode.ROOM_NOT_FOUND ? { type: 'not_found' } : { type: 'load_failed', code },
        );
      },
    );

    return () => {
      cancelled = true;
    };
  }, [roomCode, autoJoin]);

  // 2. Live connection while this tab holds a seat.
  const seated = state.phase === 'playing';
  useEffect(() => {
    if (!seated || !token) return;

    const socket = createGameSocket({ roomCode, playerToken: token });
    socketRef.current = socket;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    socket.on('connect', () => {
      dispatch({ type: 'connection_changed', status: 'connected' });
    });
    socket.on('disconnect', () => {
      dispatch({ type: 'connection_changed', status: socket.active ? 'reconnecting' : 'offline' });
    });
    socket.on('connect_error', (error: GameConnectError) => {
      // Network trouble: Socket.IO keeps retrying on its own.
      if (socket.active) {
        dispatch({ type: 'connection_changed', status: 'reconnecting' });
        return;
      }
      // The server refused the handshake. Only a seat rejection invalidates the stored token.
      const code = error.data?.code ?? 'NETWORK_ERROR';
      if (code === ErrorCode.ROOM_NOT_FOUND) {
        dispatch({ type: 'not_found' });
      } else if (code !== 'NETWORK_ERROR' && SEAT_REJECTIONS.has(code)) {
        clearSeat(roomCode);
        setToken(null);
        dispatch({ type: 'seat_revoked', code });
      } else {
        dispatch({ type: 'connection_changed', status: 'reconnecting' });
        retryTimer = setTimeout(() => socket.connect(), HANDSHAKE_RETRY_MS);
      }
    });
    socket.on(SocketEvent.State, (game) => {
      dispatch({ type: 'state_received', game });
    });
    socket.on(SocketEvent.Presence, (presence) => {
      dispatch({ type: 'presence_received', presence });
    });
    socket.connect();

    return () => {
      clearTimeout(retryTimer);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [seated, token, roomCode]);

  function play(row: number, col: number): void {
    const socket = socketRef.current;
    const { game } = state;
    if (!socket || !game || !canAttemptMove(state)) return;

    dispatch({ type: 'move_submitted' });
    sendMove(socket, { row, col, expectedVersion: game.version }, ACK_TIMEOUT_MS).then(
      (response) => {
        dispatch(
          response.ok
            ? { type: 'move_accepted', game: response.data }
            : { type: 'move_rejected', code: response.error.code, game: response.error.game },
        );
      },
      () => {
        // No acknowledgement in time: the move may or may not have landed. Ask for the truth.
        dispatch({ type: 'move_rejected', code: 'NETWORK_ERROR' });
        resync(socket, dispatch);
      },
    );
  }

  function join(): void {
    if (state.joining) return;
    void joinSeat(roomCode, token, dispatch, setToken);
  }

  function dismissNotice(id: number): void {
    dispatch({ type: 'notice_dismissed', id });
  }

  return {
    state,
    canPlay: canPlay(state),
    canAttemptMove: canAttemptMove(state),
    play,
    join,
    dismissNotice,
  };
}
