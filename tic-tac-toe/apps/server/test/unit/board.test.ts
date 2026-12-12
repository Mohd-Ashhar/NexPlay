import { describe, expect, it } from 'vitest';

import {
  CELL_COUNT,
  countMarks,
  emptyBoard,
  isValidPosition,
  parseBoard,
  serializeBoard,
  toCoordinate,
  toMatrix,
  toPosition,
} from '../../src/domain/board';
import { InvariantViolationError } from '../../src/domain/invariant';

describe('emptyBoard', () => {
  it('has nine empty cells', () => {
    expect(emptyBoard()).toEqual(Array<null>(CELL_COUNT).fill(null));
  });
});

describe('positions and coordinates', () => {
  it('maps every (row, col) to a unique position and back', () => {
    const seen = new Set<number>();
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const position = toPosition(row, col);
        expect(position).toBe(row * 3 + col);
        expect(toCoordinate(position)).toEqual([row, col]);
        seen.add(position);
      }
    }
    expect(seen.size).toBe(CELL_COUNT);
  });

  it.each([
    ['row below range', -1, 0],
    ['row above range', 3, 0],
    ['column above range (must not wrap into the next row)', 0, 4],
    ['negative column', 0, -1],
    ['fractional row', 0.5, 0],
    ['NaN column', 0, Number.NaN],
  ])('returns -1 for %s', (_reason, row, col) => {
    expect(toPosition(row, col)).toBe(-1);
  });

  it.each([-1, 9, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid position %s',
    (position) => {
      expect(isValidPosition(position)).toBe(false);
    },
  );

  it('throws an invariant violation when converting an invalid position', () => {
    expect(() => toCoordinate(9)).toThrow(InvariantViolationError);
  });
});

describe('serialisation', () => {
  it('round-trips through the persisted string form', () => {
    const serialized = 'X-O-X-O--';
    const board = parseBoard(serialized);

    expect(board).toEqual(['X', null, 'O', null, 'X', null, 'O', null, null]);
    expect(serializeBoard(board)).toBe(serialized);
  });

  it.each([
    ['too short', 'X-O'],
    ['too long', '----------'],
    ['an unknown character', 'X-O-Z----'],
    ['a lowercase mark', 'x--------'],
  ])('rejects a persisted board that is %s', (_reason, serialized) => {
    expect(() => parseBoard(serialized)).toThrow(InvariantViolationError);
  });

  it('refuses to serialise a board of the wrong size', () => {
    expect(() => serializeBoard(['X', null])).toThrow(InvariantViolationError);
  });
});

describe('toMatrix', () => {
  it('lays the flat board out as board[row][col]', () => {
    expect(toMatrix(parseBoard('XO-' + '-X-' + '--O'))).toEqual([
      ['X', 'O', null],
      [null, 'X', null],
      [null, null, 'O'],
    ]);
  });
});

describe('countMarks', () => {
  it('counts occupied cells', () => {
    expect(countMarks(emptyBoard())).toBe(0);
    expect(countMarks(parseBoard('XO-' + '-X-' + '--O'))).toBe(4);
  });
});
