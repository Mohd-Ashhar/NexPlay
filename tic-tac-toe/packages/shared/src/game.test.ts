import { describe, expect, it } from 'vitest';

import {
  GAME_STATUSES,
  isTerminalStatus,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type GameStatus,
} from './game';
import { ROOM_CODE_PATTERN } from './schemas';

describe('room code alphabet', () => {
  it('has 31 unique symbols', () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(31);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(ROOM_CODE_ALPHABET.length);
  });

  it.each(['0', 'O', '1', 'I', 'L'])('excludes the ambiguous glyph %s', (glyph) => {
    expect(ROOM_CODE_ALPHABET).not.toContain(glyph);
  });

  it('matches every code built from the alphabet and nothing else', () => {
    for (const symbol of ROOM_CODE_ALPHABET) {
      expect(ROOM_CODE_PATTERN.test(symbol.repeat(ROOM_CODE_LENGTH))).toBe(true);
    }
    expect(ROOM_CODE_PATTERN.test('a'.repeat(ROOM_CODE_LENGTH))).toBe(false);
  });
});

describe('isTerminalStatus', () => {
  const expected: Record<GameStatus, boolean> = {
    WAITING_FOR_PLAYER: false,
    IN_PROGRESS: false,
    X_WON: true,
    O_WON: true,
    DRAW: true,
  };

  it.each(GAME_STATUSES)('classifies %s correctly', (status) => {
    expect(isTerminalStatus(status)).toBe(expected[status]);
  });
});
