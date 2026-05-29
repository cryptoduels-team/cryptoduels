---
name: turborepo-monorepo
description: >-
  Turborepo monorepo configuration for CryptoDuels. turbo.json pipeline
  setup, workspace dependencies (contracts, apps/web, apps/worker,
  packages/shared), task caching, --filter for selective builds,
  --env-mode=loose for Railway env vars, --affected for incremental CI,
  shared TypeScript types without barrel imports, and split deploy
  (Vercel for web, Railway for worker).
  Triggers on turbo.json, Turborepo, monorepo, workspace, --filter,
  --affected, pnpm workspace, shared types, packages/shared.
trigger: "cuando se configura el monorepo o se trabaja con workspaces"
scope: root
auto_invoke:
  - "Setting up or modifying turbo.json"
  - "Configuring workspace dependencies"
  - "Running selective builds with --filter"
  - "Setting up CI/CD for monorepo"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/turbo.json"
    - "**/pnpm-workspace.yaml"
    - "**/package.json"
  bashPattern:
    - "turbo"
    - "pnpm"
    - "npx turbo"
  priority: 80
---

## Critical Rules

- Turborepo `^2.9.14` minimum (`2.9.12` shipped 3 CVEs: VSCode ext command injection GHSA-5xc8-49mv-x4mm, login CSRF, Yarn Berry RCE). Latest stable: **2.9.15**. Upgrade path: `npx @turbo/codemod migrate`. pnpm `9.x` is the only supported package manager (`packageManager` field in root `package.json`) — NEVER `npm` or `yarn`.
- Workspace layout is screaming architecture by domain: `contracts/` (Hardhat), `apps/web/` (Next.js, Vercel deploy), `apps/worker/` (Node.js WS, Railway deploy), `packages/shared/` (types + constants + validation only). Each package has its own `name` field — Turbo uses it for `--filter` and dependency resolution.
- turbo.json microsyntax (stable in 2.9): use `$TURBO_ROOT$` in `inputs` for repo-root-relative paths (shared `tsconfig.json`, root configs), use `$TURBO_EXTENDS$` in package-level configs to inherit + append arrays instead of replacing. Add `description` to every task — improves onboarding and AI agent comprehension (relevant in vibe-coded project).
- Schema URL is `https://turbo.build/schema.json` — `.dev` and `.com` redirect but the canonical is `.build`. Always start `turbo.json` with `"$schema": "https://turbo.build/schema.json"`.
- Selective builds: `turbo run build --filter=worker` (single package), `turbo run test --filter="...[origin/main]"` (changed since main), `turbo run lint --affected` (incremental CI). `turbo prune web` (positional arg) — `--scope` is DEPRECATED.
- Environment variables: declare in `turbo.json` `env: ["VARNAME"]` and `globalEnv` for cross-task vars. Use `--env-mode=loose` for Railway (worker reads Railway-injected env at runtime). Strict mode breaks Vercel preview deployments — keep loose unless production has been verified.
- Graceful Shutdown (Turbo 2.9.7+) is critical for `apps/worker` on Railway: Turbo propagates SIGTERM to dev tasks, allowing the worker to drain WS connections before kill. Without it, `turbo dev` killing the worker mid-flight leaks sockets.
- **3.0 deprecations (in effect from 2.9, removed in 3.0)**: `--parallel` flag (use `persistent: true` + `concurrency`), `--daemon`/`--no-daemon`, `TURBO_REMOTE_ONLY`/`--remote-only` (use `--cache=remote:rw`), `turbo-ignore`, `--graph` with `.png/.pdf/.json`, `globalDependencies`/`globalEnv` at root level (use `globalConfiguration` future flag → `global.inputs`/`global.env`). CryptoDuels' real `turbo.json` uses none of the deprecated paths. See `references/turbo-3-0-migration.md`.
- Shared types: import from explicit file paths in `@cryptoduels/shared` — NEVER barrel `index.ts` re-exports (causes bundle bloat in `apps/web`, breaks tree-shaking). Example: `import { Envelope } from '@cryptoduels/shared/src/protocol/envelope'`.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/turbo-config-examples.md` — load only when writing or debugging `turbo.json` pipeline configuration
> - `references/turbo-2-9-features.md` — load solo cuando aplicas microsyntax (`$TURBO_ROOT$`, `$TURBO_EXTENDS$`), `description` field, `turbo query`, Graceful Shutdown, `turbo watch`/`interruptible`, o future flags
> - `references/turbo-boundaries.md` — load cuando configures `turbo boundaries` o apliques reglas de tags entre paquetes
> - `references/pnpm-catalogs.md` — load cuando centralices versiones compartidas con el protocolo `catalog:`
> - `references/turbo-3-0-migration.md` — load cuando prepares migración a 3.0 o necesites la tabla completa de deprecaciones y future flags
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. Proyecto en **Turborepo `^2.9.14`** (root `package.json`). Latest stable: **2.9.15**. Turborepo **2.9** (Mar 2026): hasta **96% mejora en time-to-first-task**, `turbo query` estable, OpenTelemetry experimental, structured logging JSON, future flags para preparar 3.0, Graceful Shutdown (2.9.7+). **2.9.12** trajo 3 CVEs — actualizar a `^2.9.14` asap. **3.0 en canary** (May 2026): `turbo docs`, Bun workspaces nativo, todos los deprecated de 2.9 eliminados. Ver 12.13 + `references/turbo-3-0-migration.md`. **Microsyntax estable**: `$TURBO_ROOT$`, `$TURBO_EXTENDS$`, `description` en tasks. `turbo prune` usa posicional (no `--scope`). Schema: `turbo.build/schema.json`. Upgrade: `npx @turbo/codemod migrate`.

# Turborepo Monorepo — CryptoDuels

## 1. CryptoDuels Monorepo Structure

```
cryptoduels/                  # root workspace
├── turbo.json                # task pipeline
├── pnpm-workspace.yaml       # workspace package globs
├── package.json              # root scripts + devDependencies
├── contracts/                # Hardhat/Solidity — compile, test, deploy
│   ├── hardhat.config.ts
│   ├── contracts/            # .sol files
│   ├── deploy/               # hardhat-deploy scripts
│   └── package.json          # name: "@cryptoduels/contracts"
├── apps/
│   ├── web/                  # Next.js 16.2 App Router — Vercel deploy
│   │   └── package.json      # name: "web"
│   └── worker/               # Node.js WS server — Railway deploy
│       ├── railway.toml
│       └── package.json      # name: "worker"
└── packages/
    └── shared/               # Types, constants, validation only
        ├── src/
        └── package.json      # name: "@cryptoduels/shared"
