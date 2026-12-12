import { ERROR_MESSAGES, ErrorCode, type ApiErrorBody } from '@ttt/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';

import type { Logger } from '../lib/logger';
import { toApiError } from '../services/errors';

/**
 * HTTP status for every error code. Typed as a full Record so adding an ErrorCode without
 * choosing its status is a compile error.
 */
export const HTTP_STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  INVALID_POSITION: 400,
  UNAUTHORIZED: 401,
  NOT_A_PLAYER: 403,
  ROOM_NOT_FOUND: 404,
  NOT_FOUND: 404,
  ROOM_FULL: 409,
  GAME_ALREADY_FINISHED: 409,
  GAME_NOT_STARTED: 409,
  NOT_YOUR_TURN: 409,
  CELL_OCCUPIED: 409,
  STALE_STATE: 409,
  INTERNAL_ERROR: 500,
};

/** JSON 404 for unknown routes, in the same envelope as every other error. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  const body: ApiErrorBody = {
    error: { code: ErrorCode.NOT_FOUND, message: ERROR_MESSAGES.NOT_FOUND },
  };
  res.status(404).json(body);
};

/**
 * Last middleware in the chain. Expected failures become their documented status and code.
 * Unexpected ones are logged in full server-side and returned as a generic 500, so stack traces
 * and internal messages never reach the client.
 */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const { apiError, isInternal } = toApiError(error);
    if (isInternal) {
      logger.error('Unhandled request error', { method: req.method, path: req.path, error });
    }
    const body: ApiErrorBody = { error: apiError };
    res.status(HTTP_STATUS_BY_CODE[apiError.code]).json(body);
  };
}
