import { ERROR_MESSAGES, type ErrorCode } from '@ttt/shared';

import type { ClientErrorCode } from '../api/http-client';

/**
 * User-facing text for every error code. The UI branches on codes, never on server text, so the
 * copy lives in one place. Messages say what happened and what to do next.
 */
const NETWORK_MESSAGE =
  "Can't reach the server. Check your connection; the game reconnects on its own.";

const SEAT_LOST_MESSAGE =
  'Your seat in this game could not be verified. Join again to keep playing.';

/** Wording tuned for this UI; every other code uses the shared default message. */
const OVERRIDES: Partial<Record<ErrorCode, string>> = {
  UNAUTHORIZED: SEAT_LOST_MESSAGE,
  NOT_A_PLAYER: SEAT_LOST_MESSAGE,
  VALIDATION_ERROR: 'That request was not valid. Reload the page and try again.',
  ROOM_FULL: 'Someone else took the last seat. Start a new game instead.',
  GAME_ALREADY_FINISHED: 'This game has already ended. Start a new game to play again.',
};

export function messageFor(code: ClientErrorCode): string {
  if (code === 'NETWORK_ERROR') return NETWORK_MESSAGE;
  return OVERRIDES[code] ?? ERROR_MESSAGES[code];
}
