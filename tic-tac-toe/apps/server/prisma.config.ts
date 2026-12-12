import { existsSync } from 'node:fs';

import { defineConfig } from 'prisma/config';

// Prisma 7 no longer reads .env files implicitly. Load one if present, using Node's built-in loader
// (no dotenv dependency). Real environment variables always take precedence.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  // Read directly rather than via `env()` so commands that do not touch the database
  // (e.g. `prisma generate` during a clean install or Docker build) work without DATABASE_URL.
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
