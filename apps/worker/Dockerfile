# Worker image.
#
# Why a Dockerfile instead of letting Railpack detect the project: the worker
# needs a pinned native binary (Stockfish) in the runtime image, and Railpack has
# no build step for that. `nixpacks.toml` used to provision it, but Railway
# replaced Nixpacks with Railpack (railwayapp/railpack README: "It is the
# successor to Nixpacks"), and a config file the builder never reads provisions
# nothing — the worker was deployed for weeks without the engine and the build
# stayed green.
#
# Base is Debian (glibc), NOT alpine: the pinned Stockfish build is dynamically
# linked against glibc (ELF interpreter /lib64/ld-linux-x86-64.so.2, symbols up
# to GLIBC_2.29). A musl image cannot execute it, and the failure would only show
# up when engine detection is switched on.
#
# Two stages: the build pulls the whole monorepo and runs turbo; the runtime
# carries only the worker's bundled output plus the verified engine.

FROM node:24-bookworm-slim AS build
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl tar \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app

# Copy the whole workspace before installing. The layered version (manifests
# first) is faster on rebuilds, but --frozen-lockfile compares the lockfile
# against every manifest the workspace declares, so a partial copy makes pnpm
# fail on the ones it cannot see. Correctness first.
COPY . .

RUN pnpm install --frozen-lockfile --ignore-scripts
# --ignore-scripts is deliberate: no postinstall runs arbitrary code at build time.
# Cost: ws falls back to its JS implementation instead of the optional bufferutil /
# utf-8-validate native addons. That is slower per frame but never incorrect, and
# it keeps the build free of node-gyp. If WS throughput ever needs the addons,
# install build-essential + python3 here and drop the flag.

# Builds @cryptoduels/shared first (turbo honours build.dependsOn ^build) and
# copies the Lua scripts next to the bundle, which the worker loads from disk.
RUN pnpm turbo build --filter worker

# Download, verify SHA-256 against the committed manifest, and install. Fails
# the build on any mismatch, so a tampered or moved release never reaches a
# runtime image and a silent "engine missing" cannot happen again.
RUN node scripts/verify-stockfish.mjs --install /app/bin/stockfish

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

# node_modules comes along as a whole: pnpm's layout is a tree of symlinks into
# .pnpm, so copying individual packages breaks every link. @cryptoduels/shared
# is bundled into dist by tsup (noExternal), so the workspace copy is not needed.
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/worker/node_modules ./apps/worker/node_modules
COPY --from=build --chown=node:node /app/apps/worker/dist ./apps/worker/dist
COPY --from=build --chown=node:node /app/apps/worker/package.json ./apps/worker/package.json
COPY --from=build --chown=node:node /app/bin ./bin

# Non-root: the worker reads its bundle and serves WebSocket; nothing in the
# runtime path writes to /app.
USER node

# STOCKFISH_PATH is a Railway service variable (it points at /app/bin/stockfish,
# the path this image provisions); the image does not duplicate it.
# `--import` is load-bearing, not decoration: telemetry installs its
# instrumentation hooks before any module graph is resolved, so the preload must
# run before `dist/index.js`. Without it the worker boots fine and silently ships
# no traces and no metrics — the exact failure mode this flag exists to prevent.
CMD ["node", "--import", "./apps/worker/dist/otel-bootstrap.js", "apps/worker/dist/index.js"]
