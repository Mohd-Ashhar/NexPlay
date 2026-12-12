import type { GameStateDto, PresenceDto } from '@ttt/shared';

/**
 * Outbound port: notified after every persisted change so connected clients can be updated.
 * Implemented by the Socket.IO gateway; the service layer never depends on a transport.
 */
export interface GameEventPublisher {
  gameUpdated(game: GameStateDto): void;
}

/** Read-only view of which seats currently have a live connection. */
export interface PresenceReader {
  presenceOf(gameId: string): PresenceDto;
}

export const noopPublisher: GameEventPublisher = {
  gameUpdated: () => undefined,
};

export const nobodyConnected: PresenceReader = {
  presenceOf: () => ({ X: false, O: false }),
};
