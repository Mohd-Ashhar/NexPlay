import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against an already-running stack (by default the Docker Compose setup on
 * http://localhost:8080). Each test drives two or three isolated browser contexts, so every
 * player has their own tab storage, exactly like separate people on separate machines.
 *
 *   docker compose up -d --wait   # in tic-tac-toe/
 *   npm run test:e2e
 *
 * Point E2E_BASE_URL elsewhere to test the Vite dev setup (http://localhost:5173).
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // Same engine, phone-sized viewport and touch: the board must stay playable on a phone.
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
