import { BOARD_SIZE, type BoardMatrix, type CellCoordinate, type PlayerSymbol } from '@ttt/shared';

import { invariant } from './invariant';

/**
 * Board representation used by the engine and the persistence layer.
 *
 * Internally the board is a flat, immutable array of BOARD_SIZE² cells indexed by
 * `position = row * BOARD_SIZE + col`. It is persisted as a compact string such as "X-O------"
 * ('X', 'O', or '-' for empty) and exposed to clients as a 3×3 matrix.
 */
export type Cell = PlayerSymbol | null;
export type Board = readonly Cell[];

export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;

const EMPTY_CELL_CHAR = '-';

export function emptyBoard(): Board {
  return Array.from({ length: CELL_COUNT }, () => null);
}

/** True for an integer position inside the board. */
export function isValidPosition(position: number): boolean {
  return Number.isInteger(position) && position >= 0 && position < CELL_COUNT;
}

/**
 * Converts a (row, col) pair to a flat position. Out-of-range input returns -1 rather than a
 * position in another row (e.g. row 0, col 4 must not silently become row 1, col 1).
 */
export function toPosition(row: number, col: number): number {
  const inRange = (value: number) => Number.isInteger(value) && value >= 0 && value < BOARD_SIZE;
  return inRange(row) && inRange(col) ? row * BOARD_SIZE + col : -1;
}

export function toCoordinate(position: number): CellCoordinate {
  invariant(isValidPosition(position), `Position ${position} is outside the board`);
  return [Math.floor(position / BOARD_SIZE), position % BOARD_SIZE];
}

/** Parses the persisted form. Malformed data is a broken invariant, not a user error. */
export function parseBoard(serialized: string): Board {
  invariant(
    serialized.length === CELL_COUNT,
    `Board must have ${CELL_COUNT} cells, got ${serialized.length}`,
  );
  return Array.from(serialized, (char): Cell => {
    if (char === 'X' || char === 'O') return char;
    invariant(char === EMPTY_CELL_CHAR, `Invalid board character "${char}"`);
    return null;
  });
}

export function serializeBoard(board: Board): string {
  invariant(board.length === CELL_COUNT, `Board must have ${CELL_COUNT} cells`);
  return board.map((cell) => cell ?? EMPTY_CELL_CHAR).join('');
}

/** Client-facing `board[row][col]` matrix. */
export function toMatrix(board: Board): BoardMatrix {
  return Array.from({ length: BOARD_SIZE }, (_, row) =>
    board.slice(row * BOARD_SIZE, (row + 1) * BOARD_SIZE),
  );
}

export function countMarks(board: Board): number {
  return board.filter((cell) => cell !== null).length;
}
