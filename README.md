# NexPlay: Technical Lead Assignment

[![CI](https://github.com/Mohd-Ashhar/NexPlay/actions/workflows/ci.yml/badge.svg)](https://github.com/Mohd-Ashhar/NexPlay/actions/workflows/ci.yml)

Solutions to both problem statements:

| Problem | Folder | What it is |
|---|---|---|
| 1. Multiplayer Tic Tac Toe | [`tic-tac-toe/`](tic-tac-toe/) | React web client, Node.js server (Express + Socket.IO) and PostgreSQL. The server is the single source of truth for game state. |
| 2. Shooter weapon system | [`weapon-system/`](weapon-system/) | Plain C# classes inside a Unity project (no scene or UI work), with NUnit tests that run in Unity or with the .NET SDK. |

Design documents:

- Tic Tac Toe: [High-Level Design](docs/tic-tac-toe/HLD.md) and [Low-Level Design](docs/tic-tac-toe/LLD.md)
- Weapon system: [Design](docs/weapon-system/DESIGN.md)

## Quick start

The only prerequisite is **Docker** with Compose v2 (for example Docker Desktop).

```bash
git clone https://github.com/Mohd-Ashhar/NexPlay.git
cd NexPlay

# Problem 1: build and start the database, server and web client
cd tic-tac-toe
docker compose up --build
# then open http://localhost:8080

# Problem 2: compile the weapon system and run its tests (from the repository root)
./weapon-system/run-tests.sh
```

The first build downloads base images and takes a few minutes. Stop the game with `Ctrl+C`, or
`docker compose down` (add `-v` to delete the database volume too).

---

## Problem 1: Multiplayer Tic Tac Toe

### How to play

1. Open http://localhost:8080 and click **Start a new game**. You are X and move first.
2. Click **Copy invite link** and open the link in a second tab, window or browser. That player is
   seated as O automatically. (Or type the 6-character room code under **Have a room code?** and
   click **Join game**.)
3. Take turns. Each screen shows whose turn it is, rejects invalid moves with a message, and shows
   the result: a win (with the winning line drawn) or a draw.

Each browser tab holds its own seat, so two tabs of one browser can play each other. Things worth
trying:

- Click a square when it is not your turn, or a square that is already taken: the server rejects
  the move and the page shows why ("It's not your turn." / "That cell is already taken.").
- Refresh either tab mid-game: the board and your seat come back.
- Open the invite link in a third tab: it shows the game is full, read-only.
- Navigate one player's tab to another site, then press Back: the opponent sees them go offline
  and come back.
- Run `docker compose restart server` mid-game: both tabs show "Reconnecting", then carry on with
  the same board.

### Requirements

| Requirement | Implementation |
|---|---|
| Backend is the single source of truth | Rules run only on the server (`apps/server/src/domain`); the client sends intents and renders server snapshots |
| Create a room | `POST /api/games`; the creator is seated as X |
| Join by room ID or link | `/game/<CODE>` links and the room-code form; `POST /api/games/<CODE>/join` seats O |
| X/O assignment, board, turns, whose turn | Server-computed `GameStateDto` pushed to both players in real time |
| Invalid-move errors | The server answers every move with success or a coded error (`NOT_YOUR_TURN`, `CELL_OCCUPIED`, ...) |
| X wins, O wins, Draw | Engine detects all 8 lines (win before draw); the result and winning line are shown to both players |
| Refresh recovery | Seat token in `sessionStorage`; snapshot reload plus a state push on every (re)connect |
| Also covered | Online/offline presence, automatic reconnection, recovery after a server restart, safe concurrent moves, Docker Compose, tests at every level |

### Transport choice

**REST for setting up a game, Socket.IO for playing it.**

- Creating and joining happen before the player has a seat, and they return the seat token that
  authenticates the real-time connection. Plain HTTP gives clear status codes (404 room not found,
  409 room full) and is simple to test. Loading the board after a refresh is also a plain `GET`.
- During play, the opponent's move must arrive without asking, so moves and updates use a
  persistent Socket.IO connection. Socket.IO adds what would otherwise be hand-built on a raw
  WebSocket: automatic reconnection, rooms for broadcasting, acknowledgements (every move gets a
  definitive answer), heartbeats, and a long-polling fallback.
- Both transports call the same service, so the rules exist in one place. Polling was rejected as
  laggy or wasteful; Server-Sent Events are one-way and would still need a second channel for moves.

Every update carries the **whole** state with a version number, so messages are idempotent and
order-tolerant, and every move carries the version the player saw, so concurrent or repeated moves
cannot both land. See [HLD section 2](docs/tic-tac-toe/HLD.md#2-transport-choice-rest--socketio-hybrid)
for the full comparison and [LLD section 8](docs/tic-tac-toe/LLD.md#8-concurrency) for the
concurrency model.

### Architecture

```
Browser (React SPA) ──► nginx :8080 ──► Node.js server :3000 ──► PostgreSQL
                         static files    Express (REST)
                         /api, /socket.io Socket.IO gateway
                                          GameService ─ rules engine (pure)
```

- **Shared contract** (`packages/shared`): types, Zod schemas, error codes and socket event maps,
  imported by both sides so they cannot drift.
- **Server** (`apps/server`): transport adapters → `GameService` → pure rules engine and a
  repository whose writes are conditional on the version read. PostgreSQL unique and CHECK
  constraints back up every rule.
- **Web** (`apps/web`): one reducer holds the server's state; the board is enabled only when it is
  your turn, you are connected and no move is pending. The server re-checks all of it.

### Local development

Requires **Node.js 22.22 or newer** (24 LTS recommended; see `tic-tac-toe/.nvmrc`) and Docker for
the database.

```bash
cd tic-tac-toe
npm ci                                   # installs all workspaces, generates the Prisma client
cp apps/server/.env.example apps/server/.env
npm run dev:db                           # PostgreSQL in Docker on port 5432
npm run db:deploy -w @ttt/server         # apply database migrations
npm run dev:server                       # API and Socket.IO on http://localhost:3000 (watch mode)
npm run dev:web                          # in a second terminal: http://localhost:5173
```

The Vite dev server proxies `/api` and `/socket.io` to the server, so development is same-origin
just like the Docker setup.

### Configuration

| Variable | Used by | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | server | (required) | PostgreSQL connection string |
| `PORT` | server | `3000` | Port for both REST and Socket.IO |
| `CLIENT_ORIGIN` | server | empty | Comma-separated origins allowed cross-origin; empty means same-origin only |
| `LOG_LEVEL` | server, Compose | `info` | `debug`, `info`, `warn`, `error` or `silent` |
| `NODE_ENV` | server | `development` | `development`, `test` or `production` |
| `WEB_PORT` | Compose | `8080` | Host port for the web app |
| `POSTGRES_PORT` | Compose | `5432` | Host port for PostgreSQL |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Compose | `ttt`, `ttt`, `tictactoe` | Database credentials (local use only) |
| `API_PROXY_TARGET` | Vite dev server | `http://localhost:3000` | Where the dev proxy sends API and socket traffic |
| `E2E_BASE_URL` | Playwright | `http://localhost:8080` | Which running app the end-to-end tests drive |

The server validates its configuration at startup and exits with a readable message if a value is
invalid. Compose variables can be set in the shell or in `tic-tac-toe/.env`, for example
`WEB_PORT=3080 docker compose up --build` if port 8080 is taken.

### Tests

```bash
cd tic-tac-toe
npm test              # unit and integration tests for every workspace (Docker must be running)
npm run lint
npm run typecheck
npm run format:check
```

| Suite | Tests | What it checks |
|---|---|---|
| `packages/shared` | 50 | Schemas, room-code and token formats, normalisation |
| `apps/server` | 240 | Rules engine (100% coverage enforced); repository against real PostgreSQL, including concurrent writes and constraint violations; REST API; Socket.IO with real clients (moves, races, presence, reconnection); a full server restart mid-game |
| `apps/web` | 81 | Session reducer, board and page behaviour against a fake socket, error messages, seat storage |
| `e2e` (Playwright) | 16 | 8 scenarios in desktop and mobile Chrome: a full game to a win, a draw, invalid-move errors, joining by link and by code, a full room, an unknown room, refresh recovery, presence |

Integration tests start a disposable PostgreSQL with Testcontainers and apply the real migrations,
so nothing is mocked. Set `DATABASE_URL_TEST` to use an existing database instead. For a coverage
report, run `npm run test:coverage -w @ttt/server`.

End-to-end tests drive real browsers against the running stack:

```bash
cd tic-tac-toe
docker compose up --build -d --wait
npx playwright install chromium          # first run only
npm run test:e2e
```

Every push and pull request runs all of the above in GitHub Actions
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): formatting, lint, type checks, unit and
integration tests, the end-to-end suite against a freshly built Compose stack, and the
weapon-system tests.

---

## Problem 2: Weapon system

### Run the tests (no Unity needed)

```bash
./weapon-system/run-tests.sh                        # all 73 tests
./weapon-system/run-tests.sh --filter WeaponTests   # extra arguments go to `dotnet test`
```

The script uses a local .NET SDK if one is installed, otherwise the official
`mcr.microsoft.com/dotnet/sdk:10.0` Docker image. It compiles the Unity project's own source files
under Unity's constraints (the `netstandard2.1` API surface, C# 9, warnings as errors), so code
that would not compile in Unity fails here too.

### Open in Unity

1. Install **Unity 6.3 LTS** (`6000.3.0f1`) through Unity Hub. A newer Unity 6 release also works;
   Unity Hub offers to upgrade the project.
2. In Unity Hub choose **Add > Add project from disk** and select `weapon-system/UnityProject`.
3. Open **Window > General > Test Runner**, select **EditMode**, and click **Run All**.

The project was written without the Unity Editor, so the repository holds only the source code,
assembly definitions, package manifest and editor version. On first open Unity generates the
`.meta` files and remaining project settings; nothing needs to be set up by hand. The only package
is the Unity Test Framework.

### Design in brief

- `WeaponConfig` is an immutable definition of a gun model (magazine, reserve, fire rate, reload
  time), shared by every copy. `Weapon` holds one gun's changing state and advances only through
  `Tick(deltaTime)`, so behaviour is deterministic and testable without Unity.
- `WeaponController` is the **only** way to change weapon state and the only source of events, so
  every change is announced and nothing outside can mutate a weapon.
- `WeaponHudPresenter` listens through the read-only `IWeaponEvents` interface and renders a view
  model (for example `"28 / 118"` current / total ammo for each slot) to an `IWeaponHudView`, which
  a Unity `MonoBehaviour` would implement.
- The runtime assembly sets `noEngineReferences`, so Unity's compiler guarantees it is plain C#.

Class diagram, state diagram, event order, rules and a Unity integration example are in the
[design document](docs/weapon-system/DESIGN.md).

---

## Assumptions

**Interpretation of the brief.** Problem 2 asks for C# classes "inside the same Unity project as
above", but Problem 1 never names Unity and requires that a player can "refresh the page" to recover
the game, which describes a browser. Problem 1 is therefore a web application and Problem 2 a
standalone Unity project. The game server's contract is client-agnostic, so a Unity client could
use the same API and events.

**Tic Tac Toe**

1. The player who creates the room is X and moves first; the player who joins is O.
2. There are no accounts. A seat is held by a random token stored per browser tab: it survives a
   refresh, and closing the tab gives the seat up.
3. A disconnected player does not forfeit. The game waits, and the opponent sees them as offline.
4. One game per room. No rematch (start a new game instead), chat, names, matchmaking or turn timer.
   Anyone with the room code can view the board; only the two seated players can act.

**Weapon system**

5. "Current ammo" is the rounds in the magazine; "total ammo" is magazine plus reserve. The reserve
   is exposed too.
6. Each weapon has its own reserve (no shared pool by calibre). Reloading keeps the rounds still in
   the magazine and fills it as far as the reserve allows.
7. Switching weapons is instant and cancels a reload in progress, with no ammunition moved.
8. Pulling the trigger on an empty magazine starts a reload automatically if there is reserve ammo.
9. At most one shot per `Tick`. Semi-automatic, burst and full-auto behaviour belong to the input
   layer.
10. The classes are used from one thread (Unity's main thread). Networking is not implemented, but
    the model is deterministic, so a server could run it as the authority.

## Known limitations

- **One server instance.** Correctness holds with several instances (state and version checks are
  in PostgreSQL), but presence is kept in memory and broadcasts do not cross instances. The
  [HLD](docs/tic-tac-toe/HLD.md#6-scaling-beyond-one-instance-not-implemented) describes the path:
  the Socket.IO Redis adapter and shared presence.
- **Identity is per tab.** No accounts; closing the tab loses the seat.
- **No rate limiting, and HTTP only.** The local stack has no TLS; production would terminate HTTPS
  at the edge and rate-limit room creation and joining.
- **No cleanup.** Finished and abandoned games stay in the database.
- **Weapon fire rate at low frame rates.** Leftover cooldown time is not carried into the next shot,
  so at very low frame rates the effective fire rate falls slightly below the configured value.
- **Not yet run inside the Unity Editor.** The weapon-system tests pass under the .NET harness, which
  enforces Unity's language version and API surface, but they have not been run in Unity's Test
  Runner because Unity was not installed for this submission.

## Repository layout

```
.
├── .github/workflows/ci.yml    CI: lint, type checks, all test suites
├── docs/
│   ├── tic-tac-toe/            HLD.md, LLD.md
│   └── weapon-system/          DESIGN.md
├── tic-tac-toe/                Problem 1: npm workspaces
│   ├── packages/shared/        client/server contract
│   ├── apps/server/            Express, Socket.IO, Prisma (schema and migrations)
│   ├── apps/web/               React, Vite, Tailwind; nginx config for Docker
│   ├── e2e/                    Playwright end-to-end tests
│   └── docker-compose.yml
└── weapon-system/              Problem 2
    ├── UnityProject/           open this folder in Unity Hub
    │   └── Assets/WeaponSystem/
    │       ├── Runtime/        the weapon system (plain C#)
    │       └── Tests/EditMode/ NUnit tests
    ├── DotNetHarness/          builds and tests the same files without Unity
    └── run-tests.sh
```
