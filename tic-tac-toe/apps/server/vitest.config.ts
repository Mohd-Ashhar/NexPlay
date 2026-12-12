import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['test/unit/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.test.ts'],
          // Starts PostgreSQL via Testcontainers and applies the real migrations once per run.
          globalSetup: ['test/helpers/global-setup.ts'],
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/generated/**',
        // Process entrypoint (env loading, signals, process.exit). Its wiring is covered through
        // buildServer() in test/integration/server.test.ts; the process itself by the Docker run.
        'src/index.ts',
      ],
      reporter: ['text', 'html'],
      thresholds: {
        // The game rules are pure and small: every line and branch must be exercised.
        'src/domain/**/*.ts': { lines: 100, branches: 100, functions: 100, statements: 100 },
      },
    },
  },
});
