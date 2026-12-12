import {
  SocketEvent,
  type AckResponse,
  type GameStateDto,
  type GetGameResponse,
  type JoinGameResponse,
  type MoveIntent,
} from '@ttt/shared';
import type { Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { inject } from 'vitest';

import type { AppConfig } from '../../src/config/env';
import { silentLogger } from '../../src/lib/logger';
import { buildServer, type ServerHandle } from '../../src/server';
import { TestClient, waitUntil, type ConnectError } from '../helpers/socket-client';

/**
 * End-to-end multiplayer behaviour over real WebSockets against a real server and database:
 * handshake auth, broadcasts, invalid moves, presence, reconnection, concurrency and recovery
 * after a full server restart.
 */

const config: AppConfig = {
  nodeEnv: 'test',
  port: 0,
  databaseUrl: inject('databaseUrl'),
  allowedOrigins: [],
  logLevel: 'silent',
};

let server: ServerHandle;
let baseUrl: string;
const clients: TestClient[] = [];

beforeAll(async () => {
  server = buildServer(config, { logger: silentLogger });
  baseUrl = `http://127.0.0.1:${await server.listen(0)}`;
});

afterEach(() => {
  for (const client of clients.splice(0)) client.close();
});

afterAll(async () => {
  await server.close();
});

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function client(
  roomCode: string,
  playerToken: string,
  options?: ConstructorParameters<typeof TestClient>[2],
  url = baseUrl,
): TestClient {
  const created = new TestClient(url, { roomCode, playerToken }, options);
  clients.push(created);
  return created;
}

/** A started game (both seats taken) with both players connected and synced. */
async function connectedGame(handle: ServerHandle = server, url = baseUrl) {
  const created = await handle.gameService.createGame();
  const joined = await handle.gameService.joinGame(created.roomCode, null);
  const x = client(created.roomCode, created.playerToken, undefined, url);
  const o = client(created.roomCode, joined.playerToken, undefined, url);
  await Promise.all([x.connect(), o.connect()]);
  await Promise.all([x.waitForVersion(joined.game.version), o.waitForVersion(joined.game.version)]);
  return { roomCode: created.roomCode, x, o, game: joined.game, tokens: created, joined };
}

function expectOk(response: AckResponse<GameStateDto>): GameStateDto {
  if (!response.ok) throw new Error(`Expected ok, got ${response.error.code}`);
  return response.data;
}

function expectErrorCode(response: AckResponse<unknown>, code: string) {
  expect(response.ok).toBe(false);
  if (!response.ok) expect(response.error.code).toBe(code);
}

async function expectConnectError(connecting: Promise<void>, code: string) {
  const error = await connecting.then(
    () => {
      throw new Error(`Expected connect_error ${code}, but the socket connected`);
    },
    (rejection: unknown) => rejection as ConnectError,
  );
  expect(error.data?.code).toBe(code);
}

/** Plays alternating moves through the sockets, X first, always using the latest version. */
async function play(
  seats: { x: TestClient; o: TestClient },
  start: GameStateDto,
  moves: readonly (readonly [number, number])[],
): Promise<GameStateDto> {
  let state = start;
  for (const [row, col] of moves) {
    const mover = state.currentTurn === 'X' ? seats.x : seats.o;
    state = expectOk(await mover.move({ row, col, expectedVersion: state.version }));
  }
  return state;
}

// ---------------------------------------------------------------------------------------------
// Handshake
// ---------------------------------------------------------------------------------------------

describe('handshake', () => {
  it('admits a seated player and immediately pushes the current state and presence', async () => {
    const created = await server.gameService.createGame();
    const x = client(created.roomCode, created.playerToken);

    await x.connect();

    expect(await x.waitForVersion(0)).toMatchObject({ status: 'WAITING_FOR_PLAYER' });
    expect(await x.waitForPresence((p) => p.X)).toEqual({ X: true, O: false });
  });

  it('works over HTTP long-polling as well as WebSocket', async () => {
    const created = await server.gameService.createGame();
    const x = client(created.roomCode, created.playerToken, { transports: ['polling'] });

    await x.connect();
    expect(await x.waitForVersion(0)).toMatchObject({ roomCode: created.roomCode });
  });

  it('refuses an unknown room with ROOM_NOT_FOUND', async () => {
    const created = await server.gameService.createGame();
    await expectConnectError(client('ZZZZZZ', created.playerToken).connect(), 'ROOM_NOT_FOUND');
  });

  it('refuses an unknown token with UNAUTHORIZED', async () => {
    const created = await server.gameService.createGame();
    await expectConnectError(client(created.roomCode, 'A'.repeat(43)).connect(), 'UNAUTHORIZED');
  });

  it("refuses another game's token with NOT_A_PLAYER", async () => {
    const mine = await server.gameService.createGame();
    const theirs = await server.gameService.createGame();
    await expectConnectError(client(theirs.roomCode, mine.playerToken).connect(), 'NOT_A_PLAYER');
  });

  it('refuses a malformed handshake with VALIDATION_ERROR', async () => {
    const created = await server.gameService.createGame();
    await expectConnectError(client(created.roomCode, 'short').connect(), 'VALIDATION_ERROR');
  });
});

// ---------------------------------------------------------------------------------------------
// Real-time synchronisation
// ---------------------------------------------------------------------------------------------

describe('synchronisation', () => {
  it('notifies the waiting creator in real time when the opponent joins over REST', async () => {
    const created = await server.gameService.createGame();
    const x = client(created.roomCode, created.playerToken);
    await x.connect();
    await x.waitForVersion(0);

    const response = await fetch(`${baseUrl}/api/games/${created.roomCode}/join`, {
      method: 'POST',
    });
    const joined = (await response.json()) as JoinGameResponse;

    expect(await x.waitForVersion(joined.game.version)).toMatchObject({
      status: 'IN_PROGRESS',
      currentTurn: 'X',
      seats: { X: { taken: true }, O: { taken: true } },
    });
  });

  it('acknowledges a move to the mover and broadcasts the same state to both players', async () => {
    const { x, o, game } = await connectedGame();

    const acked = expectOk(await x.move({ row: 1, col: 1, expectedVersion: game.version }));

    expect(acked).toMatchObject({ version: game.version + 1, currentTurn: 'O' });
    expect(acked.board[1]?.[1]).toBe('X');
    expect(await o.waitForVersion(acked.version)).toEqual(acked);
    expect(await x.waitForVersion(acked.version)).toEqual(acked);
  });

  it('plays a full game to an X win that both players see, then refuses further moves', async () => {
    const { x, o, game } = await connectedGame();

    const final = await play({ x, o }, game, [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
    ]);

    expect(final).toMatchObject({ status: 'X_WON', winner: 'X' });
    expect(await o.waitForVersion(final.version)).toMatchObject({ status: 'X_WON' });
    expectErrorCode(
      await o.move({ row: 2, col: 2, expectedVersion: final.version }),
      'GAME_ALREADY_FINISHED',
    );
  });

  it('plays a full game to a draw', async () => {
    const { x, o, game } = await connectedGame();

    const final = await play({ x, o }, game, [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 1],
      [1, 0],
      [1, 2],
      [2, 1],
      [2, 0],
      [2, 2],
    ]);

    expect(final).toMatchObject({ status: 'DRAW', winner: null, moveCount: 9 });
    expect(await x.waitForVersion(final.version)).toMatchObject({ status: 'DRAW' });
  });

  it('returns the latest state and presence on game:sync', async () => {
    const { x, game } = await connectedGame();
    const response = await x.sync();

    expect(response).toEqual({
      ok: true,
      data: { game, presence: { X: true, O: true } },
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Invalid moves
// ---------------------------------------------------------------------------------------------

describe('invalid moves', () => {
  it('rejects an out-of-turn move with NOT_YOUR_TURN', async () => {
    const { o, game } = await connectedGame();
    expectErrorCode(
      await o.move({ row: 0, col: 0, expectedVersion: game.version }),
      'NOT_YOUR_TURN',
    );
  });

  it('rejects an occupied cell with CELL_OCCUPIED', async () => {
    const { x, o, game } = await connectedGame();
    const afterX = expectOk(await x.move({ row: 0, col: 0, expectedVersion: game.version }));

    expectErrorCode(
      await o.move({ row: 0, col: 0, expectedVersion: afterX.version }),
      'CELL_OCCUPIED',
    );
  });

  it.each([
    ['a row outside the board', { row: 3, col: 0, expectedVersion: 1 }],
    ['a fractional column', { row: 0, col: 0.5, expectedVersion: 1 }],
    ['a missing expectedVersion', { row: 0, col: 0 }],
    ['an attempt to send the board', { row: 0, col: 0, expectedVersion: 1, board: [] }],
    ['an attempt to choose a symbol', { row: 0, col: 0, expectedVersion: 1, symbol: 'O' }],
    ['a non-object payload', 'row=0&col=0'],
  ])('rejects %s with VALIDATION_ERROR', async (_case, payload) => {
    const { x } = await connectedGame();
    const response = await x.move(payload as MoveIntent);
    expectErrorCode(response, 'VALIDATION_ERROR');
  });

  it('answers a stale version with STALE_STATE carrying the latest state', async () => {
    const { x, o, game } = await connectedGame();
    const afterX = expectOk(await x.move({ row: 0, col: 0, expectedVersion: game.version }));

    const response = await o.move({ row: 1, col: 1, expectedVersion: game.version });

    expectErrorCode(response, 'STALE_STATE');
    if (!response.ok) expect(response.error.game).toEqual(afterX);
  });

  it('does not broadcast anything for a rejected move', async () => {
    const { x, o, game } = await connectedGame();
    const statesBefore = o.states.length;

    expectErrorCode(
      await o.move({ row: 0, col: 0, expectedVersion: game.version }),
      'NOT_YOUR_TURN',
    );
    const afterX = expectOk(await x.move({ row: 0, col: 0, expectedVersion: game.version }));
    await o.waitForVersion(afterX.version);

    // Exactly one new state arrived: the valid move. The rejected one produced nothing.
    expect(o.states.length).toBe(statesBefore + 1);
  });

  it('ignores a move sent without an acknowledgement callback (protocol violation)', async () => {
    const { x, game } = await connectedGame();

    (x.socket as unknown as Socket).emit(SocketEvent.Move, {
      row: 0,
      col: 0,
      expectedVersion: game.version,
    });
    const sync = await x.sync();

    expect(sync.ok && sync.data.game.version).toBe(game.version);
  });

  it('disconnects a client that sends an oversized message', async () => {
    const { x } = await connectedGame();
    const disconnected = x.disconnected();

    (x.socket as unknown as Socket).emit(SocketEvent.Move, { padding: 'x'.repeat(20_000) });

    await expect(disconnected).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------
// Concurrency
// ---------------------------------------------------------------------------------------------

describe('concurrency', () => {
  it('accepts exactly one of two different moves sent at once from the same seat (two tabs)', async () => {
    const { x, o, game, tokens, roomCode } = await connectedGame();
    const xSecondTab = client(roomCode, tokens.playerToken);
    await xSecondTab.connect();

    const responses = await Promise.all([
      x.move({ row: 0, col: 0, expectedVersion: game.version }),
      xSecondTab.move({ row: 2, col: 2, expectedVersion: game.version }),
    ]);

    expect(responses.filter((r) => r.ok)).toHaveLength(1);
    const rejected = responses.find((r) => !r.ok);
    if (!rejected) throw new Error('Expected one of the two moves to be rejected');
    expectErrorCode(rejected, 'STALE_STATE');

    const final = await o.waitForVersion(game.version + 1);
    expect(final.moveCount).toBe(1);
  });

  it('treats a double-submitted move as one move', async () => {
    const { x, game } = await connectedGame();
    const intent = { row: 1, col: 1, expectedVersion: game.version };

    const [first, second] = await Promise.all([x.move(intent), x.move(intent)]);

    expect([first, second].filter((r) => r.ok)).toHaveLength(1);
    const sync = await x.sync();
    expect(sync.ok && sync.data.game.moveCount).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------
// Presence, refresh and reconnection
// ---------------------------------------------------------------------------------------------

describe('presence and recovery', () => {
  it('tells each player when the other goes offline and comes back', async () => {
    const { x, o, roomCode, joined } = await connectedGame();
    await x.waitForPresence((p) => p.X && p.O);

    const beforeLeaving = x.presences.length;
    o.close();
    await x.waitForPresence((p) => p.X && !p.O, { since: beforeLeaving });

    const beforeReturning = x.presences.length;
    await client(roomCode, joined.playerToken).connect();
    await x.waitForPresence((p) => p.X && p.O, { since: beforeReturning });
  });

  it('keeps a seat online until its last tab disconnects', async () => {
    const { x, o, roomCode, joined } = await connectedGame();
    const oSecondTab = client(roomCode, joined.playerToken);
    await oSecondTab.connect();
    const { gameId } = await server.gameService.authenticate(roomCode, joined.playerToken);
    const firstTabId = o.socket.id ?? '';
    const presencesBefore = x.presences.length;

    o.close();
    // Wait until the server has processed the first tab's disconnect, then check nothing changed.
    await waitUntil(() => !server.io.sockets.sockets.has(firstTabId));
    expect(server.presence.presenceOf(gameId)).toEqual({ X: true, O: true });
    expect(x.presences.slice(presencesBefore).some((p) => !p.O)).toBe(false);

    oSecondTab.close();
    await x.waitForPresence((p) => !p.O, { since: presencesBefore });
    expect(server.presence.presenceOf(gameId)).toEqual({ X: true, O: false });
  });

  it('recovers the game after a page refresh (new connection, same seat token)', async () => {
    const { x, o, game, roomCode, joined } = await connectedGame();
    const afterX = expectOk(await x.move({ row: 2, col: 2, expectedVersion: game.version }));
    await o.waitForVersion(afterX.version);

    o.close(); // the page unloads
    const reloaded = client(roomCode, joined.playerToken); // the page loads again
    await reloaded.connect();

    expect(await reloaded.waitForVersion(afterX.version)).toEqual(afterX);
    const snapshot = await fetch(`${baseUrl}/api/games/${roomCode}`, {
      headers: { Authorization: `Bearer ${joined.playerToken}` },
    });
    expect(((await snapshot.json()) as GetGameResponse).you).toEqual({ symbol: 'O' });
  });

  it('delivers moves made while a player was disconnected as soon as they reconnect', async () => {
    const { x, game, roomCode, joined } = await connectedGame();
    const o = client(roomCode, joined.playerToken, { reconnection: true, reconnectionDelay: 500 });
    await o.connect();
    const statesBeforeDrop = o.states.length;

    const dropped = o.disconnected();
    o.socket.io.engine.close(); // simulate a network drop; the client reconnects on its own
    await dropped;
    const afterX = expectOk(await x.move({ row: 0, col: 2, expectedVersion: game.version }));
    expect(o.socket.connected).toBe(false); // the move really happened while O was offline

    await o.reconnected();
    expect(await o.waitForVersion(afterX.version, { since: statesBeforeDrop })).toEqual(afterX);
  });

  it('recovers seats, state and presence after a full server restart', async () => {
    // A dedicated server so it can be stopped and replaced on the same port.
    const first = buildServer(config, { logger: silentLogger });
    const port = await first.listen(0);
    const url = `http://127.0.0.1:${port}`;

    const created = await first.gameService.createGame();
    const joined = await first.gameService.joinGame(created.roomCode, null);
    const x = client(created.roomCode, created.playerToken, { reconnection: true }, url);
    const o = client(created.roomCode, joined.playerToken, { reconnection: true }, url);
    await Promise.all([x.connect(), o.connect()]);
    const afterX = expectOk(await x.move({ row: 1, col: 1, expectedVersion: joined.game.version }));
    await x.waitForPresence((p) => p.X && p.O);

    // Restart: nothing survives in memory; only PostgreSQL does.
    const statesBeforeRestart = x.states.length;
    const presencesBeforeRestart = x.presences.length;
    const bothDropped = Promise.all([x.disconnected(), o.disconnected()]);
    await first.close();
    await bothDropped;

    const bothReconnected = Promise.all([x.reconnected(10_000), o.reconnected(10_000)]);
    const second = buildServer({ ...config, port }, { logger: silentLogger });
    await second.listen(port);

    try {
      await bothReconnected;
      // The new instance pushes the authoritative state, read back from PostgreSQL...
      expect(await x.waitForVersion(afterX.version, { since: statesBeforeRestart })).toEqual(
        afterX,
      );
      // ...and rebuilds presence from the reconnecting sockets.
      await x.waitForPresence((p) => p.X && p.O, { since: presencesBeforeRestart });

      // The game continues on the new instance with the same seat tokens.
      const afterO = expectOk(await o.move({ row: 0, col: 0, expectedVersion: afterX.version }));
      expect(await x.waitForVersion(afterO.version)).toMatchObject({ currentTurn: 'X' });
    } finally {
      await second.close();
    }
  });
});
