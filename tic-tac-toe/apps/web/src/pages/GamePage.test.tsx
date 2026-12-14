import type { AckResponse, GameStateDto } from '@ttt/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeSocket } from '../../test/fake-socket';
import { O_TOKEN, ROOM, X_TOKEN, board, makeGame, waitingGame } from '../../test/fixtures';
import type * as HttpClientModule from '../api/http-client';
import { gameApi, RequestError } from '../api/http-client';
import type * as SocketClientModule from '../api/socket-client';
import { createGameSocket, type GameSocket } from '../api/socket-client';
import { loadSeat, saveSeat } from '../session/seat-store';
import { GamePage } from './GamePage';

vi.mock('../api/http-client', async (importOriginal) => {
  const actual = await importOriginal<typeof HttpClientModule>();
  return { ...actual, gameApi: { createGame: vi.fn(), joinGame: vi.fn(), getGame: vi.fn() } };
});

vi.mock('../api/socket-client', async (importOriginal) => {
  const actual = await importOriginal<typeof SocketClientModule>();
  return { ...actual, createGameSocket: vi.fn() };
});

// ---------------------------------------------------------------------------------------------

let sockets: FakeSocket[] = [];

beforeEach(() => {
  sockets = [];
  vi.mocked(createGameSocket).mockImplementation((auth) => {
    const socket = new FakeSocket(auth);
    sockets.push(socket);
    return socket as unknown as GameSocket;
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

/**
 * The socket the page opened. It is created in a useEffect, which React runs after the render
 * commits, so a test must wait for it rather than assume it exists once the UI has rendered.
 */
function latestSocket(): Promise<FakeSocket> {
  return waitFor(() => {
    const socket = sockets.at(-1);
    if (!socket) throw new Error('No socket was created');
    return socket;
  });
}

function renderGame(path = `/game/${ROOM}`, state?: unknown) {
  const router = createMemoryRouter(
    [
      { path: '/game/:roomCode', element: <GamePage /> },
      { path: '/', element: <p>Start page</p> },
    ],
    { initialEntries: [{ pathname: path, state }] },
  );
  return render(<RouterProvider router={router} />);
}

function cell(row: number, col: number) {
  return within(screen.getByRole('group', { name: 'Game board' })).getByRole('button', {
    name: new RegExp(`^Row ${row}, column ${col}:`),
  });
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/** This tab is seated as X in an in-progress game and connected. */
async function seatedAsX(game: GameStateDto = makeGame()) {
  saveSeat(ROOM, { playerToken: X_TOKEN, symbol: 'X' });
  vi.mocked(gameApi.getGame).mockResolvedValue({
    game,
    presence: { X: true, O: true },
    you: { symbol: 'X' },
  });
  renderGame();
  await screen.findByRole('heading', { level: 1 });
  const socket = await latestSocket();
  socket.serverEmit('connect');
  return socket;
}

// ---------------------------------------------------------------------------------------------

describe('recovering after a page refresh', () => {
  it('restores the seat from this tab’s storage and reconnects with it', async () => {
    const socket = await seatedAsX();

    expect(gameApi.getGame).toHaveBeenCalledWith(ROOM, X_TOKEN);
    expect(socket.auth).toEqual({ roomCode: ROOM, playerToken: X_TOKEN });
    expect(screen.getByRole('heading', { name: 'Your turn' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Connected');
  });

  it('keeps the board locked until the live connection is up', async () => {
    saveSeat(ROOM, { playerToken: X_TOKEN, symbol: 'X' });
    vi.mocked(gameApi.getGame).mockResolvedValue({
      game: makeGame(),
      presence: { X: true, O: true },
      you: { symbol: 'X' },
    });
    renderGame();
    await screen.findByRole('heading', { name: 'Your turn' });

    expect(cell(1, 1)).toHaveAttribute('aria-disabled', 'true');
    (await latestSocket()).serverEmit('connect');
    expect(cell(1, 1)).toHaveAttribute('aria-disabled', 'false');
  });

  it('forgets a stored seat the server no longer knows about', async () => {
    saveSeat(ROOM, { playerToken: X_TOKEN, symbol: 'X' });
    vi.mocked(gameApi.getGame).mockResolvedValue({
      game: waitingGame(),
      presence: { X: false, O: false },
      you: null,
    });
    renderGame();

    expect(await screen.findByRole('heading', { name: 'Join this game' })).toBeInTheDocument();
    expect(loadSeat(ROOM)).toBeNull();
  });
});

describe('making moves', () => {
  it('sends only the intent, and shows the mark once the server accepts it (no optimism)', async () => {
    const socket = await seatedAsX();
    const ack = deferred<AckResponse<GameStateDto>>();
    socket.onAck = () => ack.promise;

    await userEvent.click(cell(2, 2));

    expect(socket.sent).toEqual([
      { event: 'game:move', args: [{ row: 1, col: 1, expectedVersion: 1 }] },
    ]);
    expect(cell(2, 2)).toHaveAccessibleName('Row 2, column 2: empty');
    expect(screen.getByRole('group', { name: 'Game board' })).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      ack.resolve({
        ok: true,
        data: makeGame({ version: 2, currentTurn: 'O', board: board('---', '-X-', '---') }),
      });
      await ack.promise;
    });

    expect(cell(2, 2)).toHaveAccessibleName('Row 2, column 2: X');
    expect(screen.getByRole('heading', { name: "O's turn" })).toBeInTheDocument();
  });

  it("shows the server's reason and adopts the latest board when a move is rejected", async () => {
    const socket = await seatedAsX();
    const latest = makeGame({ version: 2, currentTurn: 'O', board: board('X--', '---', '---') });
    socket.onAck = () =>
      Promise.resolve({
        ok: false,
        error: { code: 'STALE_STATE', message: 'stale', game: latest },
      });

    await userEvent.click(cell(3, 3));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The board changed before your move arrived',
    );
    expect(cell(1, 1)).toHaveAccessibleName('Row 1, column 1: X');
    expect(cell(3, 3)).toHaveAccessibleName('Row 3, column 3: empty');
  });

  it.each([
    {
      reason: 'an occupied cell',
      game: makeGame({ version: 2, board: board('X--', '-O-', '---') }),
      target: [2, 2] as const,
      code: 'CELL_OCCUPIED' as const,
      text: 'That cell is already taken.',
    },
    {
      reason: "the opponent's turn",
      game: makeGame({ version: 2, currentTurn: 'O', board: board('X--', '---', '---') }),
      target: [3, 3] as const,
      code: 'NOT_YOUR_TURN' as const,
      text: "It's not your turn.",
    },
  ])('sends a move on $reason and shows the error the server returns', async (example) => {
    const socket = await seatedAsX(example.game);
    socket.onAck = () =>
      Promise.resolve({ ok: false, error: { code: example.code, message: 'rejected' } });

    const [row, col] = example.target;
    await userEvent.click(cell(row, col));

    expect(socket.sent).toEqual([
      { event: 'game:move', args: [{ row: row - 1, col: col - 1, expectedVersion: 2 }] },
    ]);
    expect(await screen.findByRole('alert')).toHaveTextContent(example.text);
  });

  it('asks the server for the truth when an acknowledgement never arrives', async () => {
    const socket = await seatedAsX();
    const synced = makeGame({ version: 2, currentTurn: 'O', board: board('---', '---', '--X') });
    socket.onAck = (event) =>
      event === 'game:sync'
        ? Promise.resolve({ ok: true, data: { game: synced, presence: { X: true, O: true } } })
        : Promise.reject(new Error('operation has timed out'));

    await userEvent.click(cell(3, 3));

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server");
    expect(await screen.findByRole('heading', { name: "O's turn" })).toBeInTheDocument();
    expect(socket.sent.map((entry) => entry.event)).toEqual(['game:move', 'game:sync']);
  });
});

describe('live updates', () => {
  it('follows state pushed by the server and ignores an older snapshot', async () => {
    const socket = await seatedAsX();

    socket.serverEmit(
      'game:state',
      makeGame({ version: 3, currentTurn: 'O', board: board('X--', '---', '---') }),
    );
    expect(screen.getByRole('heading', { name: "O's turn" })).toBeInTheDocument();

    socket.serverEmit('game:state', makeGame({ version: 2, currentTurn: 'X' }));
    expect(screen.getByRole('heading', { name: "O's turn" })).toBeInTheDocument();
  });

  it('shows the final result pushed by the server', async () => {
    const socket = await seatedAsX();

    socket.serverEmit(
      'game:state',
      makeGame({
        version: 6,
        status: 'O_WON',
        currentTurn: null,
        winner: 'O',
        board: board('XX-', 'OOO', 'X--'),
        winningLine: [
          [1, 0],
          [1, 1],
          [1, 2],
        ],
      }),
    );

    expect(screen.getByRole('heading', { name: 'You lost' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a new game' })).toBeInTheDocument();
  });

  it('shows when the opponent goes offline', async () => {
    const socket = await seatedAsX(makeGame({ currentTurn: 'O' }));

    socket.serverEmit('game:presence', { X: true, O: false });

    expect(
      screen.getByText("O is offline. The game picks up when they're back."),
    ).toBeInTheDocument();
    const players = screen.getByRole('list', { name: 'Players' });
    expect(within(players).getByText('Opponent').parentElement).toHaveTextContent('Offline');
  });

  it('closes the live connection when the player leaves the page', async () => {
    saveSeat(ROOM, { playerToken: X_TOKEN, symbol: 'X' });
    vi.mocked(gameApi.getGame).mockResolvedValue({
      game: makeGame(),
      presence: { X: true, O: true },
      you: { symbol: 'X' },
    });
    const view = renderGame();
    await screen.findByRole('heading', { name: 'Your turn' });
    const socket = await latestSocket();

    view.unmount();

    expect(socket.disconnected).toBe(true);
  });
});

describe('joining', () => {
  beforeEach(() => {
    vi.mocked(gameApi.getGame).mockResolvedValue({
      game: waitingGame(),
      presence: { X: true, O: false },
      you: null,
    });
    vi.mocked(gameApi.joinGame).mockResolvedValue({
      roomCode: ROOM,
      playerToken: O_TOKEN,
      you: { symbol: 'O' },
      game: makeGame({ version: 1 }),
    });
  });

  it('joins as O from an invite link and connects with the new seat', async () => {
    renderGame();
    await userEvent.click(await screen.findByRole('button', { name: 'Join as O' }));

    expect(await screen.findByRole('heading', { name: "X's turn" })).toBeInTheDocument();
    expect(gameApi.joinGame).toHaveBeenCalledWith(ROOM, null);
    expect(loadSeat(ROOM)).toEqual({ playerToken: O_TOKEN, symbol: 'O' });
    expect((await latestSocket()).auth).toEqual({ roomCode: ROOM, playerToken: O_TOKEN });
  });

  it('takes the seat without a second click when arriving from the join form', async () => {
    renderGame(`/game/${ROOM}`, { autoJoin: true });

    expect(await screen.findByRole('heading', { name: "X's turn" })).toBeInTheDocument();
    expect(gameApi.joinGame).toHaveBeenCalledTimes(1);
  });

  it('explains when someone else took the last seat first', async () => {
    vi.mocked(gameApi.joinGame).mockRejectedValue(new RequestError('ROOM_FULL', 409, 'full'));
    vi.mocked(gameApi.getGame)
      .mockResolvedValueOnce({ game: waitingGame(), presence: { X: true, O: false }, you: null })
      .mockResolvedValueOnce({ game: makeGame(), presence: { X: true, O: true }, you: null });
    renderGame();

    await userEvent.click(await screen.findByRole('button', { name: 'Join as O' }));

    expect(await screen.findByRole('heading', { name: 'This game is full' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Someone else took the last seat');
  });
});

describe('losing access', () => {
  it('drops a seat the server rejects at handshake and falls back to read-only', async () => {
    const socket = await seatedAsX();

    socket.active = false; // a middleware rejection: Socket.IO will not retry
    socket.serverEmit(
      'connect_error',
      Object.assign(new Error('rejected'), { data: { code: 'UNAUTHORIZED', message: 'x' } }),
    );

    expect(screen.getByRole('alert')).toHaveTextContent('could not be verified');
    expect(screen.getByRole('heading', { name: 'This game is full' })).toBeInTheDocument();
    expect(loadSeat(ROOM)).toBeNull();
  });

  it('keeps the seat and shows "Reconnecting" during a network outage', async () => {
    const socket = await seatedAsX();

    socket.serverEmit('connect_error', new Error('xhr poll error')); // socket.active stays true

    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting');
    expect(loadSeat(ROOM)).not.toBeNull();
  });
});

describe('unknown rooms', () => {
  it('says so when no game exists for the code', async () => {
    vi.mocked(gameApi.getGame).mockRejectedValue(new RequestError('ROOM_NOT_FOUND', 404, 'x'));
    renderGame();

    expect(
      await screen.findByRole('heading', { name: `No game with code ${ROOM}` }),
    ).toBeInTheDocument();
  });

  it('rejects a malformed code without calling the server', () => {
    renderGame('/game/no-such!');

    expect(screen.getByRole('heading', { name: 'No game with code NO-SUCH!' })).toBeInTheDocument();
    expect(gameApi.getGame).not.toHaveBeenCalled();
  });
});

describe('waiting for an opponent', () => {
  it('offers the invite link to the host', async () => {
    await seatedAsX(waitingGame());

    expect(screen.getByRole('heading', { name: 'Waiting for an opponent' })).toBeInTheDocument();
    expect(screen.getByLabelText('Invite link')).toHaveValue(
      `${window.location.origin}/game/${ROOM}`,
    );
  });
});
