-- CreateEnum
CREATE TYPE "player_symbol" AS ENUM ('X', 'O');

-- CreateEnum
CREATE TYPE "game_status" AS ENUM ('WAITING_FOR_PLAYER', 'IN_PROGRESS', 'X_WON', 'O_WON', 'DRAW');

-- CreateTable
CREATE TABLE "games" (
    "id" UUID NOT NULL,
    "room_code" VARCHAR(6) NOT NULL,
    "status" "game_status" NOT NULL DEFAULT 'WAITING_FOR_PLAYER',
    "board" CHAR(9) NOT NULL DEFAULT '---------',
    "current_turn" "player_symbol",
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "symbol" "player_symbol" NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moves" (
    "id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "player_id" UUID NOT NULL,
    "symbol" "player_symbol" NOT NULL,
    "position" INTEGER NOT NULL,
    "move_number" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "games_room_code_key" ON "games"("room_code");

-- CreateIndex
CREATE UNIQUE INDEX "players_token_hash_key" ON "players"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "players_game_id_symbol_key" ON "players"("game_id", "symbol");

-- CreateIndex
CREATE INDEX "moves_player_id_idx" ON "moves"("player_id");

-- CreateIndex
CREATE UNIQUE INDEX "moves_game_id_move_number_key" ON "moves"("game_id", "move_number");

-- CreateIndex
CREATE UNIQUE INDEX "moves_game_id_position_key" ON "moves"("game_id", "position");

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moves" ADD CONSTRAINT "moves_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moves" ADD CONSTRAINT "moves_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- -----------------------------------------------------------------------------------------------
-- Hand-written integrity constraints.
-- Prisma does not model CHECK constraints but preserves them. They make PostgreSQL itself reject
-- impossible game state, independently of any application code path.
-- -----------------------------------------------------------------------------------------------

ALTER TABLE "games"
  -- Exactly nine cells of 'X', 'O' or '-' (empty).
  ADD CONSTRAINT "games_board_format_check" CHECK ("board" ~ '^[XO-]{9}$'),
  -- Mirrors ROOM_CODE_ALPHABET in @ttt/shared (31 symbols, no 0/O/1/I/L); a test guards drift.
  ADD CONSTRAINT "games_room_code_format_check" CHECK ("room_code" ~ '^[A-HJKMNP-Z2-9]{6}$'),
  ADD CONSTRAINT "games_version_non_negative_check" CHECK ("version" >= 0),
  -- A game has a current turn if and only if it is in progress.
  ADD CONSTRAINT "games_turn_matches_status_check"
    CHECK (("status" = 'IN_PROGRESS') = ("current_turn" IS NOT NULL)),
  -- A game has a finish time if and only if it has ended.
  ADD CONSTRAINT "games_finished_at_matches_status_check"
    CHECK (("status" IN ('X_WON', 'O_WON', 'DRAW')) = ("finished_at" IS NOT NULL));

ALTER TABLE "players"
  -- Lowercase hex SHA-256 digest; a raw token can never be stored by mistake.
  ADD CONSTRAINT "players_token_hash_format_check" CHECK ("token_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "moves"
  ADD CONSTRAINT "moves_position_range_check" CHECK ("position" BETWEEN 0 AND 8),
  ADD CONSTRAINT "moves_move_number_range_check" CHECK ("move_number" BETWEEN 1 AND 9);
