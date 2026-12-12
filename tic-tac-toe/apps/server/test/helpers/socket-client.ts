import { EventEmitter } from 'node:events';

import {
  SocketEvent,
  type AckResponse,
  type ClientToServerEvents,
  type GameStateDto,
  type GameSyncDto,
  type MoveIntent,
  type PresenceDto,
  type ServerToClientEvents,
  type SocketConnectErrorData,
  type SocketHandshakeAuth,
} from '@ttt/shared';
import { io, type Socket } from 'socket.io-client';

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type ConnectError = Error & { data?: SocketConnectErrorData };

interface TestClientOptions {
  /** Enable automatic reconnection (off by default so failures surface immediately). */
  reconnection?: boolean;
  /** Delay before the first reconnection attempt, in ms (default 50). */
  reconnectionDelay?: number;
  /** Restrict transports; defaults to WebSocket only for speed. */
  transports?: ('websocket' | 'polling')[];
}

const DEFAULT_TIMEOUT_MS = 5_000;

export interface WaitOptions {
  /** Only consider items received at or after this index of the history (default 0: all). */
  since?: number;
  timeoutMs?: number;
}

/** Polls `condition` until it holds; for server-side effects that emit nothing to the client. */
export async function waitUntil(condition: () => boolean, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/**
 * A Socket.IO client for tests that records every state and presence push. Waiting is done on
 * *conditions* (e.g. "a state with version 3 arrived"), never on fixed sleeps, so tests are
 * deterministic and fast.
 */
export class TestClient {
  readonly socket: ClientSocket;
  readonly states: GameStateDto[] = [];
  readonly presences: PresenceDto[] = [];
  private readonly events = new EventEmitter();

  constructor(url: string, auth: SocketHandshakeAuth, options: TestClientOptions = {}) {
    this.socket = io(url, {
      auth,
      autoConnect: false, // listeners are attached before connecting, so no push is missed
      forceNew: true,
      transports: options.transports ?? ['websocket'],
      reconnection: options.reconnection ?? false,
      reconnectionDelay: options.reconnectionDelay ?? 50,
      reconnectionDelayMax: Math.max(200, options.reconnectionDelay ?? 0),
      randomizationFactor: 0,
    });

    this.socket.on(SocketEvent.State, (game) => {
      this.states.push(game);
      this.events.emit('state', game);
    });
    this.socket.on(SocketEvent.Presence, (presence) => {
      this.presences.push(presence);
      this.events.emit('presence', presence);
    });
  }

  /** Connects; rejects with the server's connect error (carrying `data.code`) if refused. */
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const onConnect = () => {
        cleanup();
        resolve();
      };
      const onError = (error: ConnectError) => {
        cleanup();
        reject(error);
      };
      const cleanup = () => {
        this.socket.off('connect', onConnect);
        this.socket.off('connect_error', onError);
      };
      this.socket.once('connect', onConnect);
      this.socket.once('connect_error', onError);
      this.socket.connect();
    });
  }

  /** Resolves with the next `connect` event (e.g. after an automatic reconnection). */
  reconnected(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<void> {
    return this.once('connect', timeoutMs);
  }

  disconnected(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<void> {
    return this.once('disconnect', timeoutMs);
  }

  /** Resolves with a received state matching `predicate`, including ones already received. */
  waitForState(
    predicate: (game: GameStateDto) => boolean,
    options: WaitOptions = {},
  ): Promise<GameStateDto> {
    return this.waitFor(this.states, 'state', predicate, options);
  }

  waitForVersion(version: number, options: WaitOptions = {}): Promise<GameStateDto> {
    return this.waitForState((game) => game.version === version, options);
  }

  waitForPresence(
    predicate: (presence: PresenceDto) => boolean,
    options: WaitOptions = {},
  ): Promise<PresenceDto> {
    return this.waitFor(this.presences, 'presence', predicate, options);
  }

  move(intent: MoveIntent, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<AckResponse<GameStateDto>> {
    return this.socket.timeout(timeoutMs).emitWithAck(SocketEvent.Move, intent);
  }

  sync(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<AckResponse<GameSyncDto>> {
    return this.socket.timeout(timeoutMs).emitWithAck(SocketEvent.Sync);
  }

  close(): void {
    this.socket.disconnect();
  }

  private once(event: 'connect' | 'disconnect', timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.socket.off(event, onEvent);
        reject(new Error(`Timed out waiting for ${event}`));
      }, timeoutMs);
      const onEvent = () => {
        clearTimeout(timer);
        resolve();
      };
      this.socket.once(event, onEvent);
    });
  }

  private waitFor<T>(
    history: readonly T[],
    event: 'state' | 'presence',
    predicate: (item: T) => boolean,
    { since = 0, timeoutMs = DEFAULT_TIMEOUT_MS }: WaitOptions,
  ): Promise<T> {
    const existing = history.slice(since).find(predicate);
    if (existing !== undefined) return Promise.resolve(existing);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.events.off(event, onItem);
        reject(new Error(`Timed out waiting for a matching ${event}`));
      }, timeoutMs);
      const onItem = (item: T) => {
        if (!predicate(item)) return;
        clearTimeout(timer);
        this.events.off(event, onItem);
        resolve(item);
      };
      this.events.on(event, onItem);
    });
  }
}
