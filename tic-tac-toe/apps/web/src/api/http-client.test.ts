import { afterEach, describe, expect, it, vi } from 'vitest';

import { ROOM, X_TOKEN, makeGame } from '../../test/fixtures';
import { errorCodeOf, gameApi, RequestError } from './http-client';

function mockFetch(response: Response | Error) {
  const fetchMock = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('gameApi', () => {
  it('creates a game with a POST and returns the seat grant', async () => {
    const grant = { roomCode: ROOM, playerToken: X_TOKEN, you: { symbol: 'X' }, game: makeGame() };
    const fetchMock = mockFetch(json(201, grant));

    await expect(gameApi.createGame()).resolves.toEqual(grant);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/games',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('sends the seat token as a Bearer header only when there is one', async () => {
    const fetchMock = mockFetch(json(200, { game: makeGame(), presence: {}, you: null }));
    await gameApi.getGame(ROOM, X_TOKEN);
    await gameApi.getGame(ROOM, null);

    const headersOf = (call: number) =>
      (fetchMock.mock.calls[call] as unknown as [string, RequestInit])[1].headers as Headers;
    expect(headersOf(0).get('Authorization')).toBe(`Bearer ${X_TOKEN}`);
    expect(headersOf(1).has('Authorization')).toBe(false);
  });

  it('turns an API error body into a RequestError with the server code', async () => {
    mockFetch(
      json(409, { error: { code: 'ROOM_FULL', message: 'This game already has two players.' } }),
    );

    const error = await gameApi.joinGame(ROOM, null).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RequestError);
    expect(error).toMatchObject({ code: 'ROOM_FULL', status: 409 });
  });

  it('treats a non-JSON error response as INTERNAL_ERROR', async () => {
    mockFetch(new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(gameApi.getGame(ROOM, null)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 502,
    });
  });

  it('reports NETWORK_ERROR when the server cannot be reached', async () => {
    mockFetch(new TypeError('Failed to fetch'));
    await expect(gameApi.getGame(ROOM, null)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: null,
    });
  });
});

describe('errorCodeOf', () => {
  it('reads the code from a RequestError and treats anything else as a network failure', () => {
    expect(errorCodeOf(new RequestError('ROOM_NOT_FOUND', 404, 'x'))).toBe('ROOM_NOT_FOUND');
    expect(errorCodeOf(new Error('boom'))).toBe('NETWORK_ERROR');
  });
});