```

Each package has its own `package.json` with a `name` field — Turborepo uses these names for `--filter` and dependency resolution.

## 2. pnpm Workspace Setup

**`pnpm-workspace.yaml`** (root):
```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "contracts"
```

**Root `package.json`** key fields:
```json
{
  "name": "cryptoduels",
  "private": true,
  "packageManager": "pnpm@9.x",
  "scripts": {
    "build": "turbo run build",
    "test": "turbo run test",
    "dev": "turbo run dev --parallel",
    "lint": "turbo run lint",
    "compile": "turbo run compile"
  },
  "devDependencies": {
    "turbo": "^2.x"
  }
}
```

**CRITICAL**: Always commit `pnpm-lock.yaml`. Turborepo uses the lockfile to compute dependency hashes. Missing lockfile = unpredictable cache behavior.

## 3. turbo.json Configuration

Full CryptoDuels `turbo.json`:

```json
{
  "$schema": "https://turbo.build/schema.json",
  "globalEnv": ["NODE_ENV", "CI"],
  "tasks": {
    "compile": {
      "dependsOn": ["^compile"],
      "outputs": [
        "artifacts/**",
        "typechain-types/**",
        "generated/abis/**",
        "generated/artifacts/**"
      ]
    },
    "build": {
      "dependsOn": ["^build"],
      "outputs": [
        ".next/**",
        "!.next/cache/**",
        "dist/**"
      ],
      "env": [
        "NEXT_PUBLIC_WS_URL",
        "NEXT_PUBLIC_CHAIN_ID",
        "NEXT_PUBLIC_USDC_ADDRESS",
        "NEXT_PUBLIC_VAULT_ADDRESS",
        "SENTRY_DSN",
        "RONIN_RPC_URL",
        "VAULT_ADDRESS"
      ]
    },
    "test": {
      "dependsOn": ["^build"],
      "outputs": []
    },
    "test:coverage": {
      "dependsOn": ["^build"],
      "outputs": ["coverage/**"]
    },
    "lint": {},
    "dev": {
      "cache": false,
      "persistent": true
    },
    "type-check": {
      "dependsOn": ["^build"],
      "outputs": []
    }
  }
}
```

> **Nota sobre el turbo.json real del repo**: El `turbo.json` en produccion no usa `globalDependencies` (lo gestiona por `inputs` en tasks concretas via `$TURBO_ROOT$`). El schema real es `turbo.build/schema.json`. El `compile` usa `"dependsOn": ["^compile"]` en lugar de `[]` para respetar el orden topologico en los workspaces de contratos.

## 4. Task Dependencies

The `^` prefix means "run this task in all dependencies first" (topological). Without `^`, it means "run within this same package."

| Task | `dependsOn` | Meaning |
|------|-------------|---------|
| `compile` | `[]` | No deps — always first |
| `build` | `["^build"]` | Build shared/contracts before apps |
| `test` (contracts) | `["compile"]` | Compile Solidity before testing |
| `test` (web/worker) | `["^build"]` | shared must be built first |
| `lint` | `[]` | Independent, runs in parallel |
| `dev` | `[]` | No dependencies, persistent |
| `type-check` | `["^build"]` | All deps built before checking types |

**CryptoDuels task graph (build order):**
```
packages/shared:build
       ↓
