import {
  ERROR_MESSAGES,
  ErrorCode,
  toValidationIssues,
  type ApiError,
  type GameStateDto,
  type ValidationIssue,
} from '@ttt/shared';
import { ZodError } from 'zod';

/**
 * An expected, client-facing failure (room full, not your turn, ...). Transport adapters (REST,
 * Socket.IO) translate it into their own envelope; the service layer never knows about HTTP.
 */
export class AppError extends Error {
  override readonly name = 'AppError';
  readonly code: ErrorCode;
  readonly details: ValidationIssue[] | undefined;
  readonly game: GameStateDto | undefined;

  constructor(
    code: ErrorCode,
    options: { message?: string; details?: ValidationIssue[]; game?: GameStateDto } = {},
  ) {
    super(options.message ?? ERROR_MESSAGES[code]);
    this.code = code;
    this.details = options.details;
    this.game = options.game;
  }
}

/**
 * Converts any thrown value into the public ApiError shape.
 *
 * - AppError: passed through (code, message, optional details / latest game state).
 * - ZodError: VALIDATION_ERROR with per-field details.
 * - Anything else (bugs, broken invariants, database outages): INTERNAL_ERROR with a generic
 *   message. `isInternal` tells the caller to log the original error; it is never sent to clients.
 */
export function toApiError(error: unknown): { apiError: ApiError; isInternal: boolean } {
  if (error instanceof AppError) {
    return {
      apiError: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
        ...(error.game ? { game: error.game } : {}),
      },
      isInternal: false,
    };
  }

  if (error instanceof ZodError) {
    return {
      apiError: {
        code: ErrorCode.VALIDATION_ERROR,
        message: ERROR_MESSAGES.VALIDATION_ERROR,
        details: toValidationIssues(error),
      },
      isInternal: false,
    };
  }

  return {
    apiError: { code: ErrorCode.INTERNAL_ERROR, message: ERROR_MESSAGES.INTERNAL_ERROR },
    isInternal: true,
  };
}
