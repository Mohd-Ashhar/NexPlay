import type { GameStateDto } from './game';

/**
 * Every error the API can return, over REST or a Socket.IO acknowledgement. Clients branch on `code`,
 * never on the message text.
 */
export const ErrorCode = {
  /** Request shape or values failed schema validation. */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** Engine bounds guard; unreachable once schema validation has passed (defence in depth). */
  INVALID_POSITION: 'INVALID_POSITION',
  /** Seat token missing or unknown. */
  UNAUTHORIZED: 'UNAUTHORIZED',
  /** Seat token is valid but belongs to a different game. */
  NOT_A_PLAYER: 'NOT_A_PLAYER',
  /** No game exists for the room code. */
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  /** The requested API route does not exist. */
  NOT_FOUND: 'NOT_FOUND',
  /** Both seats are already taken. */
  ROOM_FULL: 'ROOM_FULL',
  /** The game has ended (X_WON, O_WON or DRAW). */
  GAME_ALREADY_FINISHED: 'GAME_ALREADY_FINISHED',
  /** A move was attempted before the second player joined. */
  GAME_NOT_STARTED: 'GAME_NOT_STARTED',
  /** The seat that moved is not the seat whose turn it is. */
  NOT_YOUR_TURN: 'NOT_YOUR_TURN',
  /** The target cell already holds a mark. */
  CELL_OCCUPIED: 'CELL_OCCUPIED',
  /** The move was based on an outdated version of the game; the latest state is attached. */
  STALE_STATE: 'STALE_STATE',
  /** Unexpected server failure; details are logged server-side only. */
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Default, user-safe message for each error code. */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'The request was invalid.',
  INVALID_POSITION: 'That position is outside the board.',
  UNAUTHORIZED: 'Your seat could not be verified. Please join the game again.',
  NOT_A_PLAYER: 'You are not a player in this game.',
  ROOM_NOT_FOUND: 'No game exists with that room code.',
  NOT_FOUND: 'The requested resource does not exist.',
  ROOM_FULL: 'This game already has two players.',
  GAME_ALREADY_FINISHED: 'This game has already finished.',
  GAME_NOT_STARTED: 'Waiting for the second player to join.',
  NOT_YOUR_TURN: "It's not your turn.",
  CELL_OCCUPIED: 'That cell is already taken.',
  STALE_STATE: 'The board changed before your move arrived. It has been refreshed.',
  INTERNAL_ERROR: 'Something went wrong on the server. Please try again.',
};

/** One failed schema rule, e.g. `{ path: 'row', message: 'Too big: expected number to be <=2' }`. */
export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ApiError {
  code: ErrorCode;
  message: string;
  /** Present on VALIDATION_ERROR. */
  details?: ValidationIssue[];
  /** Present on STALE_STATE so the client can resynchronise without another round trip. */
  game?: GameStateDto;
}

/** JSON body of every non-2xx REST response. */
export interface ApiErrorBody {
  error: ApiError;
}
