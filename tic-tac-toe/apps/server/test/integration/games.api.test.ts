import {
  PLAYER_TOKEN_PATTERN,
  ROOM_CODE_PATTERN,
  type ApiErrorBody,
  type CreateGameResponse,
  type GetGameResponse,
  type JoinGameResponse,
} from '@ttt/shared';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';

import { createApp } from '../../src/http/app';
import { silentLogger } from '../../src/lib/logger';
import type { GameService } from '../../src/services/game.service';
import { createTestContext, playMoves, startTwoPlayerGame } from '../helpers/test-context';

const ctx = createTestContext();
const api = request(ctx.app);

afterAll(async () => {
  await ctx.close();
});

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function createGame(): Promise<CreateGameResponse> {
  const response = await api.post('/api/games').expect(201);
  return response.body as CreateGameResponse;
}

// ---------------------------------------------------------------------------------------------

describe('POST /api/games', () => {
  it('creates a room and returns the X seat with its token', async () => {
    const response = await api.post('/api/games').expect(201).expect('Content-Type', /json/);
    const body = response.body as CreateGameResponse;

    expect(body.roomCode).toMatch(ROOM_CODE_PATTERN);
    expect(body.playerToken).toMatch(PLAYER_TOKEN_PATTERN);
    expect(body.you).toEqual({ symbol: 'X' });
    expect(body.game).toMatchObject({ status: 'WAITING_FOR_PLAYER', version: 0 });
  });

  it('ignores any request body: a client cannot inject board state', async () => {
    const response = await api
      .post('/api/games')
      .send({ board: [['X', 'X', 'X']], status: 'X_WON', currentTurn: 'O' })
      .expect(201);
    const body = response.body as CreateGameResponse;

    expect(body.game.status).toBe('WAITING_FOR_PLAYER');
    expect(body.game.board.flat().every((cell) => cell === null)).toBe(true);
  });
});

describe('POST /api/games/:roomCode/join', () => {
  it('seats the caller as O and starts the game', async () => {
    const created = await createGame();
    const response = await api.post(`/api/games/${created.roomCode}/join`).expect(200);
    const body = response.body as JoinGameResponse;

    expect(body.you).toEqual({ symbol: 'O' });
    expect(body.playerToken).toMatch(PLAYER_TOKEN_PATTERN);
    expect(body.game).toMatchObject({ status: 'IN_PROGRESS', currentTurn: 'X' });
  });

  it('returns the existing seat to a caller who already holds one (idempotent)', async () => {
    const created = await createGame();
    const response = await api
      .post(`/api/games/${created.roomCode}/join`)
      .set(bearer(created.playerToken))
      .expect(200);

    expect((response.body as JoinGameResponse).you).toEqual({ symbol: 'X' });
  });

  it('accepts a lower-case room code', async () => {
    const created = await createGame();
    await api.post(`/api/games/${created.roomCode.toLowerCase()}/join`).expect(200);
  });

  it('answers 409 ROOM_FULL for a third player', async () => {
    const created = await createGame();
    await api.post(`/api/games/${created.roomCode}/join`).expect(200);

    const response = await api.post(`/api/games/${created.roomCode}/join`).expect(409);
    expect((response.body as ApiErrorBody).error.code).toBe('ROOM_FULL');
  });

  it('answers 409 GAME_ALREADY_FINISHED for a finished game', async () => {
    const { roomCode, seats, game } = await startTwoPlayerGame(ctx.service);
    await playMoves(ctx.service, seats, game, [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
    ]);

    const response = await api.post(`/api/games/${roomCode}/join`).expect(409);
    expect((response.body as ApiErrorBody).error.code).toBe('GAME_ALREADY_FINISHED');
  });

  it('answers 404 ROOM_NOT_FOUND for an unknown room', async () => {
    const response = await api.post('/api/games/ZZZZZZ/join').expect(404);
    expect((response.body as ApiErrorBody).error.code).toBe('ROOM_NOT_FOUND');
  });

  it('answers 400 VALIDATION_ERROR with details for a malformed room code', async () => {
    const response = await api.post('/api/games/NOT-A-CODE/join').expect(400);
    const { error } = response.body as ApiErrorBody;

    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual([{ path: 'roomCode', message: expect.any(String) as string }]);
  });
});

