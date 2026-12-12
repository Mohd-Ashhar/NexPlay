import type { PlayerSymbol, PresenceDto } from '@ttt/shared';

import type { PresenceReader } from '../services/ports';

/**
 * Tracks which seats have at least one live socket.
 *
 * Presence is deliberately ephemeral: it is not persisted and does not change the game's version.
 * It counts sockets per seat, so a player with two tabs open (a duplicated tab shares the seat
 * token) stays online until the last one disconnects.
 *
 * Scope: in-memory, so it is correct for a single server instance. Scaling out would need a shared
 * store (e.g. the Socket.IO Redis adapter plus a shared presence map); see the HLD.
 */
export class PresenceTracker implements PresenceReader {
  private readonly socketsByGame = new Map<string, Record<PlayerSymbol, Set<string>>>();

  /** Registers a socket for a seat. Returns true if the seat just came online. */
  connect(gameId: string, symbol: PlayerSymbol, socketId: string): boolean {
    let seats = this.socketsByGame.get(gameId);
    if (!seats) {
      seats = { X: new Set(), O: new Set() };
      this.socketsByGame.set(gameId, seats);
    }
    const wasOnline = seats[symbol].size > 0;
    seats[symbol].add(socketId);
    return !wasOnline;
  }

  /** Removes a socket. Returns true if the seat just went offline. */
  disconnect(gameId: string, symbol: PlayerSymbol, socketId: string): boolean {
    const seats = this.socketsByGame.get(gameId);
    if (!seats?.[symbol].delete(socketId)) return false;

    const wentOffline = seats[symbol].size === 0;
    if (seats.X.size === 0 && seats.O.size === 0) {
      // Forget games nobody is connected to, so the map cannot grow without bound.
      this.socketsByGame.delete(gameId);
    }
    return wentOffline;
  }

  presenceOf(gameId: string): PresenceDto {
    const seats = this.socketsByGame.get(gameId);
    return { X: (seats?.X.size ?? 0) > 0, O: (seats?.O.size ?? 0) > 0 };
  }

  /** Number of games with at least one connected socket (for tests and diagnostics). */
  get trackedGameCount(): number {
    return this.socketsByGame.size;
  }
}
