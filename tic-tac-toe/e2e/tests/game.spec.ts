import { cell, expect, heading, joinByLink, play, roomCodeOf, startGame, test } from './players';

/**
 * The assignment's requirements, checked the way players experience them: real browsers, real
 * server, real database, nothing mocked.
 */

test.describe('playing a game', () => {
  test('two players in separate browsers play to an X win and both see the result', async ({
    newPlayer,
  }) => {
    const x = await newPlayer();
    const o = await newPlayer();

    const invite = await startGame(x.page);
    await expect(x.page.getByLabel('Invite link')).toHaveValue(invite);
    await joinByLink(o.page, invite);

    // X is assigned to the creator and moves first; each player sees whose turn it is.
    await expect(heading(x.page)).toHaveText('Your turn');
    await expect(heading(o.page)).toHaveText("X's turn");
    await expect(cell(o.page, 2, 2)).toHaveAttribute('aria-disabled', 'true');

    await play(x.page, 1, 1);
    // Real-time sync: O sees X's mark without refreshing.
    await expect(cell(o.page, 1, 1)).toHaveAccessibleName('Row 1, column 1: X');
    await play(o.page, 2, 1);
    await play(x.page, 1, 2);
    await play(o.page, 2, 2);
    await play(x.page, 1, 3);

    await expect(heading(x.page)).toHaveText('You won');
    await expect(heading(o.page)).toHaveText('You lost');
    for (const { page } of [x, o]) {
      await expect(page.getByTestId('winning-stroke')).toBeVisible();
      await expect(cell(page, 3, 3)).toHaveAttribute('aria-disabled', 'true');
    }

    // A finished game offers a fresh one.
    await x.page.getByRole('button', { name: 'Start a new game' }).click();
    await expect(heading(x.page)).toHaveText('Waiting for an opponent');
    expect(x.page.url()).not.toBe(invite);
  });

  test('a full board without a line is reported as a draw to both players', async ({
    newPlayer,
  }) => {
    const x = await newPlayer();
    const o = await newPlayer();
    await joinByLink(o.page, await startGame(x.page));

    // Final board:  X O X / X O O / O X X
    const moves: [typeof x, number, number][] = [
      [x, 1, 1],
      [o, 1, 2],
      [x, 1, 3],
      [o, 2, 2],
      [x, 2, 1],
      [o, 2, 3],
      [x, 3, 2],
      [o, 3, 1],
      [x, 3, 3],
    ];
    for (const [player, row, col] of moves) await play(player.page, row, col);

    await expect(heading(x.page)).toHaveText("It's a draw");
    await expect(heading(o.page)).toHaveText("It's a draw");
  });
});

test.describe('invalid moves', () => {
  test('playing out of turn or on a taken square shows the error the server returns', async ({
    newPlayer,
  }) => {
    const x = await newPlayer();
    const o = await newPlayer();
    await joinByLink(o.page, await startGame(x.page));

    // Cells that are not a legal move are aria-disabled, which Playwright treats as not clickable,
    // but a real click on them still reaches the page, so force the click as a player's mouse would.
    // O tries to move first: the server rejects it, the board is unchanged.
    await cell(o.page, 2, 2).click({ force: true });
    await expect(o.page.getByRole('alert')).toHaveText(/It's not your turn\./);
    await expect(cell(o.page, 2, 2)).toHaveAccessibleName('Row 2, column 2: empty');

    await play(x.page, 1, 1);

    // O tries the square X just took.
    await cell(o.page, 1, 1).click({ force: true });
    await expect(o.page.getByRole('alert')).toHaveText(/That cell is already taken\./);
    await expect(cell(o.page, 1, 1)).toHaveAccessibleName('Row 1, column 1: X');

    // The game carries on normally after the errors.
    await play(o.page, 2, 2);
    await expect(heading(x.page)).toHaveText('Your turn');
  });
});

test.describe('joining', () => {
  test('a friend can join by typing the room code on the start page', async ({ newPlayer }) => {
    const x = await newPlayer();
    const o = await newPlayer();
    const code = roomCodeOf(await startGame(x.page));

    await o.page.goto('/');
    await o.page.getByLabel('Have a room code?').fill(code.toLowerCase());
    await o.page.getByRole('button', { name: 'Join game' }).click();

    // The seat is taken without a second click, and the host is told instantly.
    await expect(heading(o.page)).toHaveText("X's turn");
    await expect(heading(x.page)).toHaveText('Your turn');
  });

  test('a third visitor sees the game is full and cannot play', async ({ newPlayer }) => {
    const x = await newPlayer();
    const o = await newPlayer();
    const visitor = await newPlayer();
    const invite = await startGame(x.page);
    await joinByLink(o.page, invite);

    await visitor.page.goto(invite);

    await expect(heading(visitor.page)).toHaveText('This game is full');
    await expect(cell(visitor.page, 1, 1)).toHaveAttribute('aria-disabled', 'true');
    await expect(visitor.page.getByRole('button', { name: 'Join as O' })).toHaveCount(0);
  });

  test('an unknown room code is explained, with a way back', async ({ page }) => {
    await page.goto('/game/ZZZZZZ');

    await expect(heading(page)).toHaveText('No game with code ZZZZZZ');
    await page.getByRole('link', { name: 'Go to the start page' }).click();
    await expect(heading(page)).toHaveText('Tic Tac Toe');
  });
});

test.describe('recovery', () => {
  test('a player who refreshes mid-game gets their seat and the board back', async ({
    newPlayer,
  }) => {
    const x = await newPlayer();
    const o = await newPlayer();
    await joinByLink(o.page, await startGame(x.page));
    await play(x.page, 2, 2);
    await play(o.page, 1, 1);

    await o.page.reload();

    await expect(heading(o.page)).toHaveText("X's turn");
    await expect(o.page.getByText(/^You're O\./)).toBeVisible();
    await expect(cell(o.page, 2, 2)).toHaveAccessibleName('Row 2, column 2: X');
    await expect(cell(o.page, 1, 1)).toHaveAccessibleName('Row 1, column 1: O');

    // The game simply carries on.
    await play(x.page, 3, 3);
    await play(o.page, 1, 3);
  });

  test('each player sees when the other leaves and comes back', async ({ newPlayer }) => {
    const x = await newPlayer();
    const o = await newPlayer();
    const invite = await startGame(x.page);
    await joinByLink(o.page, invite);
    const opponentSeat = x.page
      .getByRole('list', { name: 'Players' })
      .getByRole('listitem')
      .filter({ hasText: 'Opponent' });

    await expect(opponentSeat).toContainText('Online');

    await o.page.goto('about:blank'); // O leaves the page; their socket closes
    await expect(opponentSeat).toContainText('Offline');

    await o.page.goto(invite); // same tab, so the stored seat is still there
    await expect(heading(o.page)).toHaveText("X's turn");
    await expect(opponentSeat).toContainText('Online');
  });
});
