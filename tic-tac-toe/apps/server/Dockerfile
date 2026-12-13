# syntax=docker/dockerfile:1
# Build context: the tic-tac-toe/ workspace root (see docker-compose.yml).
#
# Targets:
#   runtime  the API server: bundle + runtime dependencies only (no Prisma CLI, no native binaries)
#   migrate  a one-off job that applies database migrations, then exits

ARG NODE_VERSION=24

# --- build base: Node plus OpenSSL, which Prisma's schema engine needs to detect its platform ---
FROM node:${NODE_VERSION}-bookworm-slim AS build-base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# What npm needs to resolve the workspace from the lockfile.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/
# The server's postinstall runs `prisma generate`, which needs the schema and config.
COPY apps/server/prisma apps/server/prisma
COPY apps/server/prisma.config.ts apps/server/

# --- build: every server dependency (install scripts fetch the Linux schema engine), then bundle ---
FROM build-base AS build
RUN npm ci --workspace @ttt/server
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN npm run build --workspace @ttt/server

# --- migrate: `prisma migrate deploy` with the full toolchain, run once before the server starts ---
FROM build AS migrate
WORKDIR /app/apps/server
USER node
CMD ["/app/node_modules/.bin/prisma", "migrate", "deploy"]

# --- prod-deps: runtime dependencies only ---
# npm cannot omit a workspace package's devDependencies (the root lockfile records them as
# production edges), so the manifests are stripped first; `npm install` against the unchanged
# lockfile then keeps every locked version and prunes the rest. --omit=peer also drops the Prisma
# CLI and TypeScript, which @prisma/client lists as optional peers. No install scripts: the
# generated client is already inside the bundle, and nothing at runtime needs a native binary.
FROM build-base AS prod-deps
COPY apps/server/scripts/prepare-runtime-manifests.mjs /tmp/
RUN node /tmp/prepare-runtime-manifests.mjs \
  && npm install --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund

# --- runtime ---
FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/apps/server/dist ./dist
# "type": "module" for the ESM bundle.
COPY apps/server/package.json ./

# Run as the unprivileged user that ships with the Node image.
USER node
EXPOSE 3000
# Exec form: Node is PID 1 and receives SIGTERM directly (the server shuts down gracefully).
CMD ["node", "--enable-source-maps", "dist/index.js"]
