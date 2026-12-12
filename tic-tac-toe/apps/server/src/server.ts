import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Express } from 'express';

import type { AppConfig } from './config/env';
import { createPrismaClient, type PrismaClient } from './db/prisma-client';
import { createApp } from './http/app';
import { createLogger, type Logger } from './lib/logger';
import { createSocketServer, registerGameGateway } from './realtime/game-gateway';
import { PresenceTracker } from './realtime/presence-tracker';
import { SocketGamePublisher } from './realtime/socket-game-publisher';
import type { GameServer } from './realtime/types';
import { GameRepository } from './repositories/game.repository';
import { GameService } from './services/game.service';

export interface ServerHandle {
  readonly app: Express;
  readonly httpServer: Server;
  readonly io: GameServer;
  readonly prisma: PrismaClient;
  readonly gameService: GameService;
  readonly presence: PresenceTracker;
  readonly logger: Logger;
  /** Starts listening; resolves with the bound port (useful with port 0 in tests). */
  listen(port?: number): Promise<number>;
  /**
   * Graceful stop: disconnects sockets, closes the HTTP server (idle keep-alive connections are
   * dropped by Node; in-flight requests finish), then releases the database pool.
   */
  close(): Promise<void>;
}

/**
 * Composition root: the only place where concrete implementations are chosen and wired together.
 * Everything else receives its collaborators through constructors, which keeps it testable.
 *
 * REST and Socket.IO share one HTTP server and port, and both call the same GameService, so the
 * rules live in exactly one place whichever transport a request arrives on.
 */
export function buildServer(config: AppConfig, options: { logger?: Logger } = {}): ServerHandle {
  const logger = options.logger ?? createLogger(config.logLevel);
  const prisma = createPrismaClient(config.databaseUrl);
  const repository = new GameRepository(prisma);

  // Socket.IO is created unattached so the service can publish through it before the HTTP server
  // (which needs the Express app, which needs the service) exists.
  const io = createSocketServer(config.allowedOrigins);
  const presence = new PresenceTracker();
  const gameService = new GameService({
    repository,
    publisher: new SocketGamePublisher(io),
    presence,
    logger,
  });
  registerGameGateway(io, { gameService, presence, logger });

  const app = createApp({
    gameService,
    logger,
    allowedOrigins: config.allowedOrigins,
    checkHealth: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
  });
  const httpServer = createServer(app);
  io.attach(httpServer);

  return {
    app,
    httpServer,
    io,
    prisma,
    gameService,
    presence,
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
      // Closes every socket, the engine and the attached HTTP server (resolves even if the server
      // never listened). Node >= 19 also drops idle keep-alive connections on close.
      await io.close();
      await prisma.$disconnect();
    },
  };
}
