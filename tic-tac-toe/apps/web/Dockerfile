# syntax=docker/dockerfile:1
# Build context: the tic-tac-toe/ workspace root (see docker-compose.yml).

ARG NODE_VERSION=24

# --- build: static SPA assets ---
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/
# No install scripts are needed for the client (and the server's postinstall is not wanted here).
RUN npm ci --workspace @ttt/web --ignore-scripts
COPY packages/shared packages/shared
COPY apps/web apps/web
# Type checking runs in CI and locally; the image only needs the bundle.
RUN npm exec --workspace @ttt/web -- vite build

# --- runtime: nginx as a non-root user, serving the SPA and proxying the API and Socket.IO ---
FROM nginxinc/nginx-unprivileged:1.29-alpine AS runtime
COPY apps/web/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY apps/web/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY apps/web/nginx/proxy.conf /etc/nginx/snippets/proxy.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
