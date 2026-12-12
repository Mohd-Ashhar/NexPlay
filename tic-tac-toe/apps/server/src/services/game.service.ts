import {
  ErrorCode,
  type CreateGameResponse,
  type GameStateDto,
  type GameSyncDto,
  type GetGameResponse,
  type JoinGameResponse,
  type MoveIntent,
} from '@ttt/shared';

import { generateSeatToken, hashSeatToken } from '../auth/seat-token';
import { countMarks, toPosition } from '../domain/board';
import { applyMove, createGame, FIRST_PLAYER, otherSymbol, startGame } from '../domain/engine';
import { silentLogger, type Logger } from '../lib/logger';
import {
  RoomCodeTakenError,
  type GameRecord,
  type GameRepository,
  type SeatRecord,
} from '../repositories/game.repository';
import { AppError } from './errors';
import { toGameStateDto } from './game-view';
import {
  nobodyConnected,
  noopPublisher,
  type GameEventPublisher,
  type PresenceReader,
} from './ports';
import { generateRoomCode } from './room-code';

/** The authenticated identity behind a request: one seat in one game. */
export type Seat = SeatRecord;

/** The room creator takes the first-moving symbol; the second player gets the other one. */
const HOST_SYMBOL = FIRST_PLAYER;
const GUEST_SYMBOL = otherSymbol(FIRST_PLAYER);

const MAX_ROOM_CODE_ATTEMPTS = 5;
const MAX_JOIN_ATTEMPTS = 3;

export interface GameServiceDeps {
  repository: GameRepository;
  publisher?: GameEventPublisher;
  presence?: PresenceReader;
  logger?: Logger;
  /** Injectable for tests (e.g. to force a room-code collision). */
  generateRoomCode?: () => string;
}

/**
 * Application use cases. This is the only place that combines the pure engine (rules), the
 * repository (persistence) and the publisher (real-time fan-out). Inputs arrive already
 * validated by the transport layer; every *game* decision is made here or in the engine.
 */
export class GameService {
  private readonly repository: GameRepository;
  private readonly publisher: GameEventPublisher;
  private readonly presence: PresenceReader;
  private readonly logger: Logger;
  private readonly nextRoomCode: () => string;

  constructor(deps: GameServiceDeps) {
    this.repository = deps.repository;
    this.publisher = deps.publisher ?? noopPublisher;
    this.presence = deps.presence ?? nobodyConnected;
    this.logger = deps.logger ?? silentLogger;
    this.nextRoomCode = deps.generateRoomCode ?? generateRoomCode;
  }

  /** Creates a room and seats the caller as X. */
  async createGame(): Promise<CreateGameResponse> {
    const playerToken = generateSeatToken();
    const host = { symbol: HOST_SYMBOL, tokenHash: hashSeatToken(playerToken) };

    for (let attempt = 1; attempt <= MAX_ROOM_CODE_ATTEMPTS; attempt++) {
      try {
        const game = await this.repository.createGameWithHost({
          roomCode: this.nextRoomCode(),
          snapshot: createGame(),
          host,
        });
        return this.grantSeat(game, HOST_SYMBOL, playerToken);
      } catch (error) {
        if (!(error instanceof RoomCodeTakenError)) throw error;
        this.logger.warn('Room code collision; retrying', { attempt });
      }
    }
    throw new Error(`Could not allocate a unique room code in ${MAX_ROOM_CODE_ATTEMPTS} attempts`);
  }

  /**
   * Seats the caller as O. Idempotent: a caller presenting a valid token for this game gets their
   * existing seat back instead of taking (or being refused) the other one.
   */
  async joinGame(roomCode: string, presentedToken: string | null): Promise<JoinGameResponse> {
    const existing = await this.requireGame(roomCode);
    const resumed = await this.seatInGame(presentedToken, existing);
    if (resumed && presentedToken) return this.grantSeat(existing, resumed.symbol, presentedToken);

    const playerToken = generateSeatToken();
    const seat = { symbol: GUEST_SYMBOL, tokenHash: hashSeatToken(playerToken) };

    // Re-validate on every attempt: if another joiner wins the race, the fresh read makes the
    // engine report ROOM_FULL rather than us guessing what happened.
    for (let attempt = 1; attempt <= MAX_JOIN_ATTEMPTS; attempt++) {
      const game = attempt === 1 ? existing : await this.requireGame(roomCode);
      const started = startGame(game.snapshot);
      if (!started.ok) throw new AppError(started.error);

      const result = await this.repository.seatSecondPlayer({
        gameId: game.id,
        expectedVersion: game.version,
        next: started.value,
        seat,
      });
      if (result.status === 'committed') {
        const granted = this.grantSeat(result.game, GUEST_SYMBOL, playerToken);
        this.publish(granted.game);
        return granted;
      }
    }
    throw new Error(`Join for room ${roomCode} did not settle in ${MAX_JOIN_ATTEMPTS} attempts`);
  }

