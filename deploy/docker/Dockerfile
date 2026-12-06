# syntax=docker/dockerfile:1
# Node + Litestream image. Docs: docs/08-isletme/01-self-host.md
FROM node:22-slim AS build
# Build tools for the better-sqlite3 install step; the runtime image does not need them.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @openmers/api-app --filter @openmers/storefront-app --filter @openmers/admin-app build

# The API bundle keeps better-sqlite3 (native), undici (CommonJS, pinned webhook fetch) and @hono/node-server external; the
# storefront server bundle keeps @orpc/client and zod external. The runtime image installs those packages. better-sqlite3
# ships prebuilt binaries for linux; no compiler needed.
FROM node:22-slim AS deps
WORKDIR /deps
RUN npm init -y >/dev/null \
 && npm install --omit=dev --ignore-scripts --no-audit --no-fund \
      better-sqlite3@13.1.1 @hono/node-server@2.1.8 hono@4.13.18 undici@8.12.4 \
      @orpc/client@2.0.0-beta.50 zod@4.6.7

FROM node:22-slim
COPY --from=litestream/litestream:0.3 /usr/local/bin/litestream /usr/local/bin/litestream
WORKDIR /app
# The ESM bundle needs `"type": "module"`; nothing else is required at runtime.
RUN printf '{"type":"module","private":true}\n' > /app/package.json
COPY --from=deps /deps/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/storefront/dist ./storefront
COPY --from=build /repo/apps/admin/dist ./admin
COPY --from=build /repo/packages/db/migrations ./migrations
COPY deploy/docker/litestream.yml /etc/litestream.yml
COPY deploy/docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && mkdir -p /data /data/uploads
ENV NODE_ENV=production \
    OPENMERS_DB=/data/openmers.sqlite \
    OPENMERS_MIGRATIONS_DIR=/app/migrations \
    OPENMERS_STORAGE_DIR=/data/uploads \
    OPENMERS_ADMIN_DIR=/app/admin \
    OPENMERS_STOREFRONT_DIR=/app/storefront \
    OPENMERS_API_ORIGIN=http://127.0.0.1:3000 \
    PORT=3000
VOLUME /data
EXPOSE 3000
ENTRYPOINT ["/entrypoint.sh"]
