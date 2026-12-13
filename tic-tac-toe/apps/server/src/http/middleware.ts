import type { RequestHandler } from 'express';

import type { Logger } from '../lib/logger';

/**
 * Cross-origin access for an explicit allowlist only. In the shipped setup the SPA and API share
 * one origin (nginx in Docker, the Vite proxy in development), so the allowlist is normally empty
 * and browsers enforce same-origin. Auth uses the Authorization header, not cookies, so
 * credentials mode is never enabled.
 */
export function corsMiddleware(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);

  return (req, res, next) => {
    if (allowed.size > 0) res.vary('Origin');

    const origin = req.get('origin');
    if (origin && allowed.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      if (req.method === 'OPTIONS') {
        res.set('Access-Control-Allow-Methods', 'GET, POST');
        res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.set('Access-Control-Max-Age', '600');
        res.status(204).end();
        return;
      }
    }
    next();
  };
}

/** Game state changes constantly: never let a browser or proxy cache an API response. */
export const apiResponseHeaders: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  next();
};

/**
 * One log line per request. Deliberately logs only method, path, status and duration: never
 * headers (Authorization carries the seat token) and never query strings.
 */
export function requestLogger(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    // Captured now: Express rewrites req.url/req.path inside mounted routers (e.g. "/health" for
    // "/api/health"), so by 'finish' they no longer describe the full request.
    const path = req.originalUrl.split('?')[0] ?? req.originalUrl;
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      logger.info('http_request', {
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
      });
    });
    next();
  };
}
