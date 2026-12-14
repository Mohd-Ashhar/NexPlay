import { describe, expect, it } from 'vitest';

import { makeGame, waitingGame } from '../../test/fixtures';
import {
  canAttemptMove,
  canPlay,
  initialSessionState,
  sessionReducer,
  type SessionAction,
  type SessionState,
} from './session-reducer';

const presence = { X: true, O: true };

function run(...actions: SessionAction[]): SessionState {
  return actions.reduce(sessionReducer, initialSessionState);
}

const loadedAsX = (game = makeGame()): SessionAction => ({
  type: 'loaded',
  game,
  presence,
  seat: 'X',
});

describe('loading', () => {
  it('enters "playing" for a tab that holds a seat, and starts connecting', () => {
    const state = run(loadedAsX());
    expect(state).toMatchObject({ phase: 'playing', seat: 'X', connection: 'connecting' });
  });

  it('offers to join a waiting game to a tab without a seat', () => {
    const state = run({ type: 'loaded', game: waitingGame(), presence, seat: null });
    expect(state).toMatchObject({ phase: 'join_prompt', seat: null, connection: 'offline' });
  });

  it('shows a full or finished game read-only to a tab without a seat', () => {
    expect(run({ type: 'loaded', game: makeGame(), presence, seat: null }).phase).toBe(
      'unavailable',
    );
    expect(
      run({ type: 'loaded', game: makeGame({ status: 'DRAW' }), presence, seat: null }).phase,
    ).toBe('unavailable');
  });

  it('distinguishes a missing room from a failed load', () => {
    expect(run({ type: 'not_found' }).phase).toBe('not_found');
    const failed = run({ type: 'load_failed', code: 'NETWORK_ERROR' });
    expect(failed.phase).toBe('failed');
    expect(failed.notice?.code).toBe('NETWORK_ERROR');
  });
});

describe('server snapshots', () => {
  it('replaces the game with a newer snapshot', () => {
    const newer = makeGame({ version: 2, currentTurn: 'O' });
    expect(run(loadedAsX(), { type: 'state_received', game: newer }).game).toEqual(newer);
  });

  it('ignores a snapshot older than the one held (out-of-order delivery)', () => {
    const v3 = makeGame({ version: 3 });
    const v2 = makeGame({ version: 2 });
    const state = run(loadedAsX(v3), { type: 'state_received', game: v2 });
    expect(state.game).toEqual(v3);
  });

  it('accepts a snapshot with the same version (an idempotent duplicate)', () => {
    const v1 = makeGame({ version: 1 });
    expect(run(loadedAsX(v1), { type: 'state_received', game: v1 }).game).toBe(v1);
  });

  it('moves a seatless watcher from the join prompt to read-only when the room fills up', () => {
    const state = run(
      { type: 'loaded', game: waitingGame(), presence, seat: null },
      { type: 'state_received', game: makeGame({ version: 1 }) },
    );
    expect(state.phase).toBe('unavailable');
  });

  it('replaces presence wholesale', () => {
    const state = run(loadedAsX(), {
      type: 'presence_received',
      presence: { X: true, O: false },
    });
    expect(state.presence).toEqual({ X: true, O: false });
  });
});

describe('moves', () => {
  const connected: SessionAction = { type: 'connection_changed', status: 'connected' };

  it('marks a move pending until the acknowledgement arrives', () => {
    const pending = run(loadedAsX(), connected, { type: 'move_submitted' });
    expect(pending.pendingMove).toBe(true);
    expect(canPlay(pending)).toBe(false);

    const next = makeGame({ version: 2, currentTurn: 'O' });
    const accepted = sessionReducer(pending, { type: 'move_accepted', game: next });
    expect(accepted).toMatchObject({ pendingMove: false, game: next });
  });

  it('shows a notice and adopts the attached state when a move is rejected', () => {
    const latest = makeGame({ version: 4, currentTurn: 'O' });
    const state = run(
      loadedAsX(),
      connected,
      { type: 'move_submitted' },
      {
        type: 'move_rejected',
        code: 'STALE_STATE',
        game: latest,
      },
    );

    expect(state).toMatchObject({ pendingMove: false, game: latest });
    expect(state.notice?.code).toBe('STALE_STATE');
  });

  it('gives each notice a new id so a repeated error is announced again', () => {
    const rejected: SessionAction = { type: 'move_rejected', code: 'NOT_YOUR_TURN' };
    const first = run(loadedAsX(), rejected);
    const second = sessionReducer(first, rejected);
    expect(second.notice?.id).not.toBe(first.notice?.id);
  });

  it('dismisses only the notice it was asked to dismiss', () => {
    const state = run(loadedAsX(), { type: 'move_rejected', code: 'NOT_YOUR_TURN' });
    const id = state.notice?.id ?? -1;

    expect(sessionReducer(state, { type: 'notice_dismissed', id: id + 1 }).notice).not.toBeNull();
    expect(sessionReducer(state, { type: 'notice_dismissed', id }).notice).toBeNull();
  });
});

