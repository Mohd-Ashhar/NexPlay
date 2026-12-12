import { describe, expect, it } from 'vitest';

import { PresenceTracker } from '../../src/realtime/presence-tracker';

describe('PresenceTracker', () => {
  it('reports nobody online for an unknown game', () => {
    expect(new PresenceTracker().presenceOf('game-1')).toEqual({ X: false, O: false });
  });

  it('reports a transition only when a seat goes offline -> online', () => {
    const tracker = new PresenceTracker();

    expect(tracker.connect('game-1', 'X', 'socket-a')).toBe(true);
    expect(tracker.connect('game-1', 'X', 'socket-b')).toBe(false); // second tab: already online
    expect(tracker.presenceOf('game-1')).toEqual({ X: true, O: false });
  });

  it('keeps a seat online until its last socket disconnects', () => {
    const tracker = new PresenceTracker();
    tracker.connect('game-1', 'O', 'tab-1');
    tracker.connect('game-1', 'O', 'tab-2');

    expect(tracker.disconnect('game-1', 'O', 'tab-1')).toBe(false);
    expect(tracker.presenceOf('game-1').O).toBe(true);
    expect(tracker.disconnect('game-1', 'O', 'tab-2')).toBe(true);
    expect(tracker.presenceOf('game-1').O).toBe(false);
  });

  it('tracks seats and games independently', () => {
    const tracker = new PresenceTracker();
    tracker.connect('game-1', 'X', 's1');
    tracker.connect('game-2', 'O', 's2');

    expect(tracker.presenceOf('game-1')).toEqual({ X: true, O: false });
    expect(tracker.presenceOf('game-2')).toEqual({ X: false, O: true });
  });

  it('ignores disconnects for sockets it never saw', () => {
    const tracker = new PresenceTracker();
    tracker.connect('game-1', 'X', 's1');

    expect(tracker.disconnect('game-1', 'X', 'unknown')).toBe(false);
    expect(tracker.disconnect('game-1', 'O', 's1')).toBe(false); // wrong seat
    expect(tracker.disconnect('game-9', 'X', 's1')).toBe(false); // wrong game
    expect(tracker.presenceOf('game-1').X).toBe(true);
  });

  it('forgets a game once nobody is connected, so memory does not grow without bound', () => {
    const tracker = new PresenceTracker();
    tracker.connect('game-1', 'X', 's1');
    tracker.connect('game-1', 'O', 's2');
    expect(tracker.trackedGameCount).toBe(1);

    tracker.disconnect('game-1', 'X', 's1');
    expect(tracker.trackedGameCount).toBe(1);
    tracker.disconnect('game-1', 'O', 's2');
    expect(tracker.trackedGameCount).toBe(0);
  });
});
