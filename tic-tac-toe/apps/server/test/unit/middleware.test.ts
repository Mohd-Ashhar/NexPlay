import express, { Router } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { requestLogger } from '../../src/http/middleware';
import type { Logger } from '../../src/lib/logger';

function recordingLogger() {
  const info = vi.fn<Logger['info']>();
  const logger: Logger = { debug: vi.fn(), info, warn: vi.fn(), error: vi.fn() };
  return { logger, info };
}

/** An app shaped like the real one: the logger at the top, routes in a router mounted at /api. */
function appWith(logger: Logger) {
  const app = express();
  app.use(requestLogger(logger));
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api', router);
  return app;
}

describe('requestLogger', () => {
  it('logs the full path of a request served by a mounted router', async () => {
    const { logger, info } = recordingLogger();
    await request(appWith(logger)).get('/api/health').expect(200);

    expect(info).toHaveBeenCalledWith(
      'http_request',
      expect.objectContaining({ method: 'GET', path: '/api/health', status: 200 }),
    );
  });

  it('never logs query strings or headers (the Authorization header carries the seat token)', async () => {
    const { logger, info } = recordingLogger();
    await request(appWith(logger))
      .get('/api/health?debug=1')
      .set('Authorization', `Bearer ${'s'.repeat(43)}`)
      .expect(200);

    const [, context] = info.mock.calls[0] ?? [];
    expect(context).toEqual({
      method: 'GET',
      path: '/api/health',
      status: 200,
      durationMs: expect.any(Number) as number,
    });
    expect(JSON.stringify(context)).not.toContain('s'.repeat(43));
  });
});
