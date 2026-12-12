import { ErrorCode, isTerminalStatus, type GameStatus, type PlayerSymbol } from '@ttt/shared';

import { emptyBoard, isValidPosition, type Board } from './board';
import { invariant } from './invariant';
import { err, ok, type Result } from './result';

/**
 * The Tic Tac Toe rules engine.
 *
 * Pure functions only: no I/O, no clocks, no randomness. Every function takes an immutable snapshot
 * and returns a new one. The engine lives on the server alone. The client never receives it, so it
 * cannot decide turns, legality or winners.
 *
 * Lifecycle:
 *   WAITING_FOR_PLAYER --startGame--> IN_PROGRESS --applyMove--> IN_PROGRESS | X_WON | O_WON | DRAW
 * Terminal statuses (X_WON, O_WON, DRAW) accept no further transitions.
 */

/** The authoritative state the rules operate on. */
export interface GameSnapshot {
  readonly status: GameStatus;
  readonly board: Board;
  /** Non-null if and only if status is IN_PROGRESS. */
  readonly currentTurn: PlayerSymbol | null;
}

export type StartGameError = typeof ErrorCode.ROOM_FULL | typeof ErrorCode.GAME_ALREADY_FINISHED;

export type MoveError =
  | typeof ErrorCode.GAME_NOT_STARTED
  | typeof ErrorCode.GAME_ALREADY_FINISHED
  | typeof ErrorCode.INVALID_POSITION
  | typeof ErrorCode.NOT_YOUR_TURN
  | typeof ErrorCode.CELL_OCCUPIED;

/** X always moves first (the room creator is seated as X). */
export const FIRST_PLAYER: PlayerSymbol = 'X';

/** All eight winning lines as flat board positions: three rows, three columns, two diagonals. */
export const WIN_LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export type BoardEvaluation =
  | { readonly kind: 'win'; readonly winner: PlayerSymbol; readonly line: readonly number[] }
  | { readonly kind: 'draw' }
  | { readonly kind: 'ongoing' };

export function otherSymbol(symbol: PlayerSymbol): PlayerSymbol {
  return symbol === 'X' ? 'O' : 'X';
}

/** A freshly created game: one seat taken, waiting for the opponent. */
export function createGame(): GameSnapshot {
  return { status: 'WAITING_FOR_PLAYER', board: emptyBoard(), currentTurn: null };
}

/**
 * Inspects a board. A win is checked before a draw because the ninth move can complete a line.
 */
export function evaluateBoard(board: Board): BoardEvaluation {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    const first = board[a];
    if (first != null && first === board[b] && first === board[c]) {
      return { kind: 'win', winner: first, line };
    }
  }
  return board.every((cell) => cell !== null) ? { kind: 'draw' } : { kind: 'ongoing' };
}

/** Transition taken when the second player is seated: WAITING_FOR_PLAYER -> IN_PROGRESS. */
export function startGame(game: GameSnapshot): Result<GameSnapshot, StartGameError> {
  if (isTerminalStatus(game.status)) return err(ErrorCode.GAME_ALREADY_FINISHED);
  if (game.status !== 'WAITING_FOR_PLAYER') return err(ErrorCode.ROOM_FULL);
  return ok({ ...game, status: 'IN_PROGRESS', currentTurn: FIRST_PLAYER });
}

/**
 * Validates and applies one move. Checks run in a fixed order so the most fundamental problem is
 * reported first:
 *   1. game status: not started / already finished
 *   2. position bounds
 *   3. turn ownership
 *   4. cell availability
 * The new status is then derived from the resulting board.
 */
export function applyMove(
  game: GameSnapshot,
  symbol: PlayerSymbol,
  position: number,
): Result<GameSnapshot, MoveError> {
  if (game.status === 'WAITING_FOR_PLAYER') return err(ErrorCode.GAME_NOT_STARTED);
  if (isTerminalStatus(game.status)) return err(ErrorCode.GAME_ALREADY_FINISHED);
  if (!isValidPosition(position)) return err(ErrorCode.INVALID_POSITION);

  invariant(game.currentTurn !== null, 'An IN_PROGRESS game must have a current turn');
  if (game.currentTurn !== symbol) return err(ErrorCode.NOT_YOUR_TURN);
  if (game.board[position] !== null) return err(ErrorCode.CELL_OCCUPIED);

  const board = game.board.with(position, symbol);
  const evaluation = evaluateBoard(board);

  switch (evaluation.kind) {
    case 'win':
      return ok({
        status: evaluation.winner === 'X' ? 'X_WON' : 'O_WON',
        board,
        currentTurn: null,
      });
    case 'draw':
      return ok({ status: 'DRAW', board, currentTurn: null });
    case 'ongoing':
      return ok({ status: 'IN_PROGRESS', board, currentTurn: otherSymbol(symbol) });
  }
}
