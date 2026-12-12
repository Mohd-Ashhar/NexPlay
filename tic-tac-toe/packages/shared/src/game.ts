/**
 * Core game vocabulary shared by the server and the web client.
 *
 * These are *read models*: the server computes every value in them. The client only renders them and
 * never derives authoritative facts (turn, winner, board) on its own.
 */

export const PLAYER_SYMBOLS = ['X', 'O'] as const;
export type PlayerSymbol = (typeof PLAYER_SYMBOLS)[number];

export const GAME_STATUSES = [
  'WAITING_FOR_PLAYER',
  'IN_PROGRESS',
  'X_WON',
  'O_WON',
  'DRAW',
] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

const TERMINAL_STATUSES: ReadonlySet<GameStatus> = new Set<GameStatus>(['X_WON', 'O_WON', 'DRAW']);

/** A game in a terminal status accepts no further joins or moves. */
export function isTerminalStatus(status: GameStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

/** The board is BOARD_SIZE × BOARD_SIZE; rows and columns are zero-based. */
export const BOARD_SIZE = 3;

export type CellValue = PlayerSymbol | null;

/** Board addressed as `board[row][col]`. */
export type BoardMatrix = CellValue[][];

/** A `[row, col]` pair, used to describe the winning line. */
export type CellCoordinate = [row: number, col: number];

/**
 * Room codes are short, human-shareable identifiers. Ambiguous glyphs (0/O, 1/I/L) are excluded so a
 * code read aloud or copied by hand is unambiguous. 31 symbols ^ 6 ≈ 8.9 × 10^8 combinations.
 *
 * A room code is *not* a secret: it only locates a game. Acting in a game requires a seat token.
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

/**
 * Seat tokens are 32 random bytes encoded as unpadded base64url, which is always 43 characters.
 * The server stores only a SHA-256 hash of the token.
 */
export const PLAYER_TOKEN_LENGTH = 43;

export interface SeatStatusDto {
  taken: boolean;
}

/**
 * Durable, versioned game state. `version` increases by one on every persisted change (join, move);
 * clients discard any snapshot whose version is lower than the one they already hold.
 */
export interface GameStateDto {
  roomCode: string;
  status: GameStatus;
  board: BoardMatrix;
  /** Non-null only while the game is IN_PROGRESS. */
  currentTurn: PlayerSymbol | null;
  /** Non-null only for X_WON / O_WON. */
  winner: PlayerSymbol | null;
  /** The three cells that won the game, or null. */
  winningLine: CellCoordinate[] | null;
  moveCount: number;
  seats: Record<PlayerSymbol, SeatStatusDto>;
  version: number;
  /** ISO-8601 timestamp of the last persisted change. */
  updatedAt: string;
}

/**
 * Ephemeral connection presence per seat (true = at least one live socket for that seat).
 * Deliberately separate from GameStateDto: presence is not persisted and does not bump `version`.
 */
export type PresenceDto = Record<PlayerSymbol, boolean>;

/** Identifies which seat the current client occupies. */
export interface SeatDto {
  symbol: PlayerSymbol;
}

/** Full state a client needs to (re)render a game. */
export interface GameSyncDto {
  game: GameStateDto;
  presence: PresenceDto;
}
