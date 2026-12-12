import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation, useParams } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ROOM, X_TOKEN, waitingGame } from '../../test/fixtures';
import type * as HttpClientModule from '../api/http-client';
import { gameApi, RequestError } from '../api/http-client';
import { loadSeat } from '../session/seat-store';
import { HomePage } from './HomePage';

vi.mock('../api/http-client', async (importOriginal) => {
  const actual = await importOriginal<typeof HttpClientModule>();
  return { ...actual, gameApi: { createGame: vi.fn(), joinGame: vi.fn(), getGame: vi.fn() } };
});

/** Stands in for the game page so tests can see where navigation went. */
function GameRouteProbe() {
  const { roomCode } = useParams();
  const location = useLocation();
  return (
    <p>
      Game page {roomCode} {JSON.stringify(location.state)}
    </p>
  );
}

function renderHome() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <HomePage /> },
      { path: '/game/:roomCode', element: <GameRouteProbe /> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('HomePage', () => {
  it('creates a game, remembers the X seat for this tab, and opens the game page', async () => {
    vi.mocked(gameApi.createGame).mockResolvedValue({
      roomCode: ROOM,
      playerToken: X_TOKEN,
      you: { symbol: 'X' },
      game: waitingGame(),
    });
    renderHome();

    await userEvent.click(screen.getByRole('button', { name: 'Start a new game' }));

    expect(await screen.findByText(`Game page ${ROOM} null`)).toBeInTheDocument();
    expect(loadSeat(ROOM)).toEqual({ playerToken: X_TOKEN, symbol: 'X' });
  });

  it('explains a failure to create a game', async () => {
    vi.mocked(gameApi.createGame).mockRejectedValue(new RequestError('NETWORK_ERROR', null, 'x'));
    renderHome();

    await userEvent.click(screen.getByRole('button', { name: 'Start a new game' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server");
    expect(screen.getByRole('button', { name: 'Start a new game' })).toBeEnabled();
  });

  it('joins by room code, normalising case, and asks the game page to take the seat', async () => {
    renderHome();

    await userEvent.type(screen.getByLabelText('Have a room code?'), 'k7mp2q');
    await userEvent.click(screen.getByRole('button', { name: 'Join game' }));

    expect(await screen.findByText(`Game page ${ROOM} {"autoJoin":true}`)).toBeInTheDocument();
  });

  it('explains the expected format instead of navigating for an invalid code', async () => {
    renderHome();
    const input = screen.getByLabelText('Have a room code?');

    await userEvent.type(input, 'OO11');
    await userEvent.click(screen.getByRole('button', { name: 'Join game' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Room codes are 6 letters and numbers');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/Game page/)).not.toBeInTheDocument();
  });
});
