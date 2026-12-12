import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Express } from 'express';

import type { AppConfig } from './config/env';
import { createPrismaClient, type PrismaClient } from './db/prisma-client';
import { createApp } from './http/app';
import { createLogger, type Logger } from './lib/logger';
import { GameRepository } from './repositories/game.repository';
import { GameService } from './services/game.service';

export interface ServerHandle {
  readonly app: Express;
  readonly httpServer: Server;
  readonly prisma: PrismaClient;
  readonly gameService: GameService;
  readonly logger: Logger;
  /** Starts listening; resolves with the bound port (useful with port 0 in tests). */
  listen(port?: number): Promise<number>;
  /** Stops accepting connections, then releases the database pool. */
  close(): Promise<void>;
}

/**
 * Composition root: the only place where concrete implementations are chosen and wired together.
 * Everything else receives its collaborators through constructors, which keeps it testable.
 */
export function buildServer(config: AppConfig, options: { logger?: Logger } = {}): ServerHandle {
  const logger = options.logger ?? createLogger(config.logLevel);
  const prisma = createPrismaClient(config.databaseUrl);
  const repository = new GameRepository(prisma);
  const gameService = new GameService({ repository, logger });

  const app = createApp({
    gameService,
    logger,
    allowedOrigins: config.allowedOrigins,
    checkHealth: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
  });
  const httpServer = createServer(app);

  return {
    app,
    httpServer,
    prisma,
    gameService,
    logger,

    listen: (port = config.port) =>
      new Promise<number>((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, () => {
          httpServer.off('error', reject);
          resolve((httpServer.address() as AddressInfo).port);
        });
      }),

    close: async () => {
      if (httpServer.listening) {
        await new Promise<void>((resolve, reject) => {
          httpServer.close((error) => {
            if (error) reject(error);
            else resolve();
          });
          httpServer.closeIdleConnections();
        });
      }
      await prisma.$disconnect();
    },
  };
}
