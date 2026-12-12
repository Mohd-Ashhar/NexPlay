import type { ClientToServerEvents, ServerToClientEvents } from '@ttt/shared';
import type { Server, Socket } from 'socket.io';

import type { Seat } from '../services/game.service';

/** Per-connection state, set once by the handshake middleware. */
export interface SocketData {
  seat: Seat;
}

// The third type parameter (server-to-server events) is unused: there is a single instance.
export type GameServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
export type GameSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

/** Socket.IO room that every connection for one game joins. */
export function gameRoom(roomCode: string): string {
  return `game:${roomCode}`;
}
