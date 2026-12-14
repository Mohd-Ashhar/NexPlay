# Tic Tac Toe: Low-Level Design

Companion to the [High-Level Design](HLD.md). This document covers the data model, the rules
engine, the REST and Socket.IO contracts, validation, concurrency and recovery. Every contract
type named here is defined once in `tic-tac-toe/packages/shared` and imported by both the server
and the client.

## 1. Code layout

| Path | Contents |
|---|---|
| `packages/shared/src` | The contract: DTO types, Zod schemas, error codes and messages, REST routes, typed Socket.IO event maps |
| `apps/server/src/domain` | Board model and the pure rules engine (`engine.ts`); 100% line and branch coverage is enforced |
| `apps/server/src/services` | `GameService` (use cases), `AppError`, DTO projection (`game-view.ts`), outbound ports |
| `apps/server/src/repositories` | `GameRepository`: Prisma access with version-conditional writes |
| `apps/server/src/http` | Express app, routers, CORS/no-cache/logging middleware, error handler |
| `apps/server/src/realtime` | Socket.IO gateway, `PresenceTracker`, `SocketGamePublisher` |
| `apps/server/src/server.ts` | Composition root: builds and wires every object; graceful `close()` |
| `apps/server/prisma` | Schema and the single migration, including hand-written CHECK constraints |
| `apps/web/src` | React client: `api/` (REST and socket clients), `game/` (reducer and session hook), `session/` (seat store), `components/`, `pages/` |

Dependencies point inwards: transports depend on the service, the service on the engine and the
repository. The engine imports nothing but shared types.

## 2. Data model

```mermaid
erDiagram
  games ||--o{ players : "seats (at most 2)"
  games ||--o{ moves : "log (at most 9)"
  players ||--o{ moves : makes

  games {
    uuid id PK
    varchar room_code UK "6 chars, unambiguous alphabet"
    game_status status "WAITING_FOR_PLAYER, IN_PROGRESS, X_WON, O_WON, DRAW"
    char board "9 chars of X, O or -"
    player_symbol current_turn "null unless IN_PROGRESS"
    int version "optimistic concurrency token"
    timestamptz created_at
    timestamptz updated_at
    timestamptz finished_at "null unless finished"
  }
  players {
    uuid id PK
    uuid game_id FK
    player_symbol symbol
    char token_hash UK "SHA-256 hex of the seat token"
    timestamptz joined_at
  }
  moves {
    uuid id PK
    uuid game_id FK
    uuid player_id FK
    player_symbol symbol
    int position "0 to 8, row * 3 + col"
    int move_number "1 to 9"
    timestamptz created_at
  }
```

- `games` holds the current snapshot, so reading a game is one row plus its seats. The board is
  stored as `CHAR(9)` (for example `X-O------`) and exposed to clients as a 3×3 matrix.
- `moves` is an append-only log written in the same transaction as the snapshot update. It is an
  audit trail and a second guard, not the source of the board.
- Derived on read, never stored: `winner` (from `status`), `winningLine` (from evaluating the
  board) and `moveCount` (marks on the board).

**Constraints enforced by PostgreSQL** (from `prisma/migrations/.../migration.sql`):

| Constraint | Prevents |
|---|---|
| `UNIQUE (game_id, symbol)` on `players` | A third seat, or two X seats |
| `UNIQUE (game_id, move_number)` on `moves` | Two accepted moves for the same turn |
| `UNIQUE (game_id, position)` on `moves` | Two marks in one cell |
| `UNIQUE (room_code)`, `UNIQUE (token_hash)` | Ambiguous lookups |
| `CHECK board ~ '^[XO-]{9}$'` | A malformed board |
| `CHECK room_code ~ '^[A-HJKMNP-Z2-9]{6}$'` | Codes outside the shared alphabet |
| `CHECK (status = 'IN_PROGRESS') = (current_turn IS NOT NULL)` | A turn in a game that is not being played, or the reverse |
| `CHECK (status is terminal) = (finished_at IS NOT NULL)` | A finished game without a finish time, or the reverse |
| `CHECK token_hash ~ '^[0-9a-f]{64}$'` | Storing a raw token by mistake |
| `CHECK position BETWEEN 0 AND 8`, `move_number BETWEEN 1 AND 9`, `version >= 0` | Out-of-range values |

