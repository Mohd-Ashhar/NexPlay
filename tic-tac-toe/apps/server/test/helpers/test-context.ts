import type { GameStateDto, MoveIntent } from '@ttt/shared';

import { createApp } from '../../src/http/app';
import { silentLogger } from '../../src/lib/logger';
import { GameRepository } from '../../src/repositories/game.repository';
import { GameService, type GameServiceDeps, type Seat } from '../../src/services/game.service';
import type { GameEventPublisher } from '../../src/services/ports';
import { createTestPrisma } from './database';

/** Captures every state the service publishes, in order. */
export class RecordingPublisher implements GameEventPublisher {
  readonly published: GameStateDto[] = [];

  gameUpdated(game: GameStateDto): void {
    this.published.push(game);
  }
}

interface TestContextOptions extends Partial<Omit<GameServiceDeps, 'repository'>> {
  checkHealth?: () => Promise<void>;
  allowedOrigins?: string[];
}

/** Real service + Express app wired to the integration-test database. */
export function createTestContext(options: TestContextOptions = {}) {
  const { checkHealth, allowedOrigins, ...serviceDeps } = options;
  const prisma = createTestPrisma();
  const repository = new GameRepository(prisma);
  const publisher = new RecordingPublisher();
  const service = new GameService({
    repository,
    publisher,
    logger: silentLogger,
    ...serviceDeps,
  });
  const app = createApp({
    gameService: service,
    logger: silentLogger,
    allowedOrigins: allowedOrigins ?? [],
    checkHealth:
      checkHealth ??
      (async () => {
        await prisma.$queryRaw`SELECT 1`;
      }),
  });

  return {
    prisma,
    repository,
    publisher,
    service,
    app,
    close: () => prisma.$disconnect(),
  };
}

export type TestContext = ReturnType<typeof createTestContext>;

/** Creates a game, joins it, and authenticates both seats. */
export async function startTwoPlayerGame(service: GameService) {
  const created = await service.createGame();
  const joined = await service.joinGame(created.roomCode, null);
  const x = await service.authenticate(created.roomCode, created.playerToken);
  const o = await service.authenticate(created.roomCode, joined.playerToken);
  return {
    roomCode: created.roomCode,
    xToken: created.playerToken,
    oToken: joined.playerToken,
    seats: { X: x, O: o } as Record<'X' | 'O', Seat>,
    game: joined.game,
  };
}

/**
 * Plays moves in order, alternating X then O, always sending the latest version.
 * Returns the final state.
 */
export async function playMoves(
  service: GameService,
  seats: Record<'X' | 'O', Seat>,
  start: GameStateDto,
  moves: readonly (readonly [row: number, col: number])[],
): Promise<GameStateDto> {
  let state = start;
  for (const [row, col] of moves) {
    const mover = state.currentTurn;
    if (mover === null) throw new Error('Game is not in progress');
    const intent: MoveIntent = { row, col, expectedVersion: state.version };
    state = await service.makeMove(seats[mover], intent);
  }
  return state;
}
