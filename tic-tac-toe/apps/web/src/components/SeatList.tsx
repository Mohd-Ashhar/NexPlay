import {
  PLAYER_SYMBOLS,
  type GameStateDto,
  type PlayerSymbol,
  type PresenceDto,
} from '@ttt/shared';

import { Mark } from './Mark';

interface SeatListProps {
  game: GameStateDto;
  presence: PresenceDto;
  seat: PlayerSymbol | null;
}

function seatState(game: GameStateDto, presence: PresenceDto, symbol: PlayerSymbol) {
  if (!game.seats[symbol].taken) return { text: 'Not joined yet', online: false };
  return presence[symbol] ? { text: 'Online', online: true } : { text: 'Offline', online: false };
}

/** The two players: which one is you, and whether each is connected right now. */
export function SeatList({ game, presence, seat }: SeatListProps) {
  return (
    <ul className="grid grid-cols-2 gap-3" aria-label="Players">
      {PLAYER_SYMBOLS.map((symbol) => {
        const state = seatState(game, presence, symbol);
        const name = seat === null ? `Player ${symbol}` : symbol === seat ? 'You' : 'Opponent';
        return (
          <li
            key={symbol}
            className={`bg-board-raised flex items-center gap-3 rounded-lg border-2 px-3 py-2.5 ${
              game.currentTurn === symbol
                ? symbol === 'X'
                  ? 'border-x'
                  : 'border-o'
                : 'border-transparent'
            }`}
          >
            <Mark symbol={symbol} className="h-8 w-8 shrink-0" />
            <div className="min-w-0">
              <p className="truncate font-bold">{name}</p>
              <p className="text-chalk-dim flex items-center gap-1.5 text-sm">
                <span
                  aria-hidden="true"
                  className={`inline-block h-2 w-2 rounded-full ${state.online ? 'bg-chalk' : 'border-chalk-dim border'}`}
                />
                {state.text}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
