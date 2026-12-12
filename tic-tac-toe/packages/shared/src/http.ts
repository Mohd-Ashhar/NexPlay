import type { GameStateDto, PresenceDto, SeatDto } from './game';

/**
 * REST contract. REST is used for session establishment (create, join) and for loading a snapshot,
 * because these happen before a real-time connection exists and benefit from plain HTTP semantics.
 * Moves and live updates travel over Socket.IO (see socket-events.ts).
 */
export const API_BASE_PATH = '/api';

export const ApiRoutes = {
  /** POST: create a game; the caller is seated as X. */
  createGame: () => `${API_BASE_PATH}/games`,
  /** POST: take the O seat (idempotent for a caller already seated in this game). */
  joinGame: (roomCode: string) => `${API_BASE_PATH}/games/${encodeURIComponent(roomCode)}/join`,
  /** GET: public snapshot, plus the caller's seat when a valid Bearer token is supplied. */
  getGame: (roomCode: string) => `${API_BASE_PATH}/games/${encodeURIComponent(roomCode)}`,
  /** GET: liveness + database connectivity. */
  health: () => `${API_BASE_PATH}/health`,
} as const;

/**
 * Returned by create (201) and join (200). `playerToken` is the seat credential: the client keeps it
 * and presents it as `Authorization: Bearer <token>` (REST) or in the Socket.IO handshake `auth`.
 */
export interface SeatGrantResponse {
  roomCode: string;
  playerToken: string;
  you: SeatDto;
  game: GameStateDto;
}

export type CreateGameResponse = SeatGrantResponse;
export type JoinGameResponse = SeatGrantResponse;

export interface GetGameResponse {
  game: GameStateDto;
  presence: PresenceDto;
  /** The caller's seat, or null when no valid token for this game was presented. */
  you: SeatDto | null;
}

/** 200 with `ok` when the server and its database are reachable; 503 with `unavailable` otherwise. */
export interface HealthResponse {
  status: 'ok' | 'unavailable';
}
