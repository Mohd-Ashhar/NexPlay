# Tic Tac Toe: High-Level Design

Two players share a game from their own browsers. The **server is the single source of truth**:
clients send *intents* (create, join, "put my mark at row 1, column 2"), and the server validates
them, applies the rules, persists the result and pushes the new state to both players. The client
never computes a turn, a winner or a board.

Detailed contracts, schema and algorithms are in the [Low-Level Design](LLD.md).

## 1. Components

```mermaid
flowchart LR
  subgraph Browser["Browser tab (React SPA)"]
    UI["Pages and components"] --> Session["useGameSession"]
    Session --> Rest["REST client"]
    Session --> Ws["Socket.IO client"]
    Session --> Store[("sessionStorage: seat token")]
  end

  subgraph Edge["web container: nginx"]
    Static["Static SPA"]
    Proxy["Reverse proxy: /api, /socket.io"]
  end

  subgraph Server["server container: Node.js"]
    Router["Express routers"] --> Service["GameService"]
    Gateway["Socket.IO gateway"] --> Service
    Gateway --- Presence["PresenceTracker (memory)"]
    Service --> Engine["Rules engine (pure)"]
    Service --> Repo["GameRepository (Prisma)"]
    Service --> Publisher["GameEventPublisher port"]
    Publisher -. "implemented by" .-> Gateway
  end

  DB[("PostgreSQL")]

  Rest --> Proxy
  Ws <--> Proxy
  Proxy --> Router
  Proxy <--> Gateway
  Repo --> DB
```

| Component | Responsibility | Holds game rules? |
|---|---|---|
| React SPA | Renders server snapshots and sends intents; keeps its seat token per tab | No |
| nginx | Serves the SPA and proxies the API and WebSocket, so the browser sees **one origin** (no CORS); sets CSP and security headers | No |
| Express routers | Session setup: create, join, snapshot, health. Validate input, call the service, map errors to HTTP | No |
| Socket.IO gateway | Authenticates each connection to one seat, handles moves and sync requests, broadcasts state, tracks presence | No |
| `GameService` | The use cases. The only place that combines rules, persistence and fan-out; owns the version check | Orchestrates |
| Rules engine | Pure functions: start a game, validate and apply a move, detect win or draw | **Yes, only here** |
| `GameRepository` | Maps rows to domain objects; every write is conditional on the version the caller read | No |
| PostgreSQL | Durable state; unique and CHECK constraints make impossible states unrepresentable | Backstop |

The engine is server-only code. It is never bundled into the client, so a modified client cannot
change the rules; it can only send intents that the server rejects.

## 2. Transport choice: REST + Socket.IO (hybrid)

| Option | Verdict |
|---|---|
| REST + polling | Rejected. The opponent's move shows up only on the next poll: either laggy or wasteful, and every client polls even when nothing happens. |
| REST + Server-Sent Events | Viable, but one-way. Moves would be separate POSTs, so there are two channels anyway, and presence would have to be inferred from a stream that only the server writes to. |
| WebSocket only | Create and join would happen over a socket that has no identity yet, error semantics would be hand-rolled, and the setup steps would be harder to test and to call from tools like `curl`. |
| **REST for setup, Socket.IO for play** | **Chosen.** |

Why the hybrid:

1. **Setup is request/response.** Create and join happen *before* the player has a seat, and they
   return the seat token that authenticates the real-time connection. Plain HTTP gives clear
   status codes (404, 409), is trivially testable, and is the natural fit for loading a snapshot
   after a page refresh.
2. **Play needs push.** When X moves, O must see it immediately without asking. A persistent
   connection delivers it in one hop.
3. **Socket.IO over a raw WebSocket.** It provides what would otherwise be hand-built:
   reconnection with backoff, rooms for fan-out, **acknowledgements** (a move gets a definitive
   success or error answer, with a timeout), heartbeats, and an HTTP long-polling fallback for
   networks that block WebSockets.
4. **One rulebook.** Both transports call the same `GameService`, so the rules exist once.

Trade-off accepted: two channels to explain and operate, and Socket.IO is a protocol on top of
WebSocket, so a non-JavaScript client (for example a Unity client) would need a Socket.IO client
library. The contract itself (intents in, versioned snapshots out) is client-agnostic.

## 3. Key flows

### Create and join

```mermaid
sequenceDiagram
  participant X as Player X (tab A)
  participant S as Server
  participant DB as PostgreSQL
  participant O as Player O (tab B)

  X->>S: POST /api/games
  S->>DB: insert game (WAITING_FOR_PLAYER) + X seat (token hash)
  S-->>X: 201 {roomCode, playerToken, you: X, game}
  X->>S: connect socket (auth: roomCode + token)
  S-->>X: game:state, game:presence
  Note over X,O: X shares the link /game/ROOMCODE
  O->>S: POST /api/games/ROOMCODE/join
  S->>DB: conditional update to IN_PROGRESS + insert O seat
  S-->>O: 200 {playerToken, you: O, game}
  S-->>X: game:state (IN_PROGRESS, X to move)
  O->>S: connect socket
  S-->>O: game:state, game:presence
```

