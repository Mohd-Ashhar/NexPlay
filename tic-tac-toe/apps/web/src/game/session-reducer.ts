import type { GameStateDto, PlayerSymbol, PresenceDto } from '@ttt/shared';

import type { ClientErrorCode } from '../api/http-client';

/**
 * Client state for one game page, as a pure reducer.
 *
 * The client never computes game facts. Server snapshots replace local state wholesale; the only
 * client-side logic is ordering (ignore a snapshot older than the one held) and UI bookkeeping
 * such as "a move is awaiting its acknowledgement".
 */

export type Phase =
  | 'loading'
  /** No game exists for the code. */
  | 'not_found'
  /** The game is waiting for a second player and this tab has no seat. */
  | 'join_prompt'
  /** The game is full or finished and this tab has no seat: read-only view. */
  | 'unavailable'
  /** This tab holds a seat. */
  | 'playing'
  /** The snapshot could not be loaded (e.g. the server is down). */
  | 'failed';

export type ConnectionStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting';

export interface Notice {
  id: number;
  code: ClientErrorCode;
}

export interface SessionState {
  phase: Phase;
  game: GameStateDto | null;
  presence: PresenceDto;
  /** The seat this tab holds, if any. */
  seat: PlayerSymbol | null;
  connection: ConnectionStatus;
  pendingMove: boolean;
  joining: boolean;
  notice: Notice | null;
  /** Monotonic counter so repeated identical errors still re-announce. */
  noticeCount: number;
}

export type SessionAction =
  | { type: 'loaded'; game: GameStateDto; presence: PresenceDto; seat: PlayerSymbol | null }
  | { type: 'not_found' }
  | { type: 'load_failed'; code: ClientErrorCode }
  | { type: 'state_received'; game: GameStateDto }
  | { type: 'presence_received'; presence: PresenceDto }
  | { type: 'connection_changed'; status: ConnectionStatus }
  | { type: 'join_started' }
  | { type: 'joined'; game: GameStateDto; seat: PlayerSymbol }
  | { type: 'join_failed'; code: ClientErrorCode }
  | { type: 'move_submitted' }
  | { type: 'move_accepted'; game: GameStateDto }
  | { type: 'move_rejected'; code: ClientErrorCode; game?: GameStateDto | undefined }
  | { type: 'seat_revoked'; code: ClientErrorCode }
  | { type: 'notice_dismissed'; id: number };

export const initialSessionState: SessionState = {
  phase: 'loading',
  game: null,
  presence: { X: false, O: false },
  seat: null,
  connection: 'offline',
  pendingMove: false,
  joining: false,
  notice: null,
  noticeCount: 0,
};

/** Keeps the newest snapshot: equal versions are accepted (they are identical by definition). */
function newest(current: GameStateDto | null, incoming: GameStateDto): GameStateDto {
  return current && incoming.version < current.version ? current : incoming;
}

/** What a tab without a seat can do with this game. */
function phaseWithoutSeat(game: GameStateDto): Phase {
  return game.status === 'WAITING_FOR_PLAYER' ? 'join_prompt' : 'unavailable';
}

function withNotice(state: SessionState, code: ClientErrorCode): SessionState {
  const id = state.noticeCount + 1;
  return { ...state, notice: { id, code }, noticeCount: id };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'loaded':
      return {
        ...state,
        game: newest(state.game, action.game),
        presence: action.presence,
        seat: action.seat,
        phase: action.seat ? 'playing' : phaseWithoutSeat(action.game),
        connection: action.seat ? 'connecting' : 'offline',
      };

    case 'not_found':
      return { ...state, phase: 'not_found', connection: 'offline' };

    case 'load_failed':
      return withNotice({ ...state, phase: 'failed' }, action.code);

    case 'state_received': {
      const game = newest(state.game, action.game);
      // A tab without a seat follows the game too (e.g. the room fills up while it watches).
      const phase = state.seat || state.phase === 'loading' ? state.phase : phaseWithoutSeat(game);
      return { ...state, game, phase };
    }

    case 'presence_received':
      return { ...state, presence: action.presence };

    case 'connection_changed':
      return { ...state, connection: action.status };

    case 'join_started':
      return { ...state, joining: true, notice: null };

    case 'joined':
      return {
        ...state,
        joining: false,
        seat: action.seat,
        phase: 'playing',
        connection: 'connecting',
        game: newest(state.game, action.game),
      };

    case 'join_failed':
      return withNotice({ ...state, joining: false }, action.code);

    case 'move_submitted':
      return { ...state, pendingMove: true, notice: null };

    case 'move_accepted':
      return { ...state, pendingMove: false, game: newest(state.game, action.game) };

    case 'move_rejected':
      return withNotice(
        {
          ...state,
          pendingMove: false,
          game: action.game ? newest(state.game, action.game) : state.game,
        },
        action.code,
      );

    case 'seat_revoked': {
      const base = { ...state, seat: null, connection: 'offline' as const, pendingMove: false };
      return withNotice(
        { ...base, phase: state.game ? phaseWithoutSeat(state.game) : 'failed' },
        action.code,
      );
    }

    case 'notice_dismissed':
      return state.notice?.id === action.id ? { ...state, notice: null } : state;
  }
}

/** True when this tab may place a mark right now. A UX gate only: the server re-checks all of it. */
/**
 * True when a click on the board is sent to the server: this tab holds a seat, is connected, has no
 * move awaiting an answer, and the game is in progress. Whether the move is legal (whose turn it is,
 * whether the cell is free) is decided by the server, which answers with an error the UI shows.
 */
export function canAttemptMove(state: SessionState): boolean {
  const { game, seat } = state;
  return (
    state.phase === 'playing' &&
    state.connection === 'connected' &&
    !state.pendingMove &&
    seat !== null &&
    game !== null &&
    game.status === 'IN_PROGRESS'
  );
}

/** True only when this seat may place a mark right now; used to highlight playable cells. */
export function canPlay(state: SessionState): boolean {
  const { game, seat } = state;
  return (
    state.phase === 'playing' &&
    state.connection === 'connected' &&
    !state.pendingMove &&
    game !== null &&
    game.status === 'IN_PROGRESS' &&
    game.currentTurn === seat
  );
}
