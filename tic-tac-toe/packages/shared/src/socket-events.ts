import type { ApiError, ErrorCode } from './errors';
import type { GameStateDto, GameSyncDto, PresenceDto } from './game';
import type { MoveIntent, SocketAuth } from './schemas';

/**
 * Socket.IO contract.
 *
 * Naming convention: `<domain>:<verb>` for client commands, `<domain>:<noun>` for server pushes.
 *
 * A connection is bound to exactly one seat at handshake time (`auth: { roomCode, playerToken }`).
 * The server, not the client, decides which room a socket joins, so payloads never carry a room ID.
 */
export const SocketEvent = {
  /** Client → server: submit a move intent. Acknowledged with the new state or an error. */
  Move: 'game:move',
  /** Client → server: request the latest state and presence (e.g. after an ack timeout). */
  Sync: 'game:sync',
  /** Server → room: full, versioned game state after every persisted change and on (re)connect. */
  State: 'game:state',
  /** Server → room: ephemeral seat presence whenever a seat goes online or offline. */
  Presence: 'game:presence',
} as const;

export type SocketEventName = (typeof SocketEvent)[keyof typeof SocketEvent];

/** Every acknowledgement is either a success with data or a structured error. */
export type AckResponse<T> = { ok: true; data: T } | { ok: false; error: ApiError };
export type AckCallback<T> = (response: AckResponse<T>) => void;

export interface ClientToServerEvents {
  [SocketEvent.Move]: (intent: MoveIntent, ack: AckCallback<GameStateDto>) => void;
  [SocketEvent.Sync]: (ack: AckCallback<GameSyncDto>) => void;
}

export interface ServerToClientEvents {
  [SocketEvent.State]: (game: GameStateDto) => void;
  [SocketEvent.Presence]: (presence: PresenceDto) => void;
}

/** Shape of `socket.handshake.auth` sent by the client. */
export type SocketHandshakeAuth = SocketAuth;

/**
 * Attached as `err.data` when the server rejects a handshake; the client receives it through the
 * `connect_error` event.
 */
export interface SocketConnectErrorData {
  code: ErrorCode;
  message: string;
}
