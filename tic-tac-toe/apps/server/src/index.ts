import { existsSync } from 'node:fs';

import { ConfigError, loadConfig, type AppConfig } from './config/env';
import { buildServer } from './server';

/** Process entrypoint: load configuration, start the server, shut down gracefully on signals. */

const SHUTDOWN_TIMEOUT_MS = 10_000;

// Local development convenience; real environment variables always take precedence.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

let config: AppConfig;
try {
  config = loadConfig();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

const server = buildServer(config);
const port = await server.listen();
server.logger.info('Server listening', { port, nodeEnv: config.nodeEnv });

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  server.logger.info('Shutting down', { signal });

  const forceExit = setTimeout(() => {
    server.logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  try {
    await server.close();
    process.exit(0);
  } catch (error) {
    server.logger.error('Error during shutdown', { error });
    process.exit(1);
  }
}

process.on('SIGTERM', (signal) => void shutdown(signal));
process.on('SIGINT', (signal) => void shutdown(signal));