All foreign keys cascade on delete, so removing a game removes its seats and moves.

## 3. Rules engine

`domain/engine.ts` is pure: no I/O, clock or randomness. It works on
`GameSnapshot { status, board: Cell[9], currentTurn }` and returns `Result<GameSnapshot, ErrorCode>`.

```mermaid
stateDiagram-v2
  [*] --> WAITING_FOR_PLAYER: create (creator seated as X)
  WAITING_FOR_PLAYER --> IN_PROGRESS: second player joins (X to move)
  IN_PROGRESS --> IN_PROGRESS: move, no line, board not full (turn passes)
  IN_PROGRESS --> X_WON: X completes a line
  IN_PROGRESS --> O_WON: O completes a line
  IN_PROGRESS --> DRAW: board full, no line
  X_WON --> [*]
  O_WON --> [*]
  DRAW --> [*]
```

`applyMove(game, symbol, position)` checks in a fixed order, so the most fundamental problem is the
one reported:

1. `WAITING_FOR_PLAYER` → `GAME_NOT_STARTED`; a terminal status → `GAME_ALREADY_FINISHED`
2. position outside 0..8 → `INVALID_POSITION`
3. `symbol !== currentTurn` → `NOT_YOUR_TURN`
4. cell taken → `CELL_OCCUPIED`
5. Place the mark and evaluate the board against the 8 winning lines. **A win is checked before a
   draw**, because the ninth move can complete a line. The result sets the new status and either
   passes the turn or clears it.

`startGame` returns `GAME_ALREADY_FINISHED` for a terminal game and `ROOM_FULL` for one that is
already in progress.

## 4. REST API

Base path `/api`. Requests carry no body: everything comes from the URL and the optional
`Authorization: Bearer <playerToken>` header, so no body parser is installed. A malformed bearer
header is treated as no header. Responses are JSON with `Cache-Control: no-store`.

| Method and path | Success | Errors |
|---|---|---|
| `POST /games` | `201 SeatGrantResponse`, caller seated as X | 500 |
| `POST /games/:roomCode/join` | `200 SeatGrantResponse`, caller seated as O. **Idempotent**: a bearer token for a seat in this game returns that seat instead | 400 `VALIDATION_ERROR`, 404 `ROOM_NOT_FOUND`, 409 `ROOM_FULL`, 409 `GAME_ALREADY_FINISHED` |
| `GET /games/:roomCode` | `200 { game, presence, you }`; `you` is the caller's seat, or `null` without a valid token for this game | 400, 404 |
| `GET /health` | `200 { status: "ok" }` (database reachable) | `503 { status: "unavailable" }` |
| any other `/api` route | | 404 `NOT_FOUND` |

`:roomCode` is trimmed and upper-cased before validation, so `k7mp2q` works.

```jsonc
// POST /api/games → 201
{
  "roomCode": "K7MP2Q",
  "playerToken": "<43-character base64url token>",
  "you": { "symbol": "X" },
  "game": {
    "roomCode": "K7MP2Q",
    "status": "WAITING_FOR_PLAYER",
    "board": [[null, null, null], [null, null, null], [null, null, null]],
    "currentTurn": null,
    "winner": null,
    "winningLine": null,
    "moveCount": 0,
    "seats": { "X": { "taken": true }, "O": { "taken": false } },
    "version": 0,
    "updatedAt": "2026-12-13T10:00:00.000Z"
  }
}

// Every error, REST or socket, uses the same ApiError shape
{ "error": { "code": "ROOM_FULL", "message": "This game already has two players." } }
```

## 5. Socket.IO contract

**Handshake.** The client connects with `io({ auth: { roomCode, playerToken } })`. Middleware
validates the payload with `socketAuthSchema`, then `GameService.authenticate` resolves the token
hash to a seat and checks it belongs to that room. The seat is stored on `socket.data` for the life
of the connection. A refusal reaches the client as `connect_error` with
`err.data = { code, message }`, where `code` is `VALIDATION_ERROR`, `ROOM_NOT_FOUND`,
`UNAUTHORIZED` (unknown token) or `NOT_A_PLAYER` (token for another game).

**On connection** the server joins the socket to room `game:<ROOMCODE>`, counts it in presence
(broadcasting `game:presence` if the seat just came online), and pushes `game:state` and
`game:presence` to that socket. That push is the recovery mechanism.

