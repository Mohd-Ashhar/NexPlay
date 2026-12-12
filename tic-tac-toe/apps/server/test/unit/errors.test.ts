import { ERROR_MESSAGES, ErrorCode, moveIntentSchema, type GameStateDto } from '@ttt/shared';
import { describe, expect, it } from 'vitest';

import { InvariantViolationError } from '../../src/domain/invariant';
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
