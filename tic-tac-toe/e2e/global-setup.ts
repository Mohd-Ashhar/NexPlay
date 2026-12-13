import type { FullConfig } from '@playwright/test';

/** Fails fast, with instructions, when the stack under test is not running. */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL ?? 'http://localhost:8080';
  const healthUrl = new URL('/api/health', baseURL).toString();

  try {
    const response = await fetch(healthUrl);
    if (response.ok) return;
    throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    throw new Error(
      `End-to-end tests need the app running at ${baseURL} (${healthUrl} failed: ${String(error)}).\n` +
        'Start it with `docker compose up -d --wait` in tic-tac-toe/, or set E2E_BASE_URL.',
      { cause: error },
    );
  }
}
