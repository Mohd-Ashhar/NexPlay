import { PLAYER_SYMBOLS, playerTokenSchema } from '@ttt/shared';
import { z } from 'zod';

/**
 * Where a player's seat token lives between page loads.
 *
 * sessionStorage, deliberately not localStorage:
 * - it survives a page refresh, which is what game recovery needs;
 * - it is per tab, so two tabs in one browser can hold the X and O seats (how most people try a
 *   two-player game locally). With localStorage both tabs would claim the same seat.
 * Trade-off: closing the tab gives up the seat (there are no accounts in this app).
 */

const storedSeatSchema = z.object({
  playerToken: playerTokenSchema,
  symbol: z.enum(PLAYER_SYMBOLS),
});

export type StoredSeat = z.infer<typeof storedSeatSchema>;

const keyFor = (roomCode: string) => `ttt.seat.${roomCode}`;

export function loadSeat(roomCode: string): StoredSeat | null {
  const raw = sessionStorage.getItem(keyFor(roomCode));
  if (raw === null) return null;

  try {
    const parsed = storedSeatSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    // fall through: unreadable entries are discarded below
  }
  sessionStorage.removeItem(keyFor(roomCode));
  return null;
}

export function saveSeat(roomCode: string, seat: StoredSeat): void {
  sessionStorage.setItem(keyFor(roomCode), JSON.stringify(seat));
}

export function clearSeat(roomCode: string): void {
  sessionStorage.removeItem(keyFor(roomCode));
}
