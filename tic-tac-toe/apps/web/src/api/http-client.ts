import {
  ApiRoutes,
  ERROR_MESSAGES,
  ErrorCode,
  type ApiError,
  type CreateGameResponse,
  type GetGameResponse,
  type JoinGameResponse,
} from '@ttt/shared';

/** Server error codes plus the one failure only the client can observe: no response at all. */
export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR';

/** A failed API call, carrying the server's error code when there was a response. */
export class RequestError extends Error {
  override readonly name = 'RequestError';
  readonly code: ClientErrorCode;
  readonly status: number | null;

  constructor(code: ClientErrorCode, status: number | null, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function isApiErrorBody(body: unknown): body is { error: ApiError } {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const { error } = body;
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error;
}

async function request<T>(
  path: string,
  { method = 'GET', token }: { method?: 'GET' | 'POST'; token?: string | null } = {},
): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(path, { method, headers });
  } catch {
    throw new RequestError('NETWORK_ERROR', null, 'The server could not be reached.');
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = isApiErrorBody(body)
      ? body.error
      : { code: ErrorCode.INTERNAL_ERROR, message: ERROR_MESSAGES.INTERNAL_ERROR };
    throw new RequestError(error.code, response.status, error.message);
  }
  // The server is the trusted source of these shapes (same origin, shared contract types).
  return body as T;
}

/** REST calls for session establishment. Moves never go through REST. */
export const gameApi = {
  createGame: () => request<CreateGameResponse>(ApiRoutes.createGame(), { method: 'POST' }),

  joinGame: (roomCode: string, token: string | null) =>
    request<JoinGameResponse>(ApiRoutes.joinGame(roomCode), { method: 'POST', token }),

  getGame: (roomCode: string, token: string | null) =>
    request<GetGameResponse>(ApiRoutes.getGame(roomCode), { token }),
};

export function errorCodeOf(error: unknown): ClientErrorCode {
  return error instanceof RequestError ? error.code : 'NETWORK_ERROR';
}
