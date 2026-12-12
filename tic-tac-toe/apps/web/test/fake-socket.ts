import type { AckResponse, SocketHandshakeAuth } from '@ttt/shared';
import { act } from '@testing-library/react';

type Handler = (...args: unknown[]) => void;
type AckHandler = (event: string, args: unknown[]) => Promise<AckResponse<unknown>>;

/**
 * A stand-in for the Socket.IO client with just the surface the app uses. Tests play the server:
 * they push events with `serverEmit`, and answer acknowledged requests through `onAck`.
 */
export class FakeSocket {
  readonly auth: SocketHandshakeAuth;
  readonly sent: { event: string; args: unknown[] }[] = [];
  /** Mirrors socket.active: false after the server rejects the handshake. */
  active = true;
  connected = false;
  disconnected = false;
  onAck: AckHandler = () => Promise.reject(new Error('operation has timed out'));
  private readonly handlers = new Map<string, Handler[]>();

  constructor(auth: SocketHandshakeAuth) {
    this.auth = auth;
  }

  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }

  removeAllListeners(): this {
    this.handlers.clear();
    return this;
  }

  connect(): this {
    return this;
  }

  disconnect(): this {
    this.connected = false;
    this.disconnected = true;
    return this;
  }

  timeout(_ms: number) {
    return {
      emitWithAck: (event: string, ...args: unknown[]) => {
        this.sent.push({ event, args });
        return this.onAck(event, args);
      },
    };
  }

  /** Simulates the server side: fires a client-side event handler inside act(). */
  serverEmit(event: string, ...args: unknown[]): void {
    act(() => {
      if (event === 'connect') this.connected = true;
      for (const handler of this.handlers.get(event) ?? []) handler(...args);
    });
  }
}
