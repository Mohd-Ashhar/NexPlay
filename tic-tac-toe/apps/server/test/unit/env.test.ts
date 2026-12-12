import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from '../../src/config/env';

const DATABASE_URL = 'postgresql://ttt:ttt@localhost:5432/tictactoe';

describe('loadConfig', () => {
  it('applies sensible defaults when only DATABASE_URL is set', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      nodeEnv: 'development',
      port: 3000,
      databaseUrl: DATABASE_URL,
      allowedOrigins: [],
      logLevel: 'info',
    });
  });

  it('parses every supported variable', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://user:pw@db:5432/app',
      NODE_ENV: 'production',
      PORT: '8080',
      CLIENT_ORIGIN: 'http://localhost:5173, https://play.example.com',
      LOG_LEVEL: 'warn',
    });

    expect(config).toEqual({
      nodeEnv: 'production',
      port: 8080,
      databaseUrl: 'postgres://user:pw@db:5432/app',
      allowedOrigins: ['http://localhost:5173', 'https://play.example.com'],
      logLevel: 'warn',
    });
  });

  it.each([
    ['DATABASE_URL is missing', {}],
    ['DATABASE_URL is not a postgres URL', { DATABASE_URL: 'mysql://localhost/db' }],
    ['PORT is not a number', { DATABASE_URL, PORT: 'eighty' }],
    ['PORT is out of range', { DATABASE_URL, PORT: '70000' }],
    ['CLIENT_ORIGIN is not an http(s) origin', { DATABASE_URL, CLIENT_ORIGIN: 'ftp://files' }],
    ['LOG_LEVEL is unknown', { DATABASE_URL, LOG_LEVEL: 'verbose' }],
  ])('fails fast with a readable ConfigError when %s', (_case, env) => {
    expect(() => loadConfig(env)).toThrow(ConfigError);
    expect(() => loadConfig(env)).toThrow(/Invalid server configuration/);
  });
});
