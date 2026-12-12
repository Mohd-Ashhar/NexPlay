import { ROOM_CODE_ALPHABET, type PlayerSymbol } from '@ttt/shared';
import { afterAll, describe, expect, it } from 'vitest';

import { parseBoard } from '../../src/domain/board';
import { applyMove, createGame, startGame, type GameSnapshot } from '../../src/domain/engine';
import {
  GameRepository,
  RoomCodeTakenError,
  type CommitResult,
  type GameRecord,
} from '../../src/repositories/game.repository';
import { createTestPrisma, randomRoomCode, randomTokenHash } from '../helpers/database';

const prisma = createTestPrisma();
const repository = new GameRepository(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`Engine rejected the setup move: ${result.error}`);
  return result.value;
}

function expectCommitted(result: CommitResult): GameRecord {
  if (result.status !== 'committed') throw new Error('Expected the write to commit');
  return result.game;
}

async function createWaitingGame() {
  const hostTokenHash = randomTokenHash();
  const game = await repository.createGameWithHost({
    roomCode: randomRoomCode(),
    snapshot: createGame(),
    host: { symbol: 'X', tokenHash: hostTokenHash },
  });
  return { game, hostTokenHash };
}

async function createStartedGame() {
  const { game: waiting, hostTokenHash } = await createWaitingGame();
  const guestTokenHash = randomTokenHash();
  const game = expectCommitted(
    await repository.seatSecondPlayer({
      gameId: waiting.id,
      expectedVersion: waiting.version,
      next: unwrap(startGame(waiting.snapshot)),
      seat: { symbol: 'O', tokenHash: guestTokenHash },
    }),
  );
  const playerIds = Object.fromEntries(
    (await prisma.player.findMany({ where: { gameId: game.id } })).map((p) => [p.symbol, p.id]),
  ) as Record<PlayerSymbol, string>;
  return { game, playerIds, hostTokenHash, guestTokenHash };
}

/** Builds the arguments for committing `symbol` at `position` on top of `game`. */
function moveInput(game: GameRecord, playerId: string, symbol: PlayerSymbol, position: number) {
  const next: GameSnapshot = unwrap(applyMove(game.snapshot, symbol, position));
  const marksBefore = game.snapshot.board.filter((cell) => cell !== null).length;
  return {
    gameId: game.id,
    expectedVersion: game.version,
    next,
    move: { playerId, symbol, position, moveNumber: marksBefore + 1 },
  };
}

// ---------------------------------------------------------------------------------------------
// Creating and reading
// ---------------------------------------------------------------------------------------------

describe('createGameWithHost', () => {
  it('persists a waiting game with the host seated as X', async () => {
    const { game, hostTokenHash } = await createWaitingGame();

    expect(game).toMatchObject({
      version: 0,
      seats: { X: true, O: false },
      snapshot: { status: 'WAITING_FOR_PLAYER', currentTurn: null },
    });
    expect(game.snapshot.board).toEqual(createGame().board);

    const seat = await repository.findSeatByTokenHash(hostTokenHash);
    expect(seat).toEqual({
      playerId: expect.any(String) as string,
      gameId: game.id,
      roomCode: game.roomCode,
      symbol: 'X',
    });
  });

  it('reports a room-code collision so the caller can retry with a new code', async () => {
    const { game } = await createWaitingGame();

    await expect(
      repository.createGameWithHost({
        roomCode: game.roomCode,
        snapshot: createGame(),
        host: { symbol: 'X', tokenHash: randomTokenHash() },
      }),
    ).rejects.toBeInstanceOf(RoomCodeTakenError);
  });

  it('propagates other database errors instead of reporting a room-code collision', async () => {
    const attempt = repository.createGameWithHost({
      roomCode: randomRoomCode(),
      snapshot: createGame(),
      host: { symbol: 'X', tokenHash: 'not-a-sha256-digest' },
    });

    await expect(attempt).rejects.toThrow('players_token_hash_format_check');
    await expect(attempt).rejects.not.toBeInstanceOf(RoomCodeTakenError);
  });
});

