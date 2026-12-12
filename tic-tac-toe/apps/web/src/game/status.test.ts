import { describe, expect, it } from 'vitest';

import { makeGame, waitingGame } from '../../test/fixtures';
import { statusFor } from './status';

const bothOnline = { X: true, O: true };

describe('statusFor', () => {
  it('asks the host to share the link while waiting', () => {
    expect(statusFor(waitingGame(), 'X', bothOnline)).toMatchObject({
      headline: 'Waiting for an opponent',
      tone: null,
    });
  });

  it("tells the player it's their turn, in their colour", () => {
    expect(statusFor(makeGame({ currentTurn: 'O' }), 'O', bothOnline)).toEqual({
      headline: 'Your turn',
      detail: "You're O. Pick an empty square.",
      tone: 'O',
    });
  });

  it('names the opponent while waiting for their move', () => {
    expect(statusFor(makeGame({ currentTurn: 'O' }), 'X', bothOnline)).toMatchObject({
      headline: "O's turn",
      detail: "You're X. Waiting for O to move.",
      tone: 'O',
    });
  });

  it('says when the opponent is offline', () => {
    const status = statusFor(makeGame({ currentTurn: 'O' }), 'X', { X: true, O: false });
    expect(status.detail).toBe("O is offline. The game picks up when they're back.");
  });

  it('reports a win and a loss from each player’s point of view', () => {
    const xWon = makeGame({ status: 'X_WON', currentTurn: null, winner: 'X' });
    expect(statusFor(xWon, 'X', bothOnline).headline).toBe('You won');
    expect(statusFor(xWon, 'O', bothOnline)).toMatchObject({
      headline: 'You lost',
      detail: 'X got three in a row.',
    });
    expect(statusFor(xWon, null, bothOnline).headline).toBe('X won');
  });

  it('reports a draw in neutral chalk', () => {
    const draw = makeGame({ status: 'DRAW', currentTurn: null });
    expect(statusFor(draw, 'O', bothOnline)).toMatchObject({ headline: "It's a draw", tone: null });
  });

  it('describes whose turn it is to a seatless viewer', () => {
    expect(statusFor(makeGame(), null, bothOnline).headline).toBe("X's turn");
  });
});