describe('GET /api/games/:roomCode', () => {
  it('returns the public snapshot with you = null for an anonymous caller', async () => {
    const created = await createGame();
    const response = await api.get(`/api/games/${created.roomCode}`).expect(200);
    const body = response.body as GetGameResponse;

    expect(body.you).toBeNull();
    expect(body.game).toEqual(created.game);
    expect(body.presence).toEqual({ X: false, O: false });
  });

  it("identifies the caller's seat from the bearer token (used on page refresh)", async () => {
    const { roomCode, xToken, oToken } = await startTwoPlayerGame(ctx.service);

    const asX = await api.get(`/api/games/${roomCode}`).set(bearer(xToken)).expect(200);
    const asO = await api.get(`/api/games/${roomCode}`).set(bearer(oToken)).expect(200);

    expect((asX.body as GetGameResponse).you).toEqual({ symbol: 'X' });
    expect((asO.body as GetGameResponse).you).toEqual({ symbol: 'O' });
  });

  it.each([
    ['a malformed token', 'Bearer not-a-real-token'],
    ['a different scheme', 'Basic dXNlcjpwYXNz'],
    ['a well-formed but unknown token', `Bearer ${'A'.repeat(43)}`],
  ])('treats %s as anonymous rather than failing', async (_case, header) => {
    const created = await createGame();
    const response = await api
      .get(`/api/games/${created.roomCode}`)
      .set('Authorization', header)
      .expect(200);

    expect((response.body as GetGameResponse).you).toBeNull();
  });

  it('shows the final result of a finished game', async () => {
    const { roomCode, seats, game } = await startTwoPlayerGame(ctx.service);
    await playMoves(ctx.service, seats, game, [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
    ]);

    const response = await api.get(`/api/games/${roomCode}`).expect(200);
    expect((response.body as GetGameResponse).game).toMatchObject({
      status: 'X_WON',
      winner: 'X',
    });
  });

  it('answers 404 ROOM_NOT_FOUND for an unknown room', async () => {
    const response = await api.get('/api/games/ZZZZZZ').expect(404);
    expect((response.body as ApiErrorBody).error.code).toBe('ROOM_NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------------------------

describe('GET /api/health', () => {
  it('reports ok when the database is reachable', async () => {
    const response = await api.get('/api/health').expect(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('reports 503 when the database check fails', async () => {
    const failing = createTestContext({
      checkHealth: () => Promise.reject(new Error('connection refused')),
    });
    try {
      const response = await request(failing.app).get('/api/health').expect(503);
      expect(response.body).toEqual({ status: 'unavailable' });
    } finally {
      await failing.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------

describe('cross-cutting HTTP behaviour', () => {
  it('returns JSON 404 NOT_FOUND for unknown routes', async () => {
    const response = await api.get('/api/does-not-exist').expect(404);
    expect((response.body as ApiErrorBody).error.code).toBe('NOT_FOUND');
  });

  it('disables caching and hides the framework fingerprint', async () => {
    const response = await api.get('/api/health');

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('turns unexpected failures into a generic 500 without leaking details', async () => {
    const brokenService = {
      createGame: () => Promise.reject(new Error('password=hunter2 at db.internal:5432')),
    } as unknown as GameService;
    const app = createApp({
      gameService: brokenService,
      logger: silentLogger,
      allowedOrigins: [],
      checkHealth: () => Promise.resolve(),
    });

    const response = await request(app).post('/api/games').expect(500);

    expect((response.body as ApiErrorBody).error.code).toBe('INTERNAL_ERROR');
    expect(response.text).not.toContain('hunter2');
    expect(response.text).not.toContain('db.internal');
    expect(response.text).not.toMatch(/\n\s+at /); // no stack frames
  });

  describe('CORS', () => {
    const allowedOrigin = 'http://localhost:5173';
    const corsCtx = createTestContext({ allowedOrigins: [allowedOrigin] });
    const corsApi = request(corsCtx.app);

    afterAll(async () => {
      await corsCtx.close();
    });

    it('allows an allow-listed origin', async () => {
      const response = await corsApi.get('/api/health').set('Origin', allowedOrigin);

      expect(response.headers['access-control-allow-origin']).toBe(allowedOrigin);
      expect(response.headers.vary).toContain('Origin');
    });

    it('answers an allow-listed preflight with the permitted methods and headers', async () => {
      const response = await corsApi
        .options('/api/games')
        .set('Origin', allowedOrigin)
        .set('Access-Control-Request-Method', 'POST')
        .expect(204);

      expect(response.headers['access-control-allow-methods']).toBe('GET, POST');
      expect(response.headers['access-control-allow-headers']).toContain('Authorization');
    });

    it('does not grant access to any other origin', async () => {
      const response = await corsApi.get('/api/health').set('Origin', 'https://evil.example');
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('grants no cross-origin access at all when the allow-list is empty', async () => {
      const response = await api.get('/api/health').set('Origin', allowedOrigin);
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