### A move

```mermaid
sequenceDiagram
  participant X as Player X
  participant S as Server
  participant DB as PostgreSQL
  participant O as Player O

  X->>S: game:move {row, col, expectedVersion}
  S->>S: validate payload, take the symbol from the authenticated seat
  S->>S: check expectedVersion == stored version, else STALE_STATE + latest state
  S->>S: engine.applyMove (status, bounds, turn, cell)
  S->>DB: one transaction: UPDATE games WHERE id AND version, then INSERT move
  S-->>X: ack {ok: true, data: new state}
  S-->>X: game:state (room broadcast)
  S-->>O: game:state (room broadcast)
```

The client does not draw the mark until the server accepts it (no optimistic UI). For a turn-based
game the round trip is imperceptible, and the client stays a pure renderer of server state.

### Refresh, dropped connection, server restart

All three are handled by the same mechanism:

1. The seat token is in `sessionStorage`, which survives a refresh.
2. On load the client calls `GET /api/games/:code` with the token as a Bearer credential; the
   response includes the board and which seat this tab holds.
3. On every (re)connect the server authenticates the token against PostgreSQL and **pushes the
   current state and presence**. Socket.IO reconnects automatically with backoff.

Because the authoritative state and the token hashes live in PostgreSQL, not in server memory, a
server restart loses nothing except presence, which rebuilds itself as sockets reconnect.

## 4. Consistency model

- **Full, versioned snapshots.** Every accepted change increments `version`, and every push carries
  the whole state (nine cells). A client keeps whichever snapshot has the highest version, so
  duplicated or out-of-order messages are harmless.
- **Optimistic concurrency.** A move carries the version the player saw. The write is
  `UPDATE ... WHERE id = ? AND version = ?`, so of two concurrent writes for the same version,
  exactly one succeeds; the other gets `STALE_STATE` with the latest state attached, which the
  client applies at once. This holds across any number of server instances, with no locks held.
- **Database backstop.** Unique constraints allow one X and one O per game, one move per turn
  number and one mark per cell; CHECK constraints reject malformed boards and inconsistent
  status/turn combinations even if application code were wrong.
- **Presence is separate.** Online/offline is ephemeral, in memory, and never bumps `version`.

## 5. Deployment

```mermaid
flowchart LR
  B["Browser"] -- "http://localhost:8080" --> W["web: nginx (port 8080)"]
  W -- "/api, /socket.io" --> S["server: Node.js (port 3000, internal)"]
  S --> P[("db: PostgreSQL 17 (volume pgdata)")]
  M["migrate: one-off job"] --> P
```

`docker compose up --build` starts the database, runs the `migrate` job (Prisma migrations), and
starts the server only if migrations succeeded; nginx starts once the server's health check
(`GET /api/health`, which also pings the database) passes. The server runs as a non-root user, shuts
down gracefully on `SIGTERM`, and is not published to the host: browsers reach it only through
nginx.

## 6. Scaling beyond one instance (not implemented)

Correctness already holds with several server instances: state is in PostgreSQL and writes are
version-guarded. Two things would need to change for real-time delivery and presence:

- **Cross-instance broadcasts.** Add the Socket.IO Redis (or PostgreSQL) adapter so a move handled
  on one instance reaches sockets connected to another.
- **Shared presence.** Move the per-seat socket counts to Redis with expiry.
- **Load balancing.** Sticky sessions are needed only while the long-polling fallback is enabled;
  forcing the WebSocket transport removes that requirement.

Other production steps: rate limiting on create/join, HTTPS at the edge, and a cleanup job for
finished or abandoned games.

## 7. Key decisions

| Decision | Why | Trade-off |
|---|---|---|
| Server-only pure rules engine | Rules testable in isolation (100% coverage); the client cannot decide outcomes | No client-side prediction, which a turn-based game does not need |
| Hybrid REST + Socket.IO | Setup needs HTTP semantics; play needs push and acks | Two channels |
| Full snapshots with a version | Idempotent and order-tolerant; nothing to replay | A few extra bytes per message |
| Optimistic concurrency + DB constraints | Safe across instances, no locks; one mechanism covers double clicks, stale tabs and races | The losing request gets `STALE_STATE` and resyncs |
| Anonymous seat tokens, hashed at rest, kept per tab | No accounts needed; a database leak cannot impersonate players; two tabs can hold X and O | Closing the tab gives up the seat |
| Socket bound to one seat at handshake | Authenticate once; the server, not the client, picks the room | One socket per game page |
| Explicit state push on every connect | Survives server restarts, which in-memory session recovery cannot | One small extra message per reconnect |
| No optimistic UI | The client only ever shows server-confirmed state | About one round trip before a mark appears |