| Event | Direction | Payload | Reply |
|---|---|---|---|
| `game:move` | client → server | `{ row: 0..2, col: 0..2, expectedVersion: int ≥ 0 }`, strict: any extra field such as `board` or `symbol` is rejected | Ack `{ ok: true, data: GameStateDto }` or `{ ok: false, error: ApiError }`; `error.game` holds the latest state on `STALE_STATE` |
| `game:sync` | client → server | none | Ack with `{ game, presence }`; used after an ack timeout |
| `game:state` | server → room | `GameStateDto` | Sent after every join and move, and to each socket on (re)connect |
| `game:presence` | server → room | `{ X: boolean, O: boolean }` | Sent when a seat goes online or offline; never changes `version` |

Messages over 8 KB close the connection (`maxHttpBufferSize`). A `game:move` without an ack callback
is ignored. The client allows 5 s for an ack, then calls `game:sync`.

## 6. Error codes

Clients branch on `code`, never on message text.

| Code | HTTP | Raised when |
|---|---|---|
| `VALIDATION_ERROR` | 400 | A payload or parameter fails its Zod schema; `details` lists each problem |
| `INVALID_POSITION` | 400 | Engine bounds check; unreachable once validation has passed (defence in depth) |
| `UNAUTHORIZED` | 401 | Socket handshake with an unknown token |
| `NOT_A_PLAYER` | 403 | Token is valid but for a different game |
| `ROOM_NOT_FOUND` | 404 | No game has this room code |
| `NOT_FOUND` | 404 | Unknown API route |
| `ROOM_FULL` | 409 | Join when both seats are taken, including losing a join race |
| `GAME_ALREADY_FINISHED` | 409 | Join or move after `X_WON`, `O_WON` or `DRAW` |
| `GAME_NOT_STARTED` | 409 | Move while waiting for the second player |
| `NOT_YOUR_TURN` | 409 | The seat's symbol is not `currentTurn` |
| `CELL_OCCUPIED` | 409 | The target cell already has a mark |
| `STALE_STATE` | 409 | `expectedVersion` is not the stored version, or a concurrent write won; the latest `game` is attached |
| `INTERNAL_ERROR` | 500 | Anything unexpected; logged in full on the server, generic message to the client |

`HTTP_STATUS_BY_CODE` is typed as a complete `Record<ErrorCode, number>`, so adding a code without
choosing its status fails to compile.

## 7. Validation layers

Each layer assumes the one before it might be bypassed:

1. **Schema.** Every REST parameter and socket payload is parsed with a shared Zod schema. The move
   schema is strict and carries no symbol or board.
2. **Authentication.** Token → SHA-256 → lookup through the unique index on `token_hash`.
3. **Authorisation.** The seat must belong to the game. Socket room membership is decided by the
   server from the authenticated seat; clients never name a room.
4. **Precondition.** `expectedVersion` must equal the stored `version`.
5. **Rules.** The engine checks status, bounds, turn and cell.
6. **Persistence.** The version-conditional `UPDATE`, unique constraints and CHECK constraints.

The client does not judge whether a move is legal. While it holds a seat, is connected, has no
move pending and the game is in progress, any click on the board is sent as an intent; an occupied
cell or an out-of-turn click comes back as `CELL_OCCUPIED` or `NOT_YOUR_TURN` and is shown as a
notice. The client only highlights the cells that would be legal (for usability), and holds back
clicks while a move is pending or the socket is down, so nothing is queued and replayed later.

## 8. Concurrency

Every state-changing write runs in a transaction and is conditional on the version that was read:

```sql
UPDATE games
SET board = $board, status = $status, current_turn = $turn, finished_at = $finishedAt,
    version = version + 1
WHERE id = $id AND version = $expectedVersion;   -- join also requires status = 'WAITING_FOR_PLAYER'
-- 1 row: insert the move (or the O seat) in the same transaction and commit
-- 0 rows: roll back and report a conflict
```

Under PostgreSQL's default READ COMMITTED isolation, a second transaction updating the same row
waits for the first to commit, then **re-evaluates its `WHERE` clause against the new row**. The
version has moved on, so it updates 0 rows. At most one write per version can succeed, across any
number of server instances, without explicit locks.

