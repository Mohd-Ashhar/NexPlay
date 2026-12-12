import type { GameStatus, PlayerSymbol } from '@ttt/shared';
import { describe, expect, it } from 'vitest';

import { countMarks, emptyBoard, parseBoard, type Board } from '../../src/domain/board';
import {
  applyMove,
  createGame,
  evaluateBoard,
  otherSymbol,
  startGame,
  WIN_LINES,
  type GameSnapshot,
} from '../../src/domain/engine';
import { InvariantViolationError } from '../../src/domain/invariant';

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

/** Builds a board from rows separated by "|", e.g. "XX-|OO-|---". */
function board(rows: string): Board {
  return parseBoard(rows.replaceAll('|', ''));
}

function snapshot(
  status: GameStatus,
  rows: string,
  currentTurn: PlayerSymbol | null,
): GameSnapshot {
  return { status, board: board(rows), currentTurn };
}

/** Unwraps a successful result, failing the test with the error code otherwise. */
function expectOk<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`Expected success, got ${result.error}`);
  return result.value;
}

function startedGame(): GameSnapshot {
  return expectOk(startGame(createGame()));
}

/** Plays alternating moves (X first) from a fresh started game. */
function play(positions: number[]): GameSnapshot {
  return positions.reduce<GameSnapshot>((game, position) => {
    if (game.currentTurn === null) throw new Error('Game already finished');
    return expectOk(applyMove(game, game.currentTurn, position));
  }, startedGame());
}

