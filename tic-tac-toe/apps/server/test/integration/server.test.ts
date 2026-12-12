import type { CreateGameResponse, HealthResponse } from '@ttt/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { inject } from 'vitest';

import type { AppConfig } from '../../src/config/env';
import { silentLogger } from '../../src/lib/logger';
import { buildServer, type ServerHandle } from '../../src/server';

/** Exercises the composition root over a real TCP socket, the way production runs it. */

const config: AppConfig = {
  nodeEnv: 'test',
  port: 0,
  databaseUrl: inject('databaseUrl'),
  allowedOrigins: [],
  logLevel: 'silent',
};

const started: ServerHandle[] = [];

function startServer() {
  const server = buildServer(config, { logger: silentLogger });
  started.push(server);
  return server;
}

afterEach(async () => {
  await Promise.all(started.splice(0).map((server) => server.close()));
});

describe('buildServer', () => {
  it('serves the API over HTTP on the port it reports', async () => {
    const server = startServer();
    const port = await server.listen(0);
    const base = `http://127.0.0.1:${port}`;

    const health = await fetch(`${base}/api/health`);
    expect(health.status).toBe(200);
    expect((await health.json()) as HealthResponse).toEqual({ status: 'ok' });

    const created = await fetch(`${base}/api/games`, { method: 'POST' });
    expect(created.status).toBe(201);
    expect(((await created.json()) as CreateGameResponse).you).toEqual({ symbol: 'X' });
  });

  it('stops accepting connections after close()', async () => {
    const server = startServer();
    const port = await server.listen(0);

    await server.close();
    started.splice(started.indexOf(server), 1);

    expect(server.httpServer.listening).toBe(false);
    await expect(fetch(`http://127.0.0.1:${port}/api/health`)).rejects.toThrow();
  });

  it('rejects listen() when the port is already in use', async () => {
    const first = startServer();
    const port = await first.listen(0);

    await expect(startServer().listen(port)).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });

  it('can be closed without ever listening (releases the database pool)', async () => {
    const server = buildServer(config, { logger: silentLogger });
    await expect(server.close()).resolves.toBeUndefined();
  });
});
