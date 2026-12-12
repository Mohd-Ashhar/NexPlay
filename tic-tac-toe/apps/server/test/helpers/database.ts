import { createHash, randomBytes, randomInt } from 'node:crypto';

import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@ttt/shared';
import { inject } from 'vitest';

import { createPrismaClient } from '../../src/db/prisma-client';

/**
 * Test isolation strategy: every test creates its own games with random room codes and only ever
 * inspects those rows. Tests never truncate tables, so files can run in parallel against one
 * database and re-run safely against a persistent DATABASE_URL_TEST.
 */

export function createTestPrisma(maxConnections = 20) {
  return createPrismaClient(inject('databaseUrl'), { maxConnections });
}

export function randomRoomCode(): string {
  return Array.from(
    { length: ROOM_CODE_LENGTH },
    () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)],
  ).join('');
}

/** A realistic token hash: lowercase hex SHA-256 of random bytes. */
export function randomTokenHash(): string {
  return createHash('sha256').update(randomBytes(32)).digest('hex');
}
