import { describe, expect, it } from 'vitest';

import { ROOM, X_TOKEN } from '../../test/fixtures';
import { clearSeat, loadSeat, saveSeat } from './seat-store';

describe('seat store', () => {
  it('round-trips a seat per room in sessionStorage', () => {
    saveSeat(ROOM, { playerToken: X_TOKEN, symbol: 'X' });

    expect(loadSeat(ROOM)).toEqual({ playerToken: X_TOKEN, symbol: 'X' });
    expect(loadSeat('ZZZZZZ')).toBeNull();
    expect(sessionStorage.getItem(`ttt.seat.${ROOM}`)).not.toBeNull();
  });

  it('clears a seat', () => {
    saveSeat(ROOM, { playerToken: X_TOKEN, symbol: 'X' });
    clearSeat(ROOM);
    expect(loadSeat(ROOM)).toBeNull();
  });

  it.each([
    ['not JSON', '{oops'],
    ['a malformed token', JSON.stringify({ playerToken: 'short', symbol: 'X' })],
    ['an unknown symbol', JSON.stringify({ playerToken: X_TOKEN, symbol: 'Z' })],
  ])('discards an entry that is %s', (_case, raw) => {
    sessionStorage.setItem(`ttt.seat.${ROOM}`, raw);

    expect(loadSeat(ROOM)).toBeNull();
    expect(sessionStorage.getItem(`ttt.seat.${ROOM}`)).toBeNull();
  });
});