  /** Public snapshot, plus the caller's seat when they present a valid token for this game. */
  async getGame(roomCode: string, presentedToken: string | null): Promise<GetGameResponse> {
    const game = await this.requireGame(roomCode);
    const seat = await this.seatInGame(presentedToken, game);
    return {
      game: toGameStateDto(game),
      presence: this.presence.presenceOf(game.id),
      you: seat ? { symbol: seat.symbol } : null,
    };
  }

  /**
   * Resolves a seat token to a seat in the given room (used by the Socket.IO handshake).
   * Checks the room first so an unknown room is reported as such.
   */
  async authenticate(roomCode: string, playerToken: string): Promise<Seat> {
    const game = await this.requireGame(roomCode);
    const seat = await this.repository.findSeatByTokenHash(hashSeatToken(playerToken));
    if (!seat) throw new AppError(ErrorCode.UNAUTHORIZED);
    if (seat.gameId !== game.id) throw new AppError(ErrorCode.NOT_A_PLAYER);
    return seat;
  }

  /** Latest state and presence for an authenticated seat. */
  async getSync(seat: Seat): Promise<GameSyncDto> {
    const game = await this.requireGameById(seat.gameId);
    return { game: toGameStateDto(game), presence: this.presence.presenceOf(game.id) };
  }

  /**
   * Validates and applies a move intent for an authenticated seat.
   *
   * The symbol comes from the seat, never from the client. `expectedVersion` must match the
   * stored version: a mismatch (duplicate submission, stale UI, or a lost race) is answered with
   * STALE_STATE plus the latest state, so the client can resynchronise without another request.
   */
  async makeMove(seat: Seat, intent: MoveIntent): Promise<GameStateDto> {
    const game = await this.requireGameById(seat.gameId);
    if (intent.expectedVersion !== game.version) {
      throw new AppError(ErrorCode.STALE_STATE, { game: toGameStateDto(game) });
    }

    const position = toPosition(intent.row, intent.col);
    const next = applyMove(game.snapshot, seat.symbol, position);
    if (!next.ok) throw new AppError(next.error);

    const result = await this.repository.commitMove({
      gameId: game.id,
      expectedVersion: game.version,
      next: next.value,
      move: {
        playerId: seat.playerId,
        symbol: seat.symbol,
        position,
        moveNumber: countMarks(game.snapshot.board) + 1,
      },
    });

    if (result.status === 'conflict') {
      const latest = await this.requireGameById(seat.gameId);
      throw new AppError(ErrorCode.STALE_STATE, { game: toGameStateDto(latest) });
    }

    const state = toGameStateDto(result.game);
    this.publish(state);
    return state;
  }

  // -------------------------------------------------------------------------------------------

  private async requireGame(roomCode: string): Promise<GameRecord> {
    const game = await this.repository.findByRoomCode(roomCode);
    if (!game) throw new AppError(ErrorCode.ROOM_NOT_FOUND);
    return game;
  }

  private async requireGameById(gameId: string): Promise<GameRecord> {
    const game = await this.repository.findById(gameId);
    if (!game) throw new AppError(ErrorCode.ROOM_NOT_FOUND);
    return game;
  }

  /** The seat behind `token` if it belongs to `game`, otherwise null. */
  private async seatInGame(token: string | null, game: GameRecord): Promise<Seat | null> {
    if (!token) return null;
    const seat = await this.repository.findSeatByTokenHash(hashSeatToken(token));
    return seat?.gameId === game.id ? seat : null;
  }

  private grantSeat(
    game: GameRecord,
    symbol: Seat['symbol'],
    playerToken: string,
  ): CreateGameResponse {
    return {
      roomCode: game.roomCode,
      playerToken,
      you: { symbol },
      game: toGameStateDto(game),
    };
  }

  /**
   * Fan-out happens after the write has committed. A publishing failure must not turn a
   * successful move into an error response, so it is logged; clients still resync on reconnect.
   */
  private publish(game: GameStateDto): void {
    try {
      this.publisher.gameUpdated(game);
    } catch (error) {
      this.logger.error('Failed to publish game update', { roomCode: game.roomCode, error });
    }
  }
}
