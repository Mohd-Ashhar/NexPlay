import { z } from 'zod';

import type { ValidationIssue } from './errors';
import { BOARD_SIZE, PLAYER_TOKEN_LENGTH, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './game';

/**
 * Runtime validation for everything that crosses the network boundary. The server validates every
 * inbound payload with these schemas; the client reuses them for instant form feedback.
 *
 * Patterns are derived from the constants in game.ts so the alphabet, length and regex cannot drift.
 */
export const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);
export const PLAYER_TOKEN_PATTERN = new RegExp(`^[A-Za-z0-9_-]{${PLAYER_TOKEN_LENGTH}}$`);

/** Accepts user-typed codes such as " abc234 " and normalises them to "ABC234". */
export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(ROOM_CODE_PATTERN, {
    error: `Room code must be ${ROOM_CODE_LENGTH} characters (letters and digits 2-9, excluding I, L and O).`,
  });

export const playerTokenSchema = z
  .string()
  .regex(PLAYER_TOKEN_PATTERN, { error: 'Malformed player token.' });

const boardIndexSchema = z
  .int()
  .min(0)
  .max(BOARD_SIZE - 1);

/**
 * A move *intent*. It carries only where the player wants to play and which game version they saw.
 * The player's symbol comes from their authenticated seat, and the resulting board is computed by
 * the server. The object is strict: a client that tries to send `board`, `symbol` or `currentTurn`
 * is rejected outright.
 */
export const moveIntentSchema = z.strictObject({
  row: boardIndexSchema,
  col: boardIndexSchema,
  /** The `version` of the GameStateDto the client based this move on (optimistic concurrency). */
  expectedVersion: z.int().nonnegative(),
});
export type MoveIntent = z.infer<typeof moveIntentSchema>;

/** Socket.IO handshake `auth` payload: binds one connection to one seat in one game. */
export const socketAuthSchema = z.strictObject({
  roomCode: roomCodeSchema,
  playerToken: playerTokenSchema,
});
export type SocketAuth = z.infer<typeof socketAuthSchema>;

/** Express route params for `/api/games/:roomCode/...`. */
export const roomCodeParamsSchema = z.strictObject({
  roomCode: roomCodeSchema,
});

/** Flattens a ZodError into the transport-neutral `details` array of an ApiError. */
export function toValidationIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map((segment) => String(segment)).join('.'),
    message: issue.message,
  }));
}
