import { createHash } from 'node:crypto';

import { PLAYER_TOKEN_PATTERN, ROOM_CODE_PATTERN, type ErrorCode } from '@ttt/shared';
import { afterAll, describe, expect, it } from 'vitest';

import { AppError } from '../../src/services/errors';
import { GameService } from '../../src/services/game.service';
import { createTestContext, playMoves, startTwoPlayerGame } from '../helpers/test-context';

const ctx = createTestContext();
const { service, publisher, prisma } = ctx;

afterAll(async () => {
  await ctx.close();
});

async function expectAppError(promise: Promise<unknown>, code: ErrorCode): Promise<AppError> {
  const error: unknown = await promise.then(
    () => {
      throw new Error(`Expected ${code}, but the call succeeded`);
    },
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  return error as AppError;
}

// X: (0,0) (0,1) (0,2) — top row; O: (1,0) (1,1)
const X_WINS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
  [0, 2],
] as const;

// ---------------------------------------------------------------------------------------------

describe('createGame', () => {
  it('creates a waiting room and seats the caller as X', async () => {
    const created = await service.createGame();

    expect(created.roomCode).toMatch(ROOM_CODE_PATTERN);
    expect(created.playerToken).toMatch(PLAYER_TOKEN_PATTERN);
    expect(created.you).toEqual({ symbol: 'X' });
    expect(created.game).toMatchObject({
      roomCode: created.roomCode,
      status: 'WAITING_FOR_PLAYER',
      currentTurn: null,
      moveCount: 0,
      version: 0,
      seats: { X: { taken: true }, O: { taken: false } },
    });
  });

  it('stores only the SHA-256 hash of the seat token', async () => {
    const created = await service.createGame();
    const players = await prisma.player.findMany({
      where: { game: { roomCode: created.roomCode } },
    });

    expect(players).toHaveLength(1);
    expect(players[0]?.tokenHash).toBe(
      createHash('sha256').update(created.playerToken).digest('hex'),
    );
    expect(JSON.stringify(players)).not.toContain(created.playerToken);
  });

  it('retries with a new room code when the generated one is taken', async () => {
    const existing = await service.createGame();
    const codes = [existing.roomCode, existing.roomCode, 'RETRY2'];
    const retrying = new GameService({
      repository: ctx.repository,
      generateRoomCode: () => codes.shift() ?? 'UNUSED',
    });

    // Re-running the suite against a persistent database must not collide on 'RETRY2'.
    await prisma.game.deleteMany({ where: { roomCode: 'RETRY2' } });
    const created = await retrying.createGame();

    expect(created.roomCode).toBe('RETRY2');
    expect(codes).toHaveLength(0);
  });

  it('gives up after repeated collisions instead of looping forever', async () => {
    const existing = await service.createGame();
    const stuck = new GameService({
      repository: ctx.repository,
      generateRoomCode: () => existing.roomCode,
    });

    await expect(stuck.createGame()).rejects.toThrow(/unique room code/);
  });
});

// ---------------------------------------------------------------------------------------------

describe('joinGame', () => {
  it('seats the second player as O, starts the game and publishes it', async () => {
    const created = await service.createGame();
    const joined = await service.joinGame(created.roomCode, null);

    expect(joined.you).toEqual({ symbol: 'O' });
    expect(joined.playerToken).not.toBe(created.playerToken);
    expect(joined.game).toMatchObject({
      status: 'IN_PROGRESS',
      currentTurn: 'X',
      version: 1,
      seats: { X: { taken: true }, O: { taken: true } },
    });
    expect(publisher.published.at(-1)).toEqual(joined.game);
  });

  it('is idempotent for a caller already seated in the game (X or O)', async () => {
    const { roomCode, xToken, oToken, game } = await startTwoPlayerGame(service);
    const publishedBefore = publisher.published.length;

    const asX = await service.joinGame(roomCode, xToken);
    const asO = await service.joinGame(roomCode, oToken);

    expect(asX).toMatchObject({ you: { symbol: 'X' }, playerToken: xToken });
    expect(asO).toMatchObject({ you: { symbol: 'O' }, playerToken: oToken });
    expect(asX.game.version).toBe(game.version);
    expect(publisher.published.length).toBe(publishedBefore);
  });

  it('rejects a third player', async () => {
    const { roomCode } = await startTwoPlayerGame(service);
    await expectAppError(service.joinGame(roomCode, null), 'ROOM_FULL');
  });

  it('treats a token from another game as a new joiner, not as a seat here', async () => {
    const other = await service.createGame();
    const created = await service.createGame();

    const joined = await service.joinGame(created.roomCode, other.playerToken);
    expect(joined.you).toEqual({ symbol: 'O' });
    expect(joined.playerToken).not.toBe(other.playerToken);
  });

  it('rejects joining a finished game', async () => {
    const { roomCode, seats, game } = await startTwoPlayerGame(service);
    await playMoves(service, seats, game, X_WINS);

    await expectAppError(service.joinGame(roomCode, null), 'GAME_ALREADY_FINISHED');
  });

  it('rejects an unknown room', async () => {
    await expectAppError(service.joinGame('ZZZZZZ', null), 'ROOM_NOT_FOUND');
  });

  it('lets exactly one of several simultaneous joiners in; the rest get ROOM_FULL', async () => {
    const created = await service.createGame();

    const outcomes = await Promise.allSettled(
      Array.from({ length: 6 }, () => service.joinGame(created.roomCode, null)),
    );

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(5);
    for (const outcome of rejected) {
      expect(outcome.reason).toMatchObject({ code: 'ROOM_FULL' });
    }
    expect(await prisma.player.count({ where: { game: { roomCode: created.roomCode } } })).toBe(2);
  });
});

