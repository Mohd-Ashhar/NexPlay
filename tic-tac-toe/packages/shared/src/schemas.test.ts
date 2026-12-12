import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { PLAYER_TOKEN_LENGTH, ROOM_CODE_LENGTH } from './game';
import {
  moveIntentSchema,
  playerTokenSchema,
  roomCodeParamsSchema,
  roomCodeSchema,
  socketAuthSchema,
  toValidationIssues,
} from './schemas';

/** A syntactically valid seat token: 43 base64url characters. */
const VALID_TOKEN = 'Ab3_-'.padEnd(PLAYER_TOKEN_LENGTH, 'x');

describe('roomCodeSchema', () => {
  it('accepts a valid code unchanged', () => {
    expect(roomCodeSchema.parse('ABC234')).toBe('ABC234');
  });

  it('normalises surrounding whitespace and lower case', () => {
    expect(roomCodeSchema.parse('  abc234 ')).toBe('ABC234');
  });

  it.each([
    ['contains O', 'ABCDEO'],
    ['contains zero', 'ABCDE0'],
    ['contains I', 'ABCDEI'],
    ['contains one', 'ABCDE1'],
    ['contains L', 'ABCDEL'],
    ['too short', 'ABC23'],
    ['too long', 'ABC2345'],
    ['contains a symbol', 'ABC-23'],
    ['is empty', ''],
  ])('rejects a code that %s', (_reason, code) => {
    expect(roomCodeSchema.safeParse(code).success).toBe(false);
  });

  it('rejects non-string input', () => {
    expect(roomCodeSchema.safeParse(123456).success).toBe(false);
    expect(roomCodeSchema.safeParse(undefined).success).toBe(false);
  });

  it('explains the expected format in its error message', () => {
    const result = roomCodeSchema.safeParse('bad');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain(`${ROOM_CODE_LENGTH} characters`);
  });
});

describe('moveIntentSchema', () => {
  it('accepts every in-bounds cell', () => {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        expect(moveIntentSchema.safeParse({ row, col, expectedVersion: 0 }).success).toBe(true);
      }
    }
  });

  it.each([
    ['row above the board', { row: 3, col: 0, expectedVersion: 1 }],
    ['negative column', { row: 0, col: -1, expectedVersion: 1 }],
    ['fractional row', { row: 1.5, col: 0, expectedVersion: 1 }],
    ['numeric string row', { row: '1', col: 0, expectedVersion: 1 }],
    ['missing expectedVersion', { row: 0, col: 0 }],
    ['negative expectedVersion', { row: 0, col: 0, expectedVersion: -1 }],
    ['fractional expectedVersion', { row: 0, col: 0, expectedVersion: 0.5 }],
    ['NaN column', { row: 0, col: Number.NaN, expectedVersion: 0 }],
  ])('rejects %s', (_reason, payload) => {
    expect(moveIntentSchema.safeParse(payload).success).toBe(false);
  });

  it.each([
    ['board', { board: [['X', null, null]] }],
    ['symbol', { symbol: 'X' }],
    ['currentTurn', { currentTurn: 'O' }],
    ['roomCode', { roomCode: 'ABC234' }],
  ])(
    'rejects a payload that also tries to send %s (client never controls state)',
    (_key, extra) => {
      const result = moveIntentSchema.safeParse({ row: 0, col: 0, expectedVersion: 0, ...extra });
      expect(result.success).toBe(false);
    },
  );

  it('rejects a non-object payload', () => {
    expect(moveIntentSchema.safeParse(null).success).toBe(false);
    expect(moveIntentSchema.safeParse('0,0').success).toBe(false);
  });
});

describe('playerTokenSchema', () => {
  it('accepts a 43-character base64url token', () => {
    expect(playerTokenSchema.safeParse(VALID_TOKEN).success).toBe(true);
  });

  it.each([
    ['too short', VALID_TOKEN.slice(1)],
    ['too long', `${VALID_TOKEN}x`],
    ['standard base64 characters', VALID_TOKEN.slice(1) + '+'],
    ['padding', VALID_TOKEN.slice(1) + '='],
    ['whitespace', ` ${VALID_TOKEN.slice(1)}`],
  ])('rejects a token that is %s', (_reason, token) => {
    expect(playerTokenSchema.safeParse(token).success).toBe(false);
  });
});

describe('socketAuthSchema', () => {
  it('accepts a room code and token, normalising the room code', () => {
    expect(socketAuthSchema.parse({ roomCode: 'abc234', playerToken: VALID_TOKEN })).toEqual({
      roomCode: 'ABC234',
      playerToken: VALID_TOKEN,
    });
  });

  it('rejects a missing token or unexpected keys', () => {
    expect(socketAuthSchema.safeParse({ roomCode: 'ABC234' }).success).toBe(false);
    expect(
      socketAuthSchema.safeParse({ roomCode: 'ABC234', playerToken: VALID_TOKEN, symbol: 'X' })
        .success,
    ).toBe(false);
  });
});

describe('roomCodeParamsSchema', () => {
  it('validates and normalises the Express route parameter', () => {
    expect(roomCodeParamsSchema.parse({ roomCode: 'xyz789' })).toEqual({ roomCode: 'XYZ789' });
    expect(roomCodeParamsSchema.safeParse({ roomCode: 'nope' }).success).toBe(false);
  });
});

describe('toValidationIssues', () => {
  /** Narrows a safeParse result to its error, failing the test if validation unexpectedly passed. */
  function issuesOf(result: { success: true } | { success: false; error: z.ZodError }) {
    if (result.success) throw new Error('Expected validation to fail');
    return toValidationIssues(result.error);
  }

  it('flattens issues into path/message pairs', () => {
    const issues = issuesOf(moveIntentSchema.safeParse({ row: 9, col: 0 }));

    expect(issues.map((issue) => issue.path).sort()).toEqual(['expectedVersion', 'row']);
    expect(issues.every((issue) => issue.message.length > 0)).toBe(true);
  });

  it('joins nested paths with dots', () => {
    const nested = z.object({ outer: z.object({ inner: z.int() }) });
    const issues = issuesOf(nested.safeParse({ outer: { inner: 'x' } }));

    expect(issues[0]?.path).toBe('outer.inner');
  });
});
