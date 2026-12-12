import { z } from 'zod';

import { LOG_LEVELS } from '../lib/logger';

/**
 * Server configuration, validated once at startup. A misconfigured server fails immediately with a
 * readable message instead of failing later on first use.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65_535).default(3000),
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: 'DATABASE_URL must be a postgres:// or postgresql:// URL',
  }),
  /**
   * Comma-separated browser origins allowed to call the API cross-origin. Empty (default) means
   * same-origin only, which is how the app is served (nginx in Docker, Vite proxy in development).
   */
  CLIENT_ORIGIN: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    )
    .pipe(
      z.array(
        z.url({ protocol: /^https?$/, error: 'CLIENT_ORIGIN entries must be http(s) origins' }),
      ),
    ),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  allowedOrigins: readonly string[];
  logLevel: (typeof LOG_LEVELS)[number];
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new ConfigError(`Invalid server configuration:\n${problems}`);
  }

  const { NODE_ENV, PORT, DATABASE_URL, CLIENT_ORIGIN, LOG_LEVEL } = parsed.data;
  return {
    nodeEnv: NODE_ENV,
    port: PORT,
    databaseUrl: DATABASE_URL,
    allowedOrigins: CLIENT_ORIGIN,
    logLevel: LOG_LEVEL,
  };
}