// ---------------------------------------------------------------------------------------------

describe('getGame', () => {
  it('returns the public snapshot, identifying the caller only with a valid token', async () => {
    const { roomCode, xToken, oToken } = await startTwoPlayerGame(service);
    const stranger = await service.createGame();

    expect((await service.getGame(roomCode, null)).you).toBeNull();
    expect((await service.getGame(roomCode, xToken)).you).toEqual({ symbol: 'X' });
    expect((await service.getGame(roomCode, oToken)).you).toEqual({ symbol: 'O' });
    expect((await service.getGame(roomCode, stranger.playerToken)).you).toBeNull();
  });

  it('includes presence from the presence reader', async () => {
    const withPresence = new GameService({
      repository: ctx.repository,
      presence: { presenceOf: () => ({ X: true, O: false }) },
    });
    const created = await withPresence.createGame();

    expect((await withPresence.getGame(created.roomCode, null)).presence).toEqual({
      X: true,
      O: false,
    });
  });

  it('rejects an unknown room', async () => {
    await expectAppError(service.getGame('ZZZZZZ', null), 'ROOM_NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------------------------

describe('authenticate', () => {
  it('resolves a token to its seat in the room', async () => {
    const { roomCode, oToken } = await startTwoPlayerGame(service);
    expect(await service.authenticate(roomCode, oToken)).toMatchObject({ roomCode, symbol: 'O' });
  });

  it('reports an unknown room before checking the token', async () => {
    await expectAppError(service.authenticate('ZZZZZZ', 'x'.repeat(43)), 'ROOM_NOT_FOUND');
  });

  it('rejects an unknown token', async () => {
    const created = await service.createGame();
    await expectAppError(service.authenticate(created.roomCode, 'x'.repeat(43)), 'UNAUTHORIZED');
  });

  it('rejects a valid token that belongs to a different game', async () => {
    const mine = await service.createGame();
    const theirs = await service.createGame();
    await expectAppError(service.authenticate(theirs.roomCode, mine.playerToken), 'NOT_A_PLAYER');
  });
});

// ---------------------------------------------------------------------------------------------

describe('makeMove', () => {
  it('applies a valid move, flips the turn, bumps the version and publishes', async () => {
    const { seats, game } = await startTwoPlayerGame(service);

    const next = await service.makeMove(seats.X, { row: 1, col: 1, expectedVersion: game.version });

    expect(next.board[1]?.[1]).toBe('X');
    expect(next).toMatchObject({ currentTurn: 'O', version: game.version + 1, moveCount: 1 });
    expect(publisher.published.at(-1)).toEqual(next);
  });

  it('uses the seat symbol: O cannot move on X turn', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    await expectAppError(
      service.makeMove(seats.O, { row: 0, col: 0, expectedVersion: game.version }),
      'NOT_YOUR_TURN',
    );
  });

  it('rejects an occupied cell', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    const afterX = await playMoves(service, seats, game, [[0, 0]]);

    await expectAppError(
      service.makeMove(seats.O, { row: 0, col: 0, expectedVersion: afterX.version }),
      'CELL_OCCUPIED',
    );
  });

  it('rejects a move before the opponent has joined', async () => {
    const created = await service.createGame();
    const x = await service.authenticate(created.roomCode, created.playerToken);

    await expectAppError(
      service.makeMove(x, { row: 0, col: 0, expectedVersion: 0 }),
      'GAME_NOT_STARTED',
    );
  });

  it('rejects an out-of-bounds position even if schema validation were bypassed', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    await expectAppError(
      service.makeMove(seats.X, { row: 0, col: 3, expectedVersion: game.version }),
      'INVALID_POSITION',
    );
  });

  it('answers a stale expectedVersion with STALE_STATE and the latest game, changing nothing', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    const afterX = await playMoves(service, seats, game, [[0, 0]]);

    const error = await expectAppError(
      service.makeMove(seats.O, { row: 2, col: 2, expectedVersion: game.version }),
      'STALE_STATE',
    );
    expect(error.game).toEqual(afterX);
  });

  it('treats a duplicate submission as stale: one move is stored, the client gets the state', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    const intent = { row: 2, col: 0, expectedVersion: game.version };

    const first = await service.makeMove(seats.X, intent);
    const duplicate = await expectAppError(service.makeMove(seats.X, intent), 'STALE_STATE');

    expect(duplicate.game).toEqual(first);
    expect(await prisma.move.count({ where: { game: { roomCode: game.roomCode } } })).toBe(1);
  });

  it('accepts exactly one of two different moves sent simultaneously by the same seat', async () => {
    const { seats, game } = await startTwoPlayerGame(service);

    const outcomes = await Promise.allSettled([
      service.makeMove(seats.X, { row: 0, col: 0, expectedVersion: game.version }),
      service.makeMove(seats.X, { row: 2, col: 2, expectedVersion: game.version }),
    ]);

    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const [rejection] = outcomes.filter((o) => o.status === 'rejected');
    expect(rejection?.reason).toMatchObject({ code: 'STALE_STATE' });
    expect(await prisma.move.count({ where: { game: { roomCode: game.roomCode } } })).toBe(1);
  });

  it('lets only the player whose turn it is win a simultaneous race', async () => {
    const { seats, game } = await startTwoPlayerGame(service);

    const [xResult, oResult] = await Promise.allSettled([
      service.makeMove(seats.X, { row: 0, col: 0, expectedVersion: game.version }),
      service.makeMove(seats.O, { row: 1, col: 1, expectedVersion: game.version }),
    ]);

    expect(xResult.status).toBe('fulfilled');
    if (oResult.status !== 'rejected') throw new Error('Expected O to be rejected');
    // Depending on timing O is either refused by the rules or loses the version race.
    expect(oResult.reason).toBeInstanceOf(AppError);
    expect(['NOT_YOUR_TURN', 'STALE_STATE']).toContain((oResult.reason as AppError).code);
  });

  it('detects an X win, reports the winning line, then refuses further moves', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    const final = await playMoves(service, seats, game, X_WINS);

    expect(final).toMatchObject({
      status: 'X_WON',
      winner: 'X',
      currentTurn: null,
      winningLine: [
        [0, 0],
        [0, 1],
        [0, 2],
      ],
    });
    await expectAppError(
      service.makeMove(seats.O, { row: 2, col: 2, expectedVersion: final.version }),
      'GAME_ALREADY_FINISHED',
    );
  });

  it('detects an O win', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    // X: (0,0) (0,1) (2,2)   O: (1,0) (1,1) (1,2) — middle row
    const final = await playMoves(service, seats, game, [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 2],
      [1, 2],
    ]);

    expect(final).toMatchObject({ status: 'O_WON', winner: 'O', currentTurn: null });
  });

  it('detects a draw', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    // Final board: X O X / X O O / O X X
    const final = await playMoves(service, seats, game, [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 1],
      [1, 0],
      [1, 2],
      [2, 1],
      [2, 0],
      [2, 2],
    ]);

    expect(final).toMatchObject({
      status: 'DRAW',
      winner: null,
      winningLine: null,
      moveCount: 9,
    });
  });

  it('publishes nothing for a rejected move', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    const publishedBefore = publisher.published.length;

    await expectAppError(
      service.makeMove(seats.O, { row: 0, col: 0, expectedVersion: game.version }),
      'NOT_YOUR_TURN',
    );
    expect(publisher.published.length).toBe(publishedBefore);
  });

  it('still succeeds when publishing fails (the move is already committed)', async () => {
    const fragile = new GameService({
      repository: ctx.repository,
      publisher: {
        gameUpdated: () => {
          throw new Error('socket layer down');
        },
      },
    });
    const { seats, game } = await startTwoPlayerGame(fragile);

    const next = await fragile.makeMove(seats.X, { row: 0, col: 0, expectedVersion: game.version });
    expect(next.version).toBe(game.version + 1);
  });
});

describe('getSync', () => {
  it('returns the latest state and presence for a seat', async () => {
    const { seats, game } = await startTwoPlayerGame(service);
    const afterX = await playMoves(service, seats, game, [[1, 1]]);

    expect(await service.getSync(seats.O)).toEqual({
      game: afterX,
      presence: { X: false, O: false },
    });
  });
});
