import { ROOM_CODE_ALPHABET, roomCodeSchema } from '@ttt/shared';
import { describe, expect, it } from 'vitest';

import { generateRoomCode } from '../../src/services/room-code';

describe('generateRoomCode', () => {
  const codes = Array.from({ length: 2_000 }, generateRoomCode);

  it('always produces a code the shared schema accepts unchanged', () => {
    for (const code of codes) {
      expect(roomCodeSchema.parse(code)).toBe(code);
    }
  });

  it('draws from the whole alphabet (no stuck or missing symbols)', () => {
    const used = new Set(codes.join(''));
    expect(new Set(ROOM_CODE_ALPHABET)).toEqual(used);
  });

  it('rarely repeats', () => {
    // 2,000 draws from ~8.9e8 codes: P(any collision) ≈ 0.2%. More than one would indicate a bug.
    expect(codes.length - new Set(codes).size).toBeLessThanOrEqual(1);
  });
});
