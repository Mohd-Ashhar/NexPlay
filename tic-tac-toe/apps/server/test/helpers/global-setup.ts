import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

/**
 * Vitest global setup for integration tests.
 *
 * Starts a disposable PostgreSQL container (the same image as docker-compose) and applies the real
 * Prisma migrations, so tests run against the production schema, constraints included. Set
 * DATABASE_URL_TEST to use an existing database instead (e.g. a CI service container).
 */

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

const POSTGRES_IMAGE = 'postgres:17-alpine';
const SERVER_ROOT = resolve(import.meta.dirname, '../..');

let container: StartedPostgreSqlContainer | undefined;

export async function setup(project: TestProject): Promise<void> {
  let databaseUrl = process.env.DATABASE_URL_TEST;

  if (!databaseUrl) {
    try {
      container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
    } catch (error) {
      throw new Error(
        'Integration tests need Docker (Testcontainers starts PostgreSQL). Start Docker, ' +
          'or set DATABASE_URL_TEST to an existing database.',
        { cause: error },
      );
    }
    databaseUrl = container.getConnectionUri();
  }

  // The explicit DATABASE_URL takes precedence over any apps/server/.env file.
  execFileSync('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], {
    cwd: SERVER_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });

  project.provide('databaseUrl', databaseUrl);
}

export async function teardown(): Promise<void> {
  await container?.stop();
}
