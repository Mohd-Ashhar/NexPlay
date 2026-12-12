import type { GameStateDto, PlayerSymbol } from '@ttt/shared';

import { countMarks, toCoordinate, toMatrix } from '../domain/board';
import { evaluateBoard } from '../domain/engine';
import type { GameRecord } from '../repositories/game.repository';

function winnerOf(status: GameStateDto['status']): PlayerSymbol | null {
  if (status === 'X_WON') return 'X';
  if (status === 'O_WON') return 'O';
  return null;
}

/**
 * Projects a persisted game into the public read model. Every derived field (winner, winning line,
 * move count) is computed here, on the server, so clients only ever render.
 */
export function toGameStateDto(game: GameRecord): GameStateDto {
  const { status, board, currentTurn } = game.snapshot;
  const evaluation = evaluateBoard(board);

  return {
    roomCode: game.roomCode,
    status,
    board: toMatrix(board),
    currentTurn,
    winner: winnerOf(status),
    winningLine: evaluation.kind === 'win' ? evaluation.line.map(toCoordinate) : null,
    moveCount: countMarks(board),
    seats: { X: { taken: game.seats.X }, O: { taken: game.seats.O } },
    version: game.version,
    updatedAt: game.updatedAt.toISOString(),
  };
}
