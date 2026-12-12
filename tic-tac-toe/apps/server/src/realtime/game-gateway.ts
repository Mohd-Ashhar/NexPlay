import {
  moveIntentSchema,
  socketAuthSchema,
  SocketEvent,
  type AckCallback,
  type ApiError,
  type GameStateDto,
  type GameSyncDto,
  type SocketConnectErrorData,
} from '@ttt/shared';
import { Server, type ExtendedError } from 'socket.io';

import type { Logger } from '../lib/logger';
import { toApiError } from '../services/errors';
import type { GameService } from '../services/game.service';
import type { PresenceTracker } from './presence-tracker';
import { gameRoom, type GameServer, type GameSocket } from './types';

/**
 * Real-time adapter (Socket.IO).
 *
 * Connection model: each socket is bound to exactly one seat at handshake time
 * (`auth: { roomCode, playerToken }`). Authentication and authorisation happen once, the server,
 * not the client, decides which room the socket joins, and move payloads never carry a room ID or
 * a symbol.
 *
 * Event flow:
 *   handshake ok  -> join room, mark seat online, push `game:state` + `game:presence` to the socket
 *   `game:move`   -> validate, GameService.makeMove, ack; the service publishes `game:state` to the room
 *   `game:sync`   -> ack with the latest state and presence (client fallback after an ack timeout)
 *   disconnect    -> mark seat offline if it was the seat's last socket; broadcast `game:presence`
 *
 * Recovery: the state push on every (re)connect *is* the recovery mechanism. It works after a page
 * refresh, a dropped connection or a full server restart, because the authoritative state and the
 * token hashes live in PostgreSQL, not in server memory.
 */

/** Moves are tiny; anything larger than this is not a legitimate client and is disconnected. */
const MAX_MESSAGE_BYTES = 8 * 1024;

export interface GatewayDeps {
  gameService: GameService;
  presence: PresenceTracker;
  logger: Logger;
}

/**
 * Creates the Socket.IO server *unattached*: the composition root attaches it to the HTTP server
 * once the Express app exists. This breaks the construction cycle
 * (http server -> app -> service -> publisher -> io -> http server).
 */
export function createSocketServer(allowedOrigins: readonly string[]): GameServer {
  return new Server({
    serveClient: false,
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    // Same-origin by default. Cross-site WebSocket hijacking is not possible regardless: the seat
    // token travels in the handshake payload, never in an ambient cookie.
    cors: allowedOrigins.length > 0 ? { origin: [...allowedOrigins] } : undefined,
  });
}

export function registerGameGateway(io: GameServer, deps: GatewayDeps): void {
  const { gameService, presence, logger } = deps;

  /** Converts any error to the public shape, logging internal ones in full. */
  function publicError(error: unknown, context: Record<string, unknown>): ApiError {
    const { apiError, isInternal } = toApiError(error);
    if (isInternal) logger.error('Socket handler failed', { ...context, error });
    return apiError;
  }

  // --- Handshake: authenticate once, bind the seat to the connection --------------------------
  io.use((socket, next) => {
    const authenticate = async () => {
      const { roomCode, playerToken } = socketAuthSchema.parse(socket.handshake.auth);
      socket.data.seat = await gameService.authenticate(roomCode, playerToken);
    };

    authenticate().then(
      () => {
        next();
      },
      (error: unknown) => {
        const apiError = publicError(error, { stage: 'handshake' });
        const connectError: ExtendedError = new Error(apiError.message);
        connectError.data = {
          code: apiError.code,
          message: apiError.message,
        } satisfies SocketConnectErrorData;
        next(connectError);
      },
    );
  });

  // --- Connection lifecycle ------------------------------------------------------------------
  io.on('connection', (socket: GameSocket) => {
    const { seat } = socket.data;
    const room = gameRoom(seat.roomCode);
    const context = { roomCode: seat.roomCode, symbol: seat.symbol, socketId: socket.id };

    void socket.join(room);
    logger.debug('socket_connected', context);

    if (presence.connect(seat.gameId, seat.symbol, socket.id)) {
      socket.to(room).emit(SocketEvent.Presence, presence.presenceOf(seat.gameId));
    }

    // Recovery: every (re)connection starts from the authoritative state.
    gameService.getSync(seat).then(
      ({ game, presence: current }) => {
        socket.emit(SocketEvent.State, game);
        socket.emit(SocketEvent.Presence, current);
      },
      (error: unknown) => {
        // The client can still recover with `game:sync`.
        logger.error('Initial state push failed', { ...context, error });
      },
    );

    socket.on(SocketEvent.Move, (payload: unknown, ack: unknown) => {
      if (typeof ack !== 'function') {
        logger.debug('Ignoring game:move without acknowledgement callback', context);
        return;
      }
      const reply = ack as AckCallback<GameStateDto>;

      const move = async () => {
        const intent = moveIntentSchema.parse(payload);
        return gameService.makeMove(seat, intent);
      };

      move().then(
        (game) => {
          reply({ ok: true, data: game });
        },
        (error: unknown) => {
          reply({ ok: false, error: publicError(error, { ...context, event: SocketEvent.Move }) });
        },
      );
    });

    socket.on(SocketEvent.Sync, (ack: unknown) => {
      if (typeof ack !== 'function') return;
      const reply = ack as AckCallback<GameSyncDto>;

      gameService.getSync(seat).then(
        (sync) => {
          reply({ ok: true, data: sync });
        },
        (error: unknown) => {
          reply({ ok: false, error: publicError(error, { ...context, event: SocketEvent.Sync }) });
        },
      );
    });

    socket.on('disconnect', (reason) => {
      logger.debug('socket_disconnected', { ...context, reason });
      if (presence.disconnect(seat.gameId, seat.symbol, socket.id)) {
        io.to(room).emit(SocketEvent.Presence, presence.presenceOf(seat.gameId));
      }
    });
  });
}
