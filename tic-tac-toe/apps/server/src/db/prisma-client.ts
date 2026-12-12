import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../generated/prisma/client';

export interface PrismaClientOptions {
  /** Maximum connections in the pg pool (default 10). */
  maxConnections?: number;
}

/**
 * Creates a Prisma client backed by the `pg` driver adapter (Prisma 7's Rust-free query compiler).
 * The caller owns the client's lifecycle and must call `$disconnect()` on shutdown.
 */
export function createPrismaClient(databaseUrl: string, options: PrismaClientOptions = {}) {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    max: options.maxConnections ?? 10,
  });
  return new PrismaClient({ adapter });
}

export type { PrismaClient };
