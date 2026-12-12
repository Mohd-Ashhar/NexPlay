import type { HealthResponse } from '@ttt/shared';
import { Router, type Request, type Response } from 'express';

import type { Logger } from '../lib/logger';

/** Liveness plus database reachability; used by the Docker Compose healthcheck. */
export function createHealthRouter(checkHealth: () => Promise<void>, logger: Logger): Router {
  const router = Router();

  router.get('/health', async (_req: Request, res: Response<HealthResponse>) => {
    try {
      await checkHealth();
      res.status(200).json({ status: 'ok' });
    } catch (error) {
      logger.warn('Health check failed', { error });
      res.status(503).json({ status: 'unavailable' });
    }
  });

  return router;
}
