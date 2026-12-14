import type { BoardMatrix, CellCoordinate, PlayerSymbol } from '@ttt/shared';
import { useState, type CSSProperties } from 'react';

import { Mark } from './Mark';

interface BoardProps {
  board: BoardMatrix;
  winningLine: CellCoordinate[] | null;
  winner: PlayerSymbol | null;
  /** True only when this player may place a mark right now (their turn, connected, idle). */
  interactive: boolean;
  /**
   * True when clicks are sent to the server at all: a seated, connected player in a game in
   * progress. Clicks on cells that are not playable (occupied, or not this player's turn) are still
   * sent, so the server rejects them and the player sees why. Defaults to `interactive`.
   */
  acceptsInput?: boolean;
  /** Waiting for the server to acknowledge a move. */
  busy?: boolean;
  /** This player's symbol, previewed faintly on empty cells while it is their turn. */
  previewSymbol?: PlayerSymbol | null;
  onPlay?: (row: number, col: number) => void;
}

/** Hand-drawn grid: four slightly uneven chalk lines, no outer frame. */
function GridLines() {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="text-chalk/85 pointer-events-none absolute inset-0 h-full w-full"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      filter="url(#chalk-texture)"
    >
      <path d="M34 5 Q33.2 50 34.4 95" />
      <path d="M66.4 4.5 Q67.3 51 66 95.5" />
      <path d="M5 33.8 Q50 32.8 95 34.3" />
      <path d="M4.5 66.3 Q51 67.2 95.5 65.9" />
    </svg>
  );
}

const centre = (index: number) => ((index + 0.5) / 3) * 100;

/** The chalk stroke struck through the three winning cells. */
function WinningStroke({
  line,
  winner,
  animate,
}: {
  line: CellCoordinate[];
  winner: PlayerSymbol;
  animate: boolean;
}) {
  const first = line[0];
  const last = line[line.length - 1];
  if (!first || !last) return null;

  // Extend the stroke a little past the outer cell centres, like a quick chalk slash.
  const [x1, y1, x2, y2] = [centre(first[1]), centre(first[0]), centre(last[1]), centre(last[0])];
  const [dx, dy] = [(x2 - x1) * 0.12, (y2 - y1) * 0.12];

  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${winner === 'X' ? 'text-x' : 'text-o'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      filter="url(#chalk-texture)"
      data-testid="winning-stroke"
    >
      <path
        d={`M${x1 - dx} ${y1 - dy} L${x2 + dx} ${y2 + dy}`}
        pathLength={1}
        className={animate ? 'chalk-stroke' : undefined}
        style={{ '--draw-delay': '420ms', '--draw-duration': '420ms' } as CSSProperties}
      />
    </svg>
  );
}

/**
 * The 3×3 board. It renders server state only; clicking a cell sends an intent through `onPlay`
 * and nothing changes until the server answers. The board does not judge whether a move is legal:
 * an occupied cell or an out-of-turn click is still sent, and the server's error is shown.
 */
export function Board({
  board,
  winningLine,
  winner,
  interactive,
  acceptsInput = interactive,
  busy = false,
  previewSymbol = null,
  onPlay,
}: BoardProps) {
  // Marks present when the board first renders (page load, refresh) appear instantly; only marks
  // the server confirms while the page is open are drawn.
  const [initialBoard] = useState(board);
  const [initialWinningLine] = useState(winningLine);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[26rem]">
      <GridLines />
      <div
        role="group"
        aria-label="Game board"
        aria-busy={busy}
        className={`absolute inset-0 grid grid-cols-3 grid-rows-3 ${busy ? 'cursor-progress' : ''}`}
      >
        {board.map((row, rowIndex) =>
          row.map((cell, colIndex) => {
            const playable = interactive && cell === null;
            return (
              <button
                key={`${rowIndex}-${colIndex}`}
                type="button"
                aria-disabled={!playable}
                aria-label={`Row ${rowIndex + 1}, column ${colIndex + 1}: ${cell ?? 'empty'}`}
                onClick={() => {
                  if (acceptsInput) onPlay?.(rowIndex, colIndex);
                }}
                className={`group relative rounded-sm p-[15%] focus-visible:outline-offset-[-8px] ${
                  playable
                    ? 'hover:bg-chalk/5 cursor-pointer'
                    : acceptsInput
                      ? 'cursor-not-allowed'
                      : 'cursor-default'
                }`}
              >
                {cell ? (
                  <Mark
                    symbol={cell}
                    animate={initialBoard[rowIndex]?.[colIndex] !== cell}
                    className="h-full w-full"
                  />
                ) : playable && previewSymbol ? (
                  <Mark
                    symbol={previewSymbol}
                    className="h-full w-full opacity-0 transition-opacity group-hover:opacity-25 group-focus-visible:opacity-25"
                  />
                ) : null}
              </button>
            );
          }),
        )}
      </div>
      {winningLine && winner ? (
        <WinningStroke line={winningLine} winner={winner} animate={initialWinningLine === null} />
      ) : null}
    </div>
  );
}