describe('joining and losing a seat', () => {
  it('switches to playing once joined', () => {
    const started = makeGame({ version: 1 });
    const state = run(
      { type: 'loaded', game: waitingGame(), presence, seat: null },
      { type: 'join_started' },
      { type: 'joined', game: started, seat: 'O' },
    );
    expect(state).toMatchObject({ phase: 'playing', seat: 'O', joining: false, game: started });
  });

  it('reports a failed join and stops the joining spinner', () => {
    const state = run(
      { type: 'loaded', game: waitingGame(), presence, seat: null },
      { type: 'join_started' },
      { type: 'join_failed', code: 'ROOM_FULL' },
    );
    expect(state).toMatchObject({ joining: false, notice: { code: 'ROOM_FULL' } });
  });

  it('drops the seat and falls back to the seatless view when the server rejects it', () => {
    const state = run(loadedAsX(waitingGame()), { type: 'seat_revoked', code: 'UNAUTHORIZED' });
    expect(state).toMatchObject({
      seat: null,
      phase: 'join_prompt',
      connection: 'offline',
      notice: { code: 'UNAUTHORIZED' },
    });
  });
});

describe('canPlay', () => {
  const connected: SessionAction = { type: 'connection_changed', status: 'connected' };

  it('is true only for the seat whose turn it is, while connected and idle', () => {
    expect(canPlay(run(loadedAsX(), connected))).toBe(true);
  });

  it.each<[string, SessionAction[]]>([
    ['not yet connected', [loadedAsX()]],
    ['reconnecting', [loadedAsX(), { type: 'connection_changed', status: 'reconnecting' }]],
    ["the opponent's turn", [loadedAsX(makeGame({ currentTurn: 'O' })), connected]],
    ['the game is over', [loadedAsX(makeGame({ status: 'X_WON', currentTurn: null })), connected]],
    ['the game has not started', [loadedAsX(waitingGame()), connected]],
    ['a seatless tab', [{ type: 'loaded', game: makeGame(), presence, seat: null }]],
  ])('is false when %s', (_case, actions) => {
    expect(canPlay(run(...actions))).toBe(false);
  });
});

describe('canAttemptMove', () => {
  const connected: SessionAction = { type: 'connection_changed', status: 'connected' };

  it.each<[string, SessionAction[]]>([
    ['it is this seat’s turn', [loadedAsX(), connected]],
    ["it is the opponent's turn", [loadedAsX(makeGame({ currentTurn: 'O' })), connected]],
  ])('is true for a connected, idle seat in a game in progress when %s', (_case, actions) => {
    expect(canAttemptMove(run(...actions))).toBe(true);
  });

  it.each<[string, SessionAction[]]>([
    ['not yet connected', [loadedAsX()]],
    ['reconnecting', [loadedAsX(), { type: 'connection_changed', status: 'reconnecting' }]],
    ['a move is awaiting the server', [loadedAsX(), connected, { type: 'move_submitted' }]],
    ['the game is over', [loadedAsX(makeGame({ status: 'X_WON', currentTurn: null })), connected]],
    ['the game has not started', [loadedAsX(waitingGame()), connected]],
    ['a seatless tab', [{ type: 'loaded', game: makeGame(), presence, seat: null }]],
  ])('is false when %s', (_case, actions) => {
    expect(canAttemptMove(run(...actions))).toBe(false);
  });
});
