import { isTerminalStatus, type PlayerSymbol } from '@ttt/shared';

import { parseBoard, serializeBoard } from '../domain/board';
import type { GameSnapshot } from '../domain/engine';
import { Prisma, type PrismaClient } from '../generated/prisma/client';

/**
 * Persistence for games, seats and moves.
 *
 * Every state-changing write is *conditional* on the version the caller read:
 *
 *   UPDATE games SET ..., version = version + 1 WHERE id = $id AND version = $expectedVersion
 *
 * Under PostgreSQL's default READ COMMITTED isolation, two concurrent writers for the same version
 * serialise on the row lock. The second one re-evaluates its WHERE clause against the committed
 * row, finds the version has moved on, and updates 0 rows. That is reported as a `conflict`, so at
 * most one write per version can ever succeed, across any number of server instances.
 *
 * Unique constraints on `players` and `moves` are a second, independent guard: if application logic
 * were ever wrong, the database would still refuse a third seat or a second mark in one cell.
 */

/** A game as the application layer sees it. */
export interface GameRecord {
  readonly id: string;
  readonly roomCode: string;
  readonly snapshot: GameSnapshot;
  readonly version: number;
  /** Which seats are occupied. */
  readonly seats: Readonly<Record<PlayerSymbol, boolean>>;
  readonly updatedAt: Date;
}

/** A seat resolved from a token hash: who the caller is and which game they belong to. */
export interface SeatRecord {
  readonly playerId: string;
  readonly gameId: string;
  readonly roomCode: string;
  readonly symbol: PlayerSymbol;
}

export interface NewSeat {
  readonly symbol: PlayerSymbol;
  readonly tokenHash: string;
}

export interface NewMove {
  readonly playerId: string;
  readonly symbol: PlayerSymbol;
  readonly position: number;
  readonly moveNumber: number;
}

export type CommitResult =
  { readonly status: 'committed'; readonly game: GameRecord } | { readonly status: 'conflict' };

/** The randomly generated room code is already in use; the caller should retry with a new one. */
export class RoomCodeTakenError extends Error {
  override readonly name = 'RoomCodeTakenError';
  readonly roomCode: string;

  constructor(roomCode: string) {
    super(`Room code ${roomCode} is already in use`);
    this.roomCode = roomCode;
  }
}

const gameInclude = { players: { select: { symbol: true } } } satisfies Prisma.GameInclude;
type GameRow = Prisma.GameGetPayload<{ include: typeof gameInclude }>;

function toGameRecord(row: GameRow): GameRecord {
  const taken = new Set(row.players.map((player) => player.symbol));
  return {
    id: row.id,
    roomCode: row.roomCode,
    snapshot: {
      status: row.status,
      board: parseBoard(row.board),
      currentTurn: row.currentTurn,
    },
    version: row.version,
    seats: { X: taken.has('X'), O: taken.has('O') },
    updatedAt: row.updatedAt,
  };
}

/** Columns written whenever a snapshot is persisted. */
function snapshotColumns(snapshot: GameSnapshot) {
  return {
    status: snapshot.status,
    board: serializeBoard(snapshot.board),
    currentTurn: snapshot.currentTurn,
    finishedAt: isTerminalStatus(snapshot.status) ? new Date() : null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export class GameRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  /**
   * Creates a game together with its host's seat (one atomic insert).
   * @throws RoomCodeTakenError if the room code collides with an existing game.
   */
  async createGameWithHost(input: {
    roomCode: string;
    snapshot: GameSnapshot;
    host: NewSeat;
  }): Promise<GameRecord> {
    try {
      const row = await this.prisma.game.create({
        data: {
          roomCode: input.roomCode,
          ...snapshotColumns(input.snapshot),
          players: { create: { symbol: input.host.symbol, tokenHash: input.host.tokenHash } },
        },
        include: gameInclude,
      });
      return toGameRecord(row);
    } catch (error) {
      // room_code is the only unique key a fresh game can collide on (token hashes are 256-bit).
      if (isUniqueViolation(error)) throw new RoomCodeTakenError(input.roomCode);
      throw error;
    }
  }

  async findByRoomCode(roomCode: string): Promise<GameRecord | null> {
    const row = await this.prisma.game.findUnique({ where: { roomCode }, include: gameInclude });
    return row ? toGameRecord(row) : null;
  }

  async findById(gameId: string): Promise<GameRecord | null> {
    const row = await this.prisma.game.findUnique({ where: { id: gameId }, include: gameInclude });
    return row ? toGameRecord(row) : null;
  }

  async findSeatByTokenHash(tokenHash: string): Promise<SeatRecord | null> {
    const row = await this.prisma.player.findUnique({
      where: { tokenHash },
      select: { id: true, gameId: true, symbol: true, game: { select: { roomCode: true } } },
    });
    return row
      ? { playerId: row.id, gameId: row.gameId, roomCode: row.game.roomCode, symbol: row.symbol }
      : null;
  }

  /**
   * Seats the second player and persists the started game, if and only if the game is still
   * waiting at `expectedVersion`.
   */
  async seatSecondPlayer(input: {
    gameId: string;
    expectedVersion: number;
    next: GameSnapshot;
    seat: NewSeat;
  }): Promise<CommitResult> {
    return this.commitConditionally(input.gameId, async (tx) => {
      const { count } = await tx.game.updateMany({
        where: { id: input.gameId, version: input.expectedVersion, status: 'WAITING_FOR_PLAYER' },
        data: { ...snapshotColumns(input.next), version: { increment: 1 } },
      });
      if (count === 0) return false;

      await tx.player.create({
        data: { gameId: input.gameId, symbol: input.seat.symbol, tokenHash: input.seat.tokenHash },
      });
      return true;
    });
  }

  /**
   * Persists the snapshot produced by a move and appends the move to the log, if and only if the
   * game is still at `expectedVersion`.
   */
  async commitMove(input: {
    gameId: string;
    expectedVersion: number;
    next: GameSnapshot;
    move: NewMove;
  }): Promise<CommitResult> {
    return this.commitConditionally(input.gameId, async (tx) => {
      const { count } = await tx.game.updateMany({
        where: { id: input.gameId, version: input.expectedVersion },
        data: { ...snapshotColumns(input.next), version: { increment: 1 } },
      });
      if (count === 0) return false;

      await tx.move.create({ data: { gameId: input.gameId, ...input.move } });
      return true;
    });
  }

  /**
   * Runs `work` in a transaction. `work` returns false when its conditional update matched no row
   * (stale version). A unique-constraint violation also means a concurrent writer won: the whole
   * transaction rolls back and is reported as a conflict.
   */
  private async commitConditionally(
    gameId: string,
    work: (tx: Prisma.TransactionClient) => Promise<boolean>,
  ): Promise<CommitResult> {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        if (!(await work(tx))) return null;
        return tx.game.findUniqueOrThrow({ where: { id: gameId }, include: gameInclude });
      });
      return row ? { status: 'committed', game: toGameRecord(row) } : { status: 'conflict' };
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'conflict' };
      throw error;
    }
  }
}
