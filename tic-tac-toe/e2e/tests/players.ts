import {
  test as base,
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';

/**
 * Fixtures and page helpers written against what a player sees: accessible roles and names,
 * never CSS selectors or test IDs. If these break, the UI broke for real users too.
 */

export interface Player {
  context: BrowserContext;
  page: Page;
}

/**
 * `newPlayer()` opens a separate browser context (its own tab storage, so its own seat, like a
 * different person). Contexts created by hand do not inherit the project's settings, so the base
 * URL and device (viewport, touch, mobile) are passed explicitly. All are closed after the test.
 *
 * Every player's page must finish the test without console errors or uncaught exceptions. With a
 * strict Content-Security-Policy, a blocked script, style or WebSocket only shows up there.
 */
export const test = base.extend<{ newPlayer: () => Promise<Player> }>({
  newPlayer: async (
    { browser, baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor },
    use,
  ) => {
    const contexts: BrowserContext[] = [];
    const problems: string[] = [];

    await use(async () => {
      const context = await browser.newContext({
        baseURL,
        viewport,
        isMobile,
        hasTouch,
        userAgent,
        deviceScaleFactor,
      });
      contexts.push(context);
      const page = await context.newPage();
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
      return { context, page };
    });

    await Promise.all(contexts.map((context) => context.close()));
    expect(problems, 'browser console errors').toEqual([]);
  },
});

export { expect };

export function heading(page: Page): Locator {
  return page.getByRole('heading', { level: 1 });
}

export function cell(page: Page, row: number, col: number): Locator {
  return page
    .getByRole('group', { name: 'Game board' })
    .getByRole('button', { name: new RegExp(`^Row ${row}, column ${col}:`) });
}

/** Starts a game from the home page; returns the shareable invite URL. */
export async function startGame(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a new game' }).click();
  await expect(heading(page)).toHaveText('Waiting for an opponent');
  await expect(page.getByRole('status')).toHaveText('Connected');
  return page.url();
}

/** Opens an invite link and takes the open seat. */
export async function joinByLink(page: Page, inviteUrl: string): Promise<void> {
  await page.goto(inviteUrl);
  await expect(heading(page)).toHaveText('Join this game');
  await page.getByRole('button', { name: 'Join as O' }).click();
  await expect(page.getByRole('status')).toHaveText('Connected');
}

/**
 * Plays a move and waits until the server has accepted it, i.e. the cell shows the mark.
 * Rows and columns are 1-based, as they are announced to players.
 */
export async function play(page: Page, row: number, col: number): Promise<void> {
  const target = cell(page, row, col);
  await expect(target).toHaveAttribute('aria-disabled', 'false');
  await target.click();
  await expect(target).toHaveAccessibleName(new RegExp(`^Row ${row}, column ${col}: [XO]$`));
}

export function roomCodeOf(inviteUrl: string): string {
  const code = new URL(inviteUrl).pathname.split('/').pop();
  if (!code) throw new Error(`No room code in ${inviteUrl}`);
  return code;
}
