import type { GameStateDto, PlayerSymbol, PresenceDto } from '@ttt/shared';

export interface StatusText {
  headline: string;
  detail: string;
  /** Whose chalk colour the headline takes; null for neutral chalk. */
  tone: PlayerSymbol | null;
}

const other = (symbol: PlayerSymbol): PlayerSymbol => (symbol === 'X' ? 'O' : 'X');

/**
 * The words above the board. Pure presentation of server facts (status, turn, winner, presence)
 * from the viewer's point of view; nothing here decides the game.
 */
export function statusFor(
  game: GameStateDto,
  seat: PlayerSymbol | null,
  presence: PresenceDto,
): StatusText {
  switch (game.status) {
    case 'WAITING_FOR_PLAYER':
      return {
        headline: 'Waiting for an opponent',
        detail: seat
          ? 'Send the invite link below. The game starts as soon as someone joins.'
          : 'One seat is open in this game.',
        tone: null,
      };

    case 'IN_PROGRESS': {
      const turn = game.currentTurn ?? 'X';
      if (!seat) {
        return {
          headline: `${turn}'s turn`,
          detail: 'This game already has two players.',
          tone: turn,
        };
      }
      if (turn === seat) {
        return {
          headline: 'Your turn',
          detail: `You're ${seat}. Pick an empty square.`,
          tone: seat,
        };
      }
      const opponent = other(seat);
      return {
        headline: `${opponent}'s turn`,
        detail: presence[opponent]
          ? `You're ${seat}. Waiting for ${opponent} to move.`
          : `${opponent} is offline. The game picks up when they're back.`,
        tone: opponent,
      };
    }

    case 'X_WON':
    case 'O_WON': {
      const winner: PlayerSymbol = game.status === 'X_WON' ? 'X' : 'O';
      if (!seat) return { headline: `${winner} won`, detail: 'Three in a row.', tone: winner };
      return winner === seat
        ? { headline: 'You won', detail: 'Three in a row.', tone: winner }
        : { headline: 'You lost', detail: `${winner} got three in a row.`, tone: winner };
    }

    case 'DRAW':
      return {
        headline: "It's a draw",
        detail: 'The board is full and nobody has a line.',
        tone: null,
      };
  }
}