contracts:compile ──→ contracts:test
       ↓
apps/web:build  apps/worker:build
```

## 5. Caching

**What gets cached**: task outputs (`.next/**`, `dist/**`, `artifacts/**`) + stdout logs. Keyed by: source files hash + env vars + `dependsOn` task hashes.

**`outputs` config rules**:
- Must list all files the task produces
- Use `!` to exclude (e.g., `!.next/cache/**` — Next.js cache is large, skip it)
- Empty `"outputs": []` = cache logs only (lint, type-check)

**`.turbo/` directory**: local cache store. Add to `.gitignore`. Never commit.

**Remote caching** — dos opciones:

| Opción | Costo | Setup |
|--------|-------|-------|
| Vercel Remote Cache | **Gratis** para cualquier cuenta Vercel (sin plan de pago requerido) | `turbo login && turbo link` — zero config en Vercel builds |
| Self-hosted ([ducktors/turborepo-remote-cache](https://github.com/ducktors/turborepo-remote-cache)) | Open source | Requiere infra propia; soporta S3, R2, GCS |

En Vercel builds, Remote Cache se activa automáticamente — no hace falta `TURBO_TOKEN` ni config extra. Para CI externo (Railway build sidecar, GitHub Actions con Vercel Remote):
```bash
# Variables de entorno necesarias para CI con Vercel Remote Cache
TURBO_TOKEN=<token from vercel>
TURBO_TEAM=<team slug>
```

**Disable cache for dev tasks**:
```json
"dev": { "cache": false, "persistent": true }
```

**When caching helps**: build, test, type-check, lint.
**When to disable**: dev servers, watch modes, anything with side effects.

## 6. --filter: Selective Execution

Run tasks only for specific packages:

```bash
# Single package
turbo run build --filter=web
turbo run build --filter=worker
turbo run build --filter=@cryptoduels/shared

# Package + its dependencies
turbo run build --filter=web...

# Package + all its dependents
turbo run build --filter=...@cryptoduels/shared

# All except one
turbo run build --filter=!contracts

# Changed since branch (git-based)
turbo run build --filter=[origin/main]
```

**Filter syntax table**:

| Syntax | Scope |
|--------|-------|
| `--filter=web` | Only `web` |
| `--filter=web...` | `web` + deps of `web` |
| `--filter=...web` | `web` + dependents of `web` |
| `--filter=[main]` | Changed vs `main` |
| `--filter=!docs` | Everything except `docs` |

**Vercel deploy**: uses `--filter=web` automatically when root directory is `apps/web`.
**Railway deploy**: use `turbo run build --filter=worker --env-mode=loose`.

## 7. --affected: Incremental CI

`--affected` auto-detects changed packages vs the base branch using git. Turborepo reads `GITHUB_BASE_REF` (PR context) or `GITHUB_EVENT_PATH` (push context).

```bash
# Run only tasks in packages changed since main
turbo run build test lint --affected

# Override comparison base
TURBO_SCM_BASE=main turbo run build --affected
```

**Requirements**:
- `fetch-depth: 0` in GitHub Actions checkout (full history)
- No shallow clones — change detection needs git history

**`--affected` vs `--filter=[origin/main]`**:

| Flag | Behavior |
|------|----------|
| `--affected` | Auto-detects base via CI env vars |
| `--filter=[origin/main]` | Explicit git comparison, more control |

For PRs, `--affected` is simpler. For push to main, use `--filter=[origin/main~1]`.

## 8. Environment Variables

**How Turborepo handles env vars**:
- `globalEnv`: affect cache of ALL tasks (e.g., `NODE_ENV`, `CI`)
- `tasks[].env`: affect cache of specific task only
- `--env-mode=loose`: all env vars pass through (Railway workaround)
- `--env-mode=strict` (default): only declared vars are available

**Railway problem**: Railway injects many env vars at build time that aren't declared in `turbo.json`. Solution: add `--env-mode=loose` to the Railway build command.

**Env var placement table**:

| Variable | Where declared | Why |
|----------|----------------|-----|
| `NODE_ENV`, `CI` | `globalEnv` | Affect all tasks |
| `NEXT_PUBLIC_*` | `tasks.build.env` | Only web build |
| `SENTRY_DSN` | `tasks.build.env` | Only web build |
| `OPERATOR_PRIVATE_KEY` | NOT in turbo.json | Runtime only, never in build cache |
| `RONIN_RPC_URL` | `tasks.build.env` for worker | Worker build |
| `VAULT_ADDRESS` | `tasks.build.env` for worker | Worker build |

**NEVER put secrets in `globalEnv` or `inputs`** — that bakes them into the cache key hash and can leak via cache artifacts.

## 9. Shared Types (packages/shared)

`packages/shared` contains ONLY: TypeScript types, constants, validation schemas. No business logic, no runtime dependencies.

**`packages/shared/package.json`**:
```json
{
  "name": "@cryptoduels/shared",
  "version": "0.0.0",
  "private": true,
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  }
}
```

Exporting raw `.ts` (not compiled `dist/`) keeps things simple for a private monorepo. Next.js uses `transpilePackages`, worker uses `ts-node` or builds via Turborepo.

**NO barrel imports** — import from source file directly. Ver también regla en `clean-architecture` (Q2 2026) y CLAUDE.md §convenciones:
```typescript
// WRONG — barrel import (fuerza carga de todo el paquete)
import { DuelStatus } from "@cryptoduels/shared"

// CORRECT — explicit source import
import type { DuelStatus } from "@cryptoduels/shared/src/types/duel"
```

**Export types with `type` keyword**:
```typescript
// packages/shared/src/types/duel.ts
export type DuelStatus = "PENDING" | "ACTIVE" | "RESOLVED" | "CANCELLED"
export type { GameType } from "./game"
```

**Consuming workspace** (`apps/web/package.json`):
```json
{
  "dependencies": {
    "@cryptoduels/shared": "workspace:*"
  }
}
```

**`apps/web/next.config.ts`** — transpile shared package:
```typescript
const nextConfig = {
  transpilePackages: ["@cryptoduels/shared"],
}
```

## 10. Split Deploy

### Vercel (apps/web)

In Vercel project settings:
- **Root Directory**: `apps/web`
- **Build Command**: `cd ../.. && turbo run build --filter=web`
- **Install Command**: `pnpm install --frozen-lockfile`

Vercel auto-detects Next.js when root directory is `apps/web`. The `--filter=web` ensures only web and its deps are built. No `--env-mode` needed — Vercel manages env vars natively.

### Railway (apps/worker)

`apps/worker/railway.toml`:
```toml
[build]
builder = "nixpacks"
buildCommand = "cd ../.. && npx turbo run build --filter=worker --env-mode=loose"

[deploy]
startCommand = "node dist/index.js"
healthcheckPath = "/health"
healthcheckTimeout = 30
restartPolicyType = "on_failure"
```

`--env-mode=loose` is **required** on Railway — Railway injects env vars at build time that aren't in `turbo.json`, and strict mode would fail.

## 11. CI Pipeline

> **CI POSTPONED** — GitHub Actions CI está desactivado indefinidamente en CryptoDuels (free tier limitado, pre-revenue). El workflow `.github/workflows/type-check.yml` está renombrado a `.disabled`. Ver Engram `#792` para contexto completo. Este bloque es **referencia para cuando se active**, no configuracion activa.

```yaml
# .github/workflows/ci.yml (REFERENCIA — actualmente desactivado)
name: CI
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0  # Required for --affected

      - uses: pnpm/action-setup@v4
        with:
          version: 9.15.0

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: "pnpm"

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Build (affected only)
        run: pnpm turbo run build --affected

      - name: Test (affected only)
        run: pnpm turbo run test --affected

      - name: Lint (affected only)
        run: pnpm turbo run lint --affected
```

**Why `fetch-depth: 0`**: `--affected` needs full git history to compare branches. Shallow clones break change detection.

**Cuando se reactive CI**: verificar primero que `.github/workflows/type-check.yml.disabled` existe y renombrarlo, o crear nuevo workflow desde este template.

## 12. Novedades 2.9 aplicables a CryptoDuels

> **Lazy-load**: para ejemplos completos lee `references/turbo-2-9-features.md`. Aqui solo enumeracion para decidir cuando es relevante.

| # | Feature | Cuando aplicarlo en CryptoDuels |
|---|---------|--------------------------------|
| 12.1 | `description` en tasks | Recomendado SIEMPRE — proyecto vibe-coded, ayuda a la AI a elegir tasks correctas |
| 12.2 | `$TURBO_ROOT$` en `inputs` | Cuando una task especifica depende de archivos root (ej. `tsconfig.json`). Mas preciso que `globalDependencies` |
| 12.3 | `$TURBO_EXTENDS$` en package configs | Cuando `apps/web/turbo.json` necesita appendear a arrays root (ej. outputs PWA Serwist) |
| 12.4 | `turbo query affected` (estable) | Debugging cuando `--affected` no detecta los paquetes esperados en CI |
| 12.5 | Graceful Shutdown (2.9.7) | Confirma que `apps/worker` en Railway recibe SIGTERM y ejecuta `drainingSeconds=30` |
| 12.6 | TypeScript Project References | **NO usar** — Turborepo lo desaconseja oficialmente. CryptoDuels ya esta alineado con `transpilePackages` |
| 12.7 | `futureFlags` (prep 3.0) | Ignorar por ahora; revisar antes del 3.0 release. Flag nuevo: `--filter` task-level resolution (git-range contra `inputs` por task, no por paquete) |
| 12.8 | Schema URL real | `turbo.build/schema.json` — el repo ya usa esta URL. `.dev` y `.com` redirigen pero no son canónicas |
| 12.9 | `turbo prune` para Docker | Crea sub-monorepo con lockfile filtrado. `--scope` deprecado → usar posicional `turbo prune worker`. Nuevo: `pruneIncludesGlobalFiles` future flag. Ver `references/turbo-prune-deployment.md` |
| 12.10 | `turbo boundaries` (experimental) | Enforza separación entre packages: detecta imports no declarados y aplica reglas por tags. Alineado con screaming architecture de CryptoDuels. Ver `references/turbo-boundaries.md` |
| 12.11 | `turbo watch` + `interruptible` | Alternativa a `dev --parallel` cuando las herramientas no detectan cambios en dependencias del workspace. `interruptible: true` reinicia el worker al cambiar `packages/shared`. Ver `references/turbo-2-9-features.md §9` |
| 12.12 | pnpm `catalog:` protocol | Centraliza versiones compartidas (typescript, viem, vitest) en `pnpm-workspace.yaml`. CryptoDuels no lo usa todavía — recomendado al siguiente bump de deps compartidas. Ver `references/pnpm-catalogs.md` |
| 12.13 | Deprecaciones 3.0 + `globalConfiguration` future flag | 7 deprecaciones en 2.9 (removidas en 3.0): `--parallel`, `--daemon`, `TURBO_REMOTE_ONLY`, `turbo-ignore`, `--graph png/pdf/json`, `--scope` (prune), `globalDependencies`/`globalEnv` root. CryptoDuels ya está limpio de todas ellas. Ver `references/turbo-3-0-migration.md` |

**Highlight Batch 2026**: Turbo 2.0+ ya incluye TS flags en el cache key (68-74% reduccion en builds incrementales) — esto NO requiere config nueva, viene activo por defecto.

## 13. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|-------------|---------|-----|
| Barrel imports from `packages/shared` | Loads entire package, breaks tree-shaking | Import from specific source file |
| Missing `dependsOn: ["^build"]` in app tasks | Shared package not built before app | Always declare upstream deps |
| `"cache": true` on `dev` tasks | Dev server cached, never re-runs | `"cache": false, "persistent": true` |
| No `--filter` in Railway build | Builds all packages including contracts | `--filter=worker` |
| Missing `--env-mode=loose` on Railway | Build fails — undeclared env vars | Add to Railway build command |
| `fetch-depth: 1` in CI + `--affected` | Change detection broken, all packages run | `fetch-depth: 0` |
| Barrel `index.ts` re-exporting everything | Forces full rebuild on any change | Direct file imports only |
| `outputs` missing `.next/**` | Next.js build not cached | Always include build output dirs |
| Including `.next/cache/**` in outputs | Cache artifact is huge | Exclude with `!.next/cache/**` |
| Committing `.turbo/` directory | Local cache in git history | Add to `.gitignore` |
| Hardcoding `"pipeline"` key (v1 API) | Deprecated in Turborepo v2 | Use `"tasks"` key |
| `globalDependencies: ["tsconfig.json"]` | Deprecated in 2.9 (removed in 3.0) | Use `$TURBO_ROOT$` in task `inputs` or enable `globalConfiguration` future flag |
| `--parallel` flag in scripts | Deprecated — discards task graph and caching | Use `persistent: true` + `concurrency` setting instead |
| `--daemon` / `TURBO_REMOTE_ONLY` | Deprecated flags (removed in 3.0) | Use `--cache=remote:rw` for remote-only; daemon auto-managed |

## 14. Reference Map

| Topic | Skill / Doc |
|-------|-------------|
| Railway deploy setup | `.claude/skills/railway-general-knowledge` |
| GitHub Actions CI patterns | `.claude/skills/github-actions-templates` |
| Deploy strategies (Vercel/Railway split) | `.claude/skills/deployment-strategies` |
| Full config examples | `references/turbo-config-examples.md` |
| Novedades 2.9 (microsyntax, query, watch, etc.) | `references/turbo-2-9-features.md` |
| `turbo prune` + Docker deploy | `references/turbo-prune-deployment.md` |
| `turbo boundaries` — lint de dependencias | `references/turbo-boundaries.md` |
| pnpm `catalog:` — versiones centralizadas | `references/pnpm-catalogs.md` |
| Deprecaciones 3.0 + future flags | `references/turbo-3-0-migration.md` |
| Turborepo official docs | https://turbo.build/repo/docs |
