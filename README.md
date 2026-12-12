# NexPlay — Technical Lead Assignment

This repository contains solutions to both problem statements:

| Problem | Folder | What it is |
|---|---|---|
| 1. Multiplayer Tic Tac Toe | [`tic-tac-toe/`](tic-tac-toe/) | React web client + Node.js (Express, Socket.IO) server + PostgreSQL. The server is the single source of truth for game state. |
| 2. Shooter weapon system | [`weapon-system/`](weapon-system/) | Plain C# classes inside a Unity project (no scene/UI work), with NUnit tests runnable in Unity or via the .NET SDK. |

Design documents live in [`docs/`](docs/):

- Tic Tac Toe — [HLD](docs/tic-tac-toe/HLD.md) · [LLD](docs/tic-tac-toe/LLD.md)
- Weapon system — [Design](docs/weapon-system/DESIGN.md)

> **Status:** work in progress. Setup, run and test instructions are completed as each part lands.

## Interpretation of the brief

Problem 2 asks for C# classes "inside the same Unity project as above". Problem 1 never names Unity and
explicitly requires that a player can *"refresh the page and recover the current game state"* — a browser
concept. Problem 1 is therefore delivered as a web application, and Problem 2 as a standalone Unity project.
The backend contract is client-agnostic, so a Unity client could use the same API and events.

## Repository layout

```
.
├── docs/                 HLD / LLD / weapon-system design
├── tic-tac-toe/          Problem 1 — npm workspaces monorepo
│   ├── packages/shared/  client/server contracts (types, Zod schemas, error codes, socket events)
│   ├── apps/server/      Express + Socket.IO + Prisma
│   └── apps/web/         React + Vite + Tailwind
└── weapon-system/        Problem 2 — Unity project + .NET test harness
```

## Quick start

_To be completed._

## Assumptions

_To be completed._

## Known limitations

_To be completed._