/** Small deterministic PRNG (mulberry32) so randomised tests are reproducible. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------------------------

describe('createGame', () => {
  it('starts waiting for the second player with an empty board and no turn', () => {
    expect(createGame()).toEqual({
      status: 'WAITING_FOR_PLAYER',
      board: emptyBoard(),
      currentTurn: null,
    });
  });
});

describe('startGame (second player joins)', () => {
  it('moves WAITING_FOR_PLAYER to IN_PROGRESS with X to play first', () => {
    const game = startedGame();
    expect(game.status).toBe('IN_PROGRESS');
    expect(game.currentTurn).toBe('X');
    expect(game.board).toEqual(emptyBoard());
  });

  it('rejects a third player once the game is in progress', () => {
    expect(startGame(startedGame())).toEqual({ ok: false, error: 'ROOM_FULL' });
  });

  it.each(['X_WON', 'O_WON', 'DRAW'] as const)('rejects joining a %s game', (status) => {
    const finished = snapshot(status, '---|---|---', null);
    expect(startGame(finished)).toEqual({ ok: false, error: 'GAME_ALREADY_FINISHED' });
  });

  it('does not mutate its input', () => {
    const waiting = createGame();
    startGame(waiting);
    expect(waiting.status).toBe('WAITING_FOR_PLAYER');
  });
});

// ---------------------------------------------------------------------------------------------
// Board evaluation
// ---------------------------------------------------------------------------------------------

describe('evaluateBoard', () => {
  const cases = WIN_LINES.flatMap((line) =>
    (['X', 'O'] as const).map((symbol) => ({ line, symbol })),
  );

  it('knows exactly eight winning lines', () => {
    expect(WIN_LINES).toHaveLength(8);
  });

  it.each(cases)('detects $symbol completing line $line', ({ line, symbol }) => {
    const filled = emptyBoard().map((_, position) => (line.includes(position) ? symbol : null));
    expect(evaluateBoard(filled)).toEqual({ kind: 'win', winner: symbol, line });
  });

  it('reports a full board without a line as a draw', () => {
    expect(evaluateBoard(board('XOX|XOO|OXX'))).toEqual({ kind: 'draw' });
  });

  it('reports an incomplete board without a line as ongoing', () => {
    expect(evaluateBoard(emptyBoard())).toEqual({ kind: 'ongoing' });
    expect(evaluateBoard(board('XO-|---|---'))).toEqual({ kind: 'ongoing' });
  });

  it('does not count a line of mixed marks', () => {
    expect(evaluateBoard(board('XXO|---|---'))).toEqual({ kind: 'ongoing' });
  });

  it('prefers a win over a draw when the board is full', () => {
    expect(evaluateBoard(board('XXX|OOX|XOO'))).toMatchObject({ kind: 'win', winner: 'X' });
  });
});

// ---------------------------------------------------------------------------------------------
// Moves
// ---------------------------------------------------------------------------------------------

describe('applyMove: valid moves', () => {
  it('places the mark and hands the turn to the opponent', () => {
    const next = expectOk(applyMove(startedGame(), 'X', 4));

    expect(next.board).toEqual(board('---|-X-|---'));
    expect(next.status).toBe('IN_PROGRESS');
    expect(next.currentTurn).toBe('O');
  });

  it('alternates turns X, O, X', () => {
    const game = play([0, 4]);
    expect(game.currentTurn).toBe('X');
    expect(game.board).toEqual(board('X--|-O-|---'));
  });

  it('never mutates the input snapshot', () => {
    const before = startedGame();
    const frozenBoard = [...before.board];
    applyMove(before, 'X', 0);

    expect(before.board).toEqual(frozenBoard);
    expect(before.currentTurn).toBe('X');
  });
});

describe('applyMove: outcomes', () => {
  it('X wins by completing a row', () => {
    // X: 0, 1, 2   O: 3, 4
    const game = play([0, 3, 1, 4, 2]);
    expect(game).toEqual(snapshot('X_WON', 'XXX|OO-|---', null));
  });

  it('O wins by completing a column', () => {
    // X: 0, 2, 6   O: 1, 4, 7 (middle column)
    const game = play([0, 1, 2, 4, 6, 7]);
    expect(game.status).toBe('O_WON');
    expect(game.currentTurn).toBeNull();
    expect(evaluateBoard(game.board)).toMatchObject({ kind: 'win', winner: 'O', line: [1, 4, 7] });
  });

  it('X wins on a diagonal', () => {
    // X: 0, 4, 8   O: 1, 2
    expect(play([0, 1, 4, 2, 8]).status).toBe('X_WON');
  });

  it('ends in a draw when the ninth move completes no line', () => {
    // Final board: X O X / X O O / O X X
    const game = play([0, 1, 2, 4, 3, 5, 7, 6, 8]);
    expect(game).toEqual(snapshot('DRAW', 'XOX|XOO|OXX', null));
    expect(countMarks(game.board)).toBe(9);
  });

  it('awards the win, not a draw, when the ninth move completes a line', () => {
    // Final board: X X X / O O X / X O O ; X's ninth move at position 2 completes the top row.
    const game = play([0, 3, 1, 4, 5, 7, 6, 8, 2]);
    expect(countMarks(game.board)).toBe(9);
    expect(game.status).toBe('X_WON');
  });
});

describe('applyMove: rejected moves', () => {
  it('rejects a move before the second player has joined', () => {
    expect(applyMove(createGame(), 'X', 0)).toEqual({ ok: false, error: 'GAME_NOT_STARTED' });
  });

  it.each([
    ['X_WON', 'XXX|OO-|---'],
    ['O_WON', 'OOO|XX-|X--'],
    ['DRAW', 'XOX|XOO|OXX'],
  ] as const)('rejects any move once the game is %s', (status, rows) => {
    const finished = snapshot(status, rows, null);
    expect(applyMove(finished, 'X', 5)).toEqual({ ok: false, error: 'GAME_ALREADY_FINISHED' });
    expect(applyMove(finished, 'O', 5)).toEqual({ ok: false, error: 'GAME_ALREADY_FINISHED' });
  });

  it.each([-1, 9, 2.5, Number.NaN])('rejects out-of-bounds position %s', (position) => {
    expect(applyMove(startedGame(), 'X', position)).toEqual({
      ok: false,
      error: 'INVALID_POSITION',
    });
  });

  it('rejects a move by the player whose turn it is not', () => {
    expect(applyMove(startedGame(), 'O', 0)).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    expect(applyMove(play([0]), 'X', 1)).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
  });

  it("rejects playing on the opponent's mark or one's own", () => {
    const game = play([0, 4]); // X at 0, O at 4, X to move
    expect(applyMove(game, 'X', 4)).toEqual({ ok: false, error: 'CELL_OCCUPIED' });
    expect(applyMove(game, 'X', 0)).toEqual({ ok: false, error: 'CELL_OCCUPIED' });
  });

  describe('validation order (most fundamental problem first)', () => {
    it('reports a finished game before an occupied cell', () => {
      const finished = snapshot('X_WON', 'XXX|OO-|---', null);
      expect(applyMove(finished, 'O', 0)).toEqual({ ok: false, error: 'GAME_ALREADY_FINISHED' });
    });

    it('reports bounds before turn ownership', () => {
      expect(applyMove(startedGame(), 'O', 99)).toEqual({ ok: false, error: 'INVALID_POSITION' });
    });

    it('reports the wrong turn before an occupied cell', () => {
      const game = play([0]); // O to move
      expect(applyMove(game, 'X', 0)).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    });
  });

  it('throws on a corrupted snapshot (IN_PROGRESS without a current turn)', () => {
    const corrupted = snapshot('IN_PROGRESS', '---|---|---', null);
    expect(() => applyMove(corrupted, 'X', 0)).toThrow(InvariantViolationError);
  });
});

describe('otherSymbol', () => {
  it('swaps X and O', () => {
    expect(otherSymbol('X')).toBe('O');
    expect(otherSymbol('O')).toBe('X');
  });
});

// ---------------------------------------------------------------------------------------------
// Randomised invariants
// ---------------------------------------------------------------------------------------------

describe('invariants over randomly played games', () => {
  it('hold after every move of 500 reproducible random games', () => {
    const random = seededRandom(20261212);
    const outcomes = new Set<GameStatus>();

    for (let gameIndex = 0; gameIndex < 500; gameIndex++) {
      let game = startedGame();

      while (game.currentTurn !== null) {
        const mover: PlayerSymbol = game.currentTurn;
        const empty = game.board.flatMap((cell, position) => (cell === null ? [position] : []));
        const position = empty[Math.floor(random() * empty.length)];
        if (position === undefined) throw new Error('No empty cell left in an IN_PROGRESS game');

        game = expectOk(applyMove(game, mover, position));

        const xCount = game.board.filter((cell) => cell === 'X').length;
        const oCount = game.board.filter((cell) => cell === 'O').length;
        const evaluation = evaluateBoard(game.board);

        // X moves first, so X has the same number of marks as O, or exactly one more.
        expect(xCount - oCount).toBeGreaterThanOrEqual(0);
        expect(xCount - oCount).toBeLessThanOrEqual(1);
        // currentTurn is set if and only if the game is still in progress.
        expect(game.currentTurn === null).toBe(game.status !== 'IN_PROGRESS');
        // The stored status always agrees with what the board shows.
        const expectedStatus =
          evaluation.kind === 'win'
            ? `${evaluation.winner}_WON`
            : evaluation.kind === 'draw'
              ? 'DRAW'
              : 'IN_PROGRESS';
        expect(game.status).toBe(expectedStatus);
        // Only the player who just moved can have won.
        if (evaluation.kind === 'win') expect(evaluation.winner).toBe(mover);
      }

      outcomes.add(game.status);
    }

    // Sanity check that the random games exercised every terminal outcome.
    expect([...outcomes].sort()).toEqual(['DRAW', 'O_WON', 'X_WON']);
  });
});
