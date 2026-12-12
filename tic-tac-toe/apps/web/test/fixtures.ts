import type { CellValue, GameStateDto } from '@ttt/shared';

export const ROOM = 'K7MP2Q';
export const X_TOKEN = 'X'.repeat(43);
export const O_TOKEN = 'O'.repeat(43);

/** Builds a board from rows like "X-O" (X, O, or - for empty). */
export function board(...rows: [string, string, string]): CellValue[][] {
  return rows.map((row) => Array.from(row, (char) => (char === 'X' || char === 'O' ? char : null)));
}

/** A server snapshot with sensible defaults: an in-progress game, X to move. */
export function makeGame(overrides: Partial<GameStateDto> = {}): GameStateDto {
  return {
    roomCode: ROOM,
    status: 'IN_PROGRESS',
    board: board('---', '---', '---'),
    currentTurn: 'X',
    winner: null,
    winningLine: null,
    moveCount: 0,
    seats: { X: { taken: true }, O: { taken: true } },
    version: 1,
    updatedAt: '2026-12-13T10:00:00.000Z',
    ...overrides,
  };
}

export function waitingGame(): GameStateDto {
  return makeGame({
    status: 'WAITING_FOR_PLAYER',
    currentTurn: null,
    seats: { X: { taken: true }, O: { taken: false } },
    version: 0,
  });
}
