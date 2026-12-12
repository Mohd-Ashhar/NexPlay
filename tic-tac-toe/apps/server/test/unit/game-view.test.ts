import { describe, expect, it } from 'vitest';

import { parseBoard } from '../../src/domain/board';
import type { GameRecord } from '../../src/repositories/game.repository';
import { toGameStateDto } from '../../src/services/game-view';

function record(overrides: Partial<GameRecord> & Pick<GameRecord, 'snapshot'>): GameRecord {
  return {
    id: '00000000-0000-4000-8000-000000000000',
    roomCode: 'ABC234',
    version: 4,
    seats: { X: true, O: true },
    updatedAt: new Date('2026-12-12T10:00:00.000Z'),
    ...overrides,
  };
}

describe('toGameStateDto', () => {
  it('projects an in-progress game', () => {
    const dto = toGameStateDto(
      record({
        snapshot: { status: 'IN_PROGRESS', board: parseBoard('X---O----'), currentTurn: 'X' },
      }),
    );

    expect(dto).toEqual({
      roomCode: 'ABC234',
      status: 'IN_PROGRESS',
      board: [
        ['X', null, null],
        [null, 'O', null],
        [null, null, null],
      ],
      currentTurn: 'X',
      winner: null,
      winningLine: null,
      moveCount: 2,
      seats: { X: { taken: true }, O: { taken: true } },
      version: 4,
      updatedAt: '2026-12-12T10:00:00.000Z',
    });
  });

  it('derives the winner and winning line for a won game', () => {
    const dto = toGameStateDto(
      record({
        snapshot: { status: 'O_WON', board: parseBoard('XXO' + 'XO-' + 'O--'), currentTurn: null },
      }),
    );

    expect(dto.winner).toBe('O');
    expect(dto.winningLine).toEqual([
      [0, 2],
      [1, 1],
      [2, 0],
    ]);
  });

  it('reports no winner for a draw', () => {
    const dto = toGameStateDto(
      record({ snapshot: { status: 'DRAW', board: parseBoard('XOXXOOOXX'), currentTurn: null } }),
    );

    expect(dto).toMatchObject({ winner: null, winningLine: null, moveCount: 9 });
  });

  it('reports an empty O seat while waiting', () => {
    const dto = toGameStateDto(
      record({
        seats: { X: true, O: false },
        snapshot: {
          status: 'WAITING_FOR_PLAYER',
          board: parseBoard('---------'),
          currentTurn: null,
        },
      }),
    );

    expect(dto.seats).toEqual({ X: { taken: true }, O: { taken: false } });
  });
});