describe('finders', () => {
  it('round-trips a game by room code and by id', async () => {
    const { game } = await createWaitingGame();

    expect(await repository.findByRoomCode(game.roomCode)).toEqual(game);
    expect(await repository.findById(game.id)).toEqual(game);
  });

  it('returns null for unknown room codes, ids and token hashes', async () => {
    expect(await repository.findByRoomCode('ZZZZZZ')).toBeNull();
    expect(await repository.findById('00000000-0000-4000-8000-000000000000')).toBeNull();
    expect(await repository.findSeatByTokenHash(randomTokenHash())).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------
// Joining
// ---------------------------------------------------------------------------------------------

describe('seatSecondPlayer', () => {
  it('seats O and persists the started game at the next version', async () => {
    const { game, guestTokenHash } = await createStartedGame();

    expect(game).toMatchObject({
      version: 1,
      seats: { X: true, O: true },
      snapshot: { status: 'IN_PROGRESS', currentTurn: 'X' },
    });
    expect(await repository.findSeatByTokenHash(guestTokenHash)).toMatchObject({ symbol: 'O' });
  });

  it('reports a conflict and writes nothing when the version is stale', async () => {
    const { game } = await createWaitingGame();

    const result = await repository.seatSecondPlayer({
      gameId: game.id,
      expectedVersion: game.version + 1,
      next: unwrap(startGame(game.snapshot)),
      seat: { symbol: 'O', tokenHash: randomTokenHash() },
    });

    expect(result).toEqual({ status: 'conflict' });
    expect(await prisma.player.count({ where: { gameId: game.id } })).toBe(1);
    expect(await repository.findById(game.id)).toEqual(game);
  });

  it('lets exactly one of many simultaneous joiners take the seat', async () => {
    const { game } = await createWaitingGame();
    const next = unwrap(startGame(game.snapshot));

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        repository.seatSecondPlayer({
          gameId: game.id,
          expectedVersion: game.version,
          next,
          seat: { symbol: 'O', tokenHash: randomTokenHash() },
        }),
      ),
    );

    expect(results.filter((r) => r.status === 'committed')).toHaveLength(1);
    expect(await prisma.player.count({ where: { gameId: game.id } })).toBe(2);
    expect((await repository.findById(game.id))?.version).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------
// Moves
// ---------------------------------------------------------------------------------------------

describe('commitMove', () => {
  it('persists the new snapshot, bumps the version and appends to the move log', async () => {
    const { game, playerIds } = await createStartedGame();
    await new Promise((resolve) => setTimeout(resolve, 5));

    const next = expectCommitted(await repository.commitMove(moveInput(game, playerIds.X, 'X', 4)));

    expect(next.version).toBe(game.version + 1);
    expect(next.snapshot).toEqual({
      status: 'IN_PROGRESS',
      board: parseBoard('----X----'),
      currentTurn: 'O',
    });
    expect(next.updatedAt.getTime()).toBeGreaterThan(game.updatedAt.getTime());

    const moves = await prisma.move.findMany({ where: { gameId: game.id } });
    expect(moves).toEqual([
      expect.objectContaining({ playerId: playerIds.X, symbol: 'X', position: 4, moveNumber: 1 }),
    ]);
  });

  it('reports a conflict and writes nothing when the version is stale', async () => {
    const { game, playerIds } = await createStartedGame();

    const result = await repository.commitMove({
      ...moveInput(game, playerIds.X, 'X', 0),
      expectedVersion: game.version - 1,
    });

    expect(result).toEqual({ status: 'conflict' });
    expect(await prisma.move.count({ where: { gameId: game.id } })).toBe(0);
    expect(await repository.findById(game.id)).toEqual(game);
  });

  it('accepts exactly one of ten simultaneous moves made against the same version', async () => {
    const { game, playerIds } = await createStartedGame();
    const positions = [0, 1, 2, 3, 4, 5, 6, 7, 8, 4];

    const results = await Promise.all(
      positions.map((position) =>
        repository.commitMove(moveInput(game, playerIds.X, 'X', position)),
      ),
    );

    const committed = results.filter((r) => r.status === 'committed');
    expect(committed).toHaveLength(1);
    expect(results.filter((r) => r.status === 'conflict')).toHaveLength(positions.length - 1);

    const stored = await repository.findById(game.id);
    expect(stored?.version).toBe(game.version + 1);
    expect(stored?.snapshot.board.filter((cell) => cell !== null)).toEqual(['X']);
    expect(await prisma.move.count({ where: { gameId: game.id } })).toBe(1);
  });

  it('records the finish time when a move ends the game', async () => {
    const started = await createStartedGame();
    let game = started.game;

    // X: 0, 1, 2 (top row)   O: 3, 4
    for (const [symbol, position] of [
      ['X', 0],
      ['O', 3],
      ['X', 1],
      ['O', 4],
      ['X', 2],
    ] as const) {
      game = expectCommitted(
        await repository.commitMove(moveInput(game, started.playerIds[symbol], symbol, position)),
      );
    }

    expect(game.snapshot.status).toBe('X_WON');
    const row = await prisma.game.findUniqueOrThrow({ where: { id: game.id } });
    expect(row.finishedAt).toBeInstanceOf(Date);
    expect(await prisma.move.count({ where: { gameId: game.id } })).toBe(5);
  });

  it('propagates unexpected errors (not a conflict) and rolls the snapshot update back', async () => {
    const { game } = await createStartedGame();
    const unknownPlayerId = '00000000-0000-4000-8000-000000000000';

    // The snapshot update succeeds, then the move insert violates the player foreign key (P2003).
    // That must surface as an error, not be disguised as a { status: 'conflict' } result.
    await expect(
      repository.commitMove(moveInput(game, unknownPlayerId, 'X', 0)),
    ).rejects.toMatchObject({ code: 'P2003' });

    // The whole transaction rolled back: version and board are unchanged.
    expect(await repository.findById(game.id)).toEqual(game);
  });

  it('turns a unique-constraint backstop hit into a conflict and rolls back', async () => {
    const { game, playerIds } = await createStartedGame();
    // Simulate state the version check cannot see: a move row already claims cell 0.
    await prisma.move.create({
      data: { gameId: game.id, playerId: playerIds.X, symbol: 'X', position: 0, moveNumber: 9 },
    });

    const result = await repository.commitMove(moveInput(game, playerIds.X, 'X', 0));

    expect(result).toEqual({ status: 'conflict' });
    expect(await repository.findById(game.id)).toEqual(game);
  });
});

// ---------------------------------------------------------------------------------------------
// Database-level guarantees (independent of application code)
// ---------------------------------------------------------------------------------------------

describe('database constraints', () => {
  it('refuses a second mark in the same cell, even bypassing the version check', async () => {
    const { game, playerIds } = await createStartedGame();
    await prisma.move.create({
      data: { gameId: game.id, playerId: playerIds.X, symbol: 'X', position: 4, moveNumber: 1 },
    });

    await expect(
      prisma.move.create({
        data: { gameId: game.id, playerId: playerIds.O, symbol: 'O', position: 4, moveNumber: 2 },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('refuses two moves for the same turn number', async () => {
    const { game, playerIds } = await createStartedGame();
    await prisma.move.create({
      data: { gameId: game.id, playerId: playerIds.X, symbol: 'X', position: 0, moveNumber: 1 },
    });

    await expect(
      prisma.move.create({
        data: { gameId: game.id, playerId: playerIds.X, symbol: 'X', position: 1, moveNumber: 1 },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('refuses a second player with the same symbol (no third seat)', async () => {
    const { game } = await createStartedGame();

    await expect(
      prisma.player.create({
        data: { gameId: game.id, symbol: 'O', tokenHash: randomTokenHash() },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it.each([
    ['a malformed board', `board = 'XYZ------'`, 'games_board_format_check'],
    ['IN_PROGRESS without a turn', `current_turn = NULL`, 'games_turn_matches_status_check'],
    [
      'a finished game without a finish time',
      `status = 'DRAW', current_turn = NULL`,
      'games_finished_at_matches_status_check',
    ],
    ['a negative version', `version = -1`, 'games_version_non_negative_check'],
  ])('rejects %s', async (_reason, assignment, constraint) => {
    const { game } = await createStartedGame();

    await expect(
      prisma.$executeRawUnsafe(`UPDATE games SET ${assignment} WHERE id = $1::uuid`, game.id),
    ).rejects.toThrow(constraint);
  });

  it('rejects a raw (unhashed) token being stored as a token hash', async () => {
    const { game } = await createWaitingGame();

    await expect(
      prisma.player.create({
        data: { gameId: game.id, symbol: 'O', tokenHash: 'A'.repeat(64) },
      }),
    ).rejects.toThrow('players_token_hash_format_check');
  });

  it.each([
    ['position 9', { position: 9, moveNumber: 1 }, 'moves_position_range_check'],
    ['move number 0', { position: 0, moveNumber: 0 }, 'moves_move_number_range_check'],
  ])('rejects a move with %s', async (_reason, values, constraint) => {
    const { game, playerIds } = await createStartedGame();

    await expect(
      prisma.move.create({
        data: { gameId: game.id, playerId: playerIds.X, symbol: 'X', ...values },
      }),
    ).rejects.toThrow(constraint);
  });

  it('room-code CHECK accepts exactly the shared alphabet (guards against drift)', async () => {
    const [constraint] = await prisma.$queryRaw<{ definition: string }[]>`
      SELECT pg_get_constraintdef(oid) AS definition
      FROM pg_constraint WHERE conname = 'games_room_code_format_check'`;
    const pattern = /'(\^[^']+\$)'/.exec(constraint?.definition ?? '')?.[1];
    expect(pattern).toBeDefined();

    const candidates = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
    const rows = await prisma.$queryRaw<{ symbol: string; accepted: boolean }[]>`
      SELECT symbol, repeat(symbol, 6) ~ ${pattern} AS accepted
      FROM unnest(${candidates}::text[]) AS symbol`;

    expect(rows).toHaveLength(candidates.length);
    for (const { symbol, accepted } of rows) {
      expect(accepted, `symbol ${symbol}`).toBe(ROOM_CODE_ALPHABET.includes(symbol));
    }
  });
});
