import { createHash, randomBytes } from 'node:crypto';

import { playerTokenSchema } from '@ttt/shared';

/**
 * Seat tokens are the only credential in the system: whoever holds a token acts as that seat.
 *
 * - Generation: 32 bytes from the OS CSPRNG (256 bits), encoded as unpadded base64url (43 chars).
 * - Storage: only the SHA-256 digest is persisted, so a database leak does not let anyone
 *   impersonate a player. A fast hash is appropriate here (unlike passwords) because the input is
 *   high-entropy random data that cannot be brute-forced.
 * - Lookup: by digest through a unique index, so there is no secret-dependent string comparison
 *   in application code.
 */

export function generateSeatToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSeatToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Extracts a well-formed seat token from an `Authorization: Bearer <token>` header. The scheme is
 * case-insensitive (RFC 9110). Returns null for a missing or malformed header; callers treat that
 * exactly like an anonymous request.
 */
export function parseBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  const candidate = match?.[1];
  return candidate !== undefined && playerTokenSchema.safeParse(candidate).success
    ? candidate
    : null;
}
