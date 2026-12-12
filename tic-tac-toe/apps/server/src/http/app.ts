import { API_BASE_PATH } from '@ttt/shared';
import express, { type Express } from 'express';

import type { Logger } from '../lib/logger';
import type { GameService } from '../services/game.service';
import { createErrorHandler, notFoundHandler } from './error-handler';
import { createGamesRouter } from './games.router';
import { createHealthRouter } from './health.router';
import { apiResponseHeaders, corsMiddleware, requestLogger } from './middleware';

export interface AppDeps {
  gameService: GameService;
  checkHealth: () => Promise<void>;
  logger: Logger;
  allowedOrigins: readonly string[];
}

/**
 * Builds the Express application (no network listener), so tests can drive it with Supertest.
 *
 * No body parser is installed: every endpoint is driven by the URL and the Authorization header,
 * so request bodies are never read. That removes a whole class of payload-parsing attack surface.
 */
export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(requestLogger(deps.logger));
  app.use(API_BASE_PATH, apiResponseHeaders, corsMiddleware(deps.allowedOrigins));
  app.use(API_BASE_PATH, createHealthRouter(deps.checkHealth, deps.logger));
  app.use(API_BASE_PATH, createGamesRouter(deps.gameService));

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));
  return app;
}
