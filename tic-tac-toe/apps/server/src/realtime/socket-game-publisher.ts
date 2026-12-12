import { SocketEvent, type GameStateDto } from '@ttt/shared';

import type { GameEventPublisher } from '../services/ports';
import { gameRoom, type GameServer } from './types';

/**
 * Implements the service's outbound port by broadcasting the full, versioned state to every socket
 * in the game's room. Full snapshots (not deltas) are idempotent and order-tolerant: a client keeps
 * whichever state has the highest version.
 */
export class SocketGamePublisher implements GameEventPublisher {
  private readonly io: GameServer;

  constructor(io: GameServer) {
    this.io = io;
  }

  gameUpdated(game: GameStateDto): void {
    this.io.to(gameRoom(game.roomCode)).emit(SocketEvent.State, game);
  }
}