| Scenario | Outcome |
|---|---|
| X and O move at the same moment | O fails the engine's turn check: `NOT_YOUR_TURN`. X's move lands |
| One seat open in two tabs, two different cells at once | Both pass validation at version N; the row lock serialises them; one commits, the other updates 0 rows and gets `STALE_STATE` with the new state |
| Double click, or a retry after a lost ack | The repeat carries an old `expectedVersion`: `STALE_STATE` with the current state; one `moves` row exists. The client also blocks a second click while a move is pending |
| Two people join at once | The update also requires `WAITING_FOR_PLAYER`; the loser re-reads, and the engine reports `ROOM_FULL`. `UNIQUE (game_id, symbol)` is the backstop |
| Room-code collision on create | `UNIQUE (room_code)` raises P2002; the service retries with a new code (up to 5 times) |
| Any bug that slips past the checks above | A unique-constraint violation (P2002) rolls the transaction back and is reported as a conflict |

## 9. Seat tokens

- **Generation:** 32 bytes from the OS CSPRNG, unpadded base64url (43 characters).
- **Storage:** only the SHA-256 hex digest. A fast hash is appropriate because the input is
  256 bits of randomness, not a password, so it cannot be brute-forced. Lookup goes through a
  unique index, so there is no secret-dependent comparison in application code.
- **Client:** `sessionStorage`, key `ttt.seat.<ROOMCODE>`. It survives a refresh and is per tab, so
  two tabs of one browser can hold X and O. Closing the tab gives up the seat.
- **Transmission:** REST `Authorization: Bearer` header, or the socket handshake payload. Never in
  a URL, a cookie or a log line. Because there is no cookie, cross-site request forgery and
  cross-site WebSocket hijacking do not apply.
- The room code only locates a game; it is not a secret. Anyone with it can view the board, but
  only a seat token can act.

## 10. Client state and recovery

`useGameSession` drives one pure reducer (`session-reducer.ts`). Server snapshots replace the local
game wholesale; the reducer's only game-related logic is ordering: an incoming snapshot is ignored
if its `version` is lower than the one held.

| Phase | Meaning |
|---|---|
| `loading` | Fetching the snapshot |
| `not_found` | No such room |
| `join_prompt` | Waiting for a second player and this tab has no seat |
| `unavailable` | Full or finished, and this tab has no seat: read-only board |
| `playing` | This tab holds a seat; the socket is open or reconnecting |
| `failed` | The snapshot could not be loaded |

A click on the board is sent to the server (`canAttemptMove`) when the phase is `playing`, the
socket is connected, no move is pending and the game is `IN_PROGRESS`. Cells are highlighted as
playable (`canPlay`) only when, in addition, it is this seat's turn and the cell is empty; the
server decides whether the move is legal and its error is shown otherwise.

**Recovery paths:**

| Situation | What happens |
|---|---|
| Page refresh | Load the token from `sessionStorage`, `GET` the snapshot with it (`you` restores the seat), open the socket, receive the pushed state |
| Network drop | Status shows "reconnecting"; Socket.IO retries with backoff (max 5 s); the push on reconnect brings any missed moves |
| Server restart | Same as a network drop. Tokens and state are in PostgreSQL, so the handshake succeeds against the new process |
| No ack within 5 s | Show a network notice and request `game:sync`; the move may or may not have landed, and the server's answer settles it |
| Handshake refused with `UNAUTHORIZED`, `NOT_A_PLAYER` or `VALIDATION_ERROR` | Forget the stored seat and fall back to the join or read-only view |
| Stored token unknown on load (database was reset) | `you` is `null`: forget the seat and show the game as a visitor |

## 11. Operations

- **Configuration** is validated with Zod at startup (`DATABASE_URL`, `PORT`, `CLIENT_ORIGIN`,
  `LOG_LEVEL`, `NODE_ENV`); a bad value stops the process with a readable message.
- **Logging** is one JSON object per line: method, path, status and duration per request. Headers
  and query strings are never logged, because the Authorization header carries the seat token.
- **Shutdown:** on `SIGTERM` or `SIGINT` the server closes Socket.IO and the HTTP server, then the
  database pool, and exits; it forces an exit after 10 s.
- **Edge security** (nginx): a strict Content-Security-Policy (`default-src 'self'`, no inline
  scripts), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, and a
  Permissions-Policy. Hashed static assets are cached for a year; `index.html` is never cached.
