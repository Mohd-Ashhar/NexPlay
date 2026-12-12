import { ERROR_MESSAGES, ErrorCode, moveIntentSchema, type GameStateDto } from '@ttt/shared';
import { describe, expect, it } from 'vitest';

import { InvariantViolationError } from '../../src/domain/invariant';
import { HTTP_STATUS_BY_CODE } from '../../src/http/error-handler';
import { AppError, toApiError } from '../../src/services/errors';

describe('AppError', () => {
  it('defaults to the shared user-facing message for its code', () => {
    const error = new AppError(ErrorCode.NOT_YOUR_TURN);
    expect(error.message).toBe(ERROR_MESSAGES.NOT_YOUR_TURN);
  });
});

describe('toApiError', () => {
  it('passes an AppError through, including attached game state', () => {
    const game = { roomCode: 'ABC234', version: 3 } as GameStateDto;
    const result = toApiError(new AppError(ErrorCode.STALE_STATE, { game }));

    expect(result).toEqual({
      apiError: { code: 'STALE_STATE', message: ERROR_MESSAGES.STALE_STATE, game },
      isInternal: false,
    });
  });

  it('maps a ZodError to VALIDATION_ERROR with field details', () => {
    const parsed = moveIntentSchema.safeParse({ row: 7, col: 0, expectedVersion: 0 });
    const result = toApiError(parsed.error);

    expect(result.isInternal).toBe(false);
    expect(result.apiError.code).toBe('VALIDATION_ERROR');
    expect(result.apiError.details?.map((issue) => issue.path)).toEqual(['row']);
  });

  it.each([
    ['a plain Error', new Error('connection reset by peer')],
    ['a broken invariant', new InvariantViolationError('board corrupted')],
    ['a non-Error value', 'boom'],
  ])('hides %s behind a generic INTERNAL_ERROR', (_case, thrown) => {
    const result = toApiError(thrown);

    expect(result).toEqual({
      apiError: { code: 'INTERNAL_ERROR', message: ERROR_MESSAGES.INTERNAL_ERROR },
      isInternal: true,
    });
  });
});

describe('HTTP_STATUS_BY_CODE', () => {
  it('maps every error code to a 4xx or 5xx status', () => {
    for (const code of Object.values(ErrorCode)) {
      const status = HTTP_STATUS_BY_CODE[code];
      expect(status, code).toBeGreaterThanOrEqual(400);
      expect(status, code).toBeLessThan(600);
    }
  });

  it('uses 409 Conflict for rule violations against the current game state', () => {
    for (const code of [
      'ROOM_FULL',
      'GAME_ALREADY_FINISHED',
      'GAME_NOT_STARTED',
      'NOT_YOUR_TURN',
      'CELL_OCCUPIED',
      'STALE_STATE',
    ] as const) {
      expect(HTTP_STATUS_BY_CODE[code], code).toBe(409);
    }
  });
});
