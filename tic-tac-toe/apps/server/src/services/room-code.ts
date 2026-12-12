import { randomInt } from 'node:crypto';

import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@ttt/shared';

/**
 * Generates a random room code from the shared, unambiguous alphabet. Uses the CSPRNG so codes are
 * not predictable from earlier ones. Uniqueness is enforced by the database; the service retries
 * on the (rare) collision.
 */
export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET.charAt(randomInt(ROOM_CODE_ALPHABET.length));
  }
  return code;
}
