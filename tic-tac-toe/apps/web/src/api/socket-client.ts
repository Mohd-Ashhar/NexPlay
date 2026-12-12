import {
  SocketEvent,
  type AckResponse,
  type ClientToServerEvents,
  type GameStateDto,
  type GameSyncDto,
  type MoveIntent,
  type ServerToClientEvents,
  type SocketConnectErrorData,
  type SocketHandshakeAuth,
} from '@ttt/shared';
import { io, type Socket } from 'socket.io-client';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type GameConnectError = Error & { data?: SocketConnectErrorData };

/**
 * Opens (lazily) a Socket.IO connection bound to one seat. Same origin: the Vite dev server and
 * nginx both proxy /socket.io to the backend. Reconnection is automatic with backoff; the server
 * pushes the authoritative state on every (re)connect, which is how the UI recovers.
 */
export function createGameSocket(auth: SocketHandshakeAuth): GameSocket {
  return io({ auth, autoConnect: false, reconnectionDelayMax: 5_000 });
}

/*
 * Acknowledged requests with a timeout. socket.io-client types `socket.emitWithAck(...)` from the
 * event map, but `socket.timeout(ms).emitWithAck(...)` degrades to Promise<any>. These wrappers
 * restore the contract types in one place. A timeout rejects the promise.
 */

export function sendMove(
  socket: GameSocket,
  intent: MoveIntent,
  timeoutMs: number,
): Promise<AckResponse<GameStateDto>> {
  return socket.timeout(timeoutMs).emitWithAck(SocketEvent.Move, intent) as Promise<
    AckResponse<GameStateDto>
  >;
}

export function requestSync(
  socket: GameSocket,
  timeoutMs: number,
): Promise<AckResponse<GameSyncDto>> {
  return socket.timeout(timeoutMs).emitWithAck(SocketEvent.Sync) as Promise<
    AckResponse<GameSyncDto>
  >;
}
