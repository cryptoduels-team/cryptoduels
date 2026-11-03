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

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/turbo-config-examples.md` — load only when writing or debugging `turbo.json` pipeline configuration
> - `references/turbo-2-9-features.md` — load solo cuando aplicas microsyntax (`$TURBO_ROOT$`, `$TURBO_EXTENDS$`), `description` field, `turbo query`, o evaluas Graceful Shutdown / future flags
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-10-06. Proyecto en **Turborepo `^2.10.13`** (root `package.json`). Latest stable: **2.11.7** (Oct 2026, via 2.11.x patch series). Turborepo **2.9** (Mar 2026): hasta **96% mejora en time-to-first-task**, `turbo query` estable (GraphQL + `turbo query affected`), repos con dependencias circulares ya no bloquean adopcion, OpenTelemetry experimental (`futureFlags.experimentalObservability`), structured logging JSON (`--json`, `--log-file`), future flags para preparar 3.0, **Graceful Shutdown** (2.9.7+ — relevante para `apps/worker` en Railway). **2.9.12** trajo tres CVEs (VSCode ext command injection GHSA-5xc8-49mv-x4mm, login CSRF, Yarn Berry RCE) — ya protegido en `^2.10.6`.
>
> **Microsyntax** ya disponible (estables): `$TURBO_ROOT$` en `inputs` (rutas relativas al repo root, ideal para `tsconfig.json` compartido) y `$TURBO_EXTENDS$` en package configs para heredar+append en lugar de reemplazar arrays. **`description` field** en tasks: util para onboarding y AI agents (relevante en proyecto vibe-coded). **`turbo prune` deprecó `--scope`** → usar argumento posicional. **Command Overrides** (2.10.x): nuevo campo `command` en tasks permite override por workspace sin duplicar `dependsOn`. Nueva `pruneIncludesGlobalFiles` future flag copia `globalDependencies` al output pruned.
>
> **Schema URL real del repo**: `https://turbo.build/schema.json` (la `.dev` y `.com` redirigen, pero el turbo.json actual usa `.build`).
>
> Upgrade: `npx @turbo/codemod migrate`.

# Turborepo Monorepo — CryptoDuels

## 1. CryptoDuels Monorepo Structure

```
cryptoduels/                  # root workspace
├── turbo.json                # task pipeline
├── pnpm-workspace.yaml       # workspace package globs
├── package.json              # root scripts + devDependencies
├── railway.json              # Railway service config (RAILPACK builder) — repo root
├── contracts/                # Hardhat/Solidity — compile, test, deploy
│   ├── hardhat.config.ts
│   ├── contracts/            # .sol files
│   ├── deploy/               # hardhat-deploy scripts
│   └── package.json          # name: "@cryptoduels/contracts"
├── apps/
│   ├── web/                  # Next.js 16.2 App Router — Vercel deploy
│   │   └── package.json      # name: "web"
│   └── worker/               # Node.js WS server — Railway deploy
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
  "packageManager": "pnpm@12.5.1",
  "scripts": {
    "build": "turbo run build",
    "test": "turbo run test",
    "dev": "turbo run dev --persistent",
    "lint": "turbo run lint",
    "compile": "turbo run compile"
  },
  "devDependencies": {
    "turbo": "^2.10.13"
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
>
> **Command Overrides** (2.10.x): cada workspace puede tener su propio `turbo.json` con un campo `command` que override el command del root pipeline sin duplicar `dependsOn` ni `outputs`. Ejemplo: `apps/web/turbo.json` puede definir solo `"build": { "command": "next build" }` y heredar el resto del root. Ver §13.3 para detalles completos.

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

**Cache auto-eviction** (2.10.x): `cacheMaxAge` (days, default 30) y `cacheMaxSize` (MB, default 5000 = 5GB) en `turbo.json` root config gestionan auto-eviccion del cache local/remote. CryptoDuels no necesita config default — los valores por defecto son apropiados. Ver [Turborepo docs: Cache management](https://turbo.build/repo/docs/reference/command-line-reference#--cache-max-age) y [turbo.json config schema](https://turbo.build/docs/reference/turbojson).

**Deferred input hashing** (2.10+, `mode: "jit"`): Turborepo ahora evalua `inputs` con lazy resolution (jit) y `dependencyOutputs`, reduciendo hash churn cuando outputs de tareas cambian frecuentemente (ej. `artifacts/**` en contratos). Configuracion:
```json
{
  "globalInputs": ["environmentVariables"],
  "experimentalDeferredTaskInputs": { "mode": "jit", "dependencyOutputs": true }
}
```
CryptoDuels se beneficia automaticamente — no requiere config explicita, pero el patron `inputs` de contratos (`.next/**`, `artifacts/**`) se evalua de forma deferred. Ver [PR #13835](https://github.com/vercel/turborepo/pull/13835).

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

**--affected + --filter combinables** (2.10.x): `--affected` y `--filter` se pueden combinar en un solo command — el resultado es la **interseccion** de paquetes que cumplen AMBos criterios (cambiados EN git Y coincidentes con el filter). Ej:
```bash
# Solo builds de packages que cambiaron Y son web O worker (excluye contracts)
turbo run build --affected --filter=web --filter=worker
```
Ver [Turborepo docs: --filter](https://turbo.build/repo/docs/reference/command-line-reference#--filter).

## 7. Deprecated flags (2.10.8+) — migrar ANTES de 3.0

| Flag viejo | Reemplazo | CryptoDuels | Fuente |
|------------|-----------|-------------|--------|
| `--parallel` | `--persistent` (sin `--parallel` es concurrente por defecto) | `turbo run dev` ya no usa `--parallel` — se reemplaz por `--persistent` | [Docs](https://turbo.build/docs/command-line-reference/turbo-run#--no-parallel) |
| `--no-cache` | `--cache=false` o `--cache local:,remote:rw` | Verificar si scripts CI usan — actualmente CI desactivado | [Docs](https://turbo.build/docs/reference/command-line-reference#--cache) |
| `--remote-only` | `--cache local:,remote:rw` | No aplica actualmente | [Docs](https://turbo.build/docs/reference/command-line-reference#--cache) |
| `--graph .png/.jpg/.pdf/.json` | `.svg`, `.html`, `.mermaid`, `.dot` | No aplica — no se usa `--graph` en CryptoDuels | [PR #13595](https://github.com/vercel/turborepo/pull/13595) |

**NOTA**: `turbo run dev --parallel` debe cambiarse a `turbo run dev --persistent` o simplemente `turbo run dev` (concurrente por defecto sin `--parallel`).

## 8. --affected: Incremental CI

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

## 9. Environment Variables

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
| `NEXT_PUBLIC_*` | **nothing** — framework inference | Redundant; see below |
| Runtime-only (`REDIS_URL`, `WORKER_LOG_*`, `CHAIN_ID`, `RONIN_RPC_URL`, `METRICS_TOKEN`, `GIT_SHA`, `APP_VERSION`, `RAILWAY_REGION`, `PLAYWRIGHT_*`) | `globalPassThroughEnv` | Available, never hashed |
| Secrets (`OPERATOR_PRIVATE_KEY`, `INTERNAL_RATE_LIMIT_SECRET`, `OTEL_EXPORTER_OTLP_LOGS_HEADERS`) | `globalPassThroughEnv` | Available, never hashed |

**NEVER put secrets in `globalEnv`, `env` or `inputs`** — that bakes them into the cache key hash and can leak via cache artifacts.

**Framework inference covers `NEXT_PUBLIC_*` — measured 2026-11-03.** Turborepo detects
Next.js in a package and adds the `NEXT_PUBLIC_*` wildcard **for every task in that
package**, not only `build`. `turbo run <task> --dry=json` shows it under
`environmentVariables.inferred`, and `framework: "nextjs"`. It only lists variables that
are **present in the environment**, so an unset variable shows an empty `inferred` array —
that is not evidence of a gap. Declaring them in `tasks.build.env` is harmless but
redundant.

**`env` vs `passThroughEnv` — the distinction that matters.** `env` puts the value in the
task hash (change the value → cache miss). `passThroughEnv` makes it visible without
hashing it. Use `env` only for variables the task's **output** depends on; use
`passThroughEnv` for runtime configuration a long-running process reads at request time.

Measured on `apps/web` with sentinel values: changing `NEXT_PUBLIC_SITE_URL` produces a
cache **miss** (it is inlined into the bundle); changing `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`
produces a cache **hit** (it is only a variable name in `server/chunks`, read at request
time). Declaring the second one in `env` would force a rebuild on every deploy for nothing.

**Strict mode filters, it does not ignore.** With the default `--env-mode=strict`, an
undeclared variable is **removed** from the task process — `process.env.X` is `undefined`,
not the shell value. Verified with a probe task in this repo.

## 10. Shared Types (packages/shared)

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

**NO barrel imports** — import from source file directly. Ver también regla en `clean-architecture` (Q2 2026) y AGENTS.md §convenciones:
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

## 11. Split Deploy

### Vercel (apps/web)

In Vercel project settings:
- **Root Directory**: `apps/web`
- **Build Command**: `cd ../.. && turbo run build --filter=web`
- **Install Command**: `pnpm install --frozen-lockfile`

Vercel auto-detects Next.js when root directory is `apps/web`. The `--filter=web` ensures only web and its deps are built. No `--env-mode` needed — Vercel manages env vars natively.

**pnpm 12 on Vercel**: Vercel bootstraps the exact pnpm version from `packageManager` using the standalone shim (`.tools/pnpm/<version>/bin/pnpm`). pnpm 12.1.0 ships a standalone wrapper that fails on the Vercel build image (`syntax error near unexpected token`) at the install step. Fix: set project Environment Variable `ENABLE_EXPERIMENTAL_COREPACK=1` (Production + Preview) so Vercel installs pnpm via Corepack from the npm registry instead of the standalone shim. If a stale deployment carries an old `build.command` override, redeploy via dashboard/Git rather than `vercel redeploy` (which replays the stale config and fails with `build should NOT have additional property command`).

### Railway (apps/worker)

Service config lives in `railway.json` at the **repo root** (Railway does not read per-package configs here):
```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": {
    "builder": "RAILPACK",
    "buildCommand": "pnpm install && pnpm --filter worker build",
    "watchPatterns": ["apps/worker/**", "packages/shared/**"]
  },
  "deploy": {
    "startCommand": "node apps/worker/dist/index.js",
    "healthcheckPath": "/healthz",
    "healthcheckTimeout": 60,
    "restartPolicyType": "ALWAYS",
    "restartPolicyMaxRetries": 10,
    "sleepApplication": false,
    "drainingSeconds": 30
  }
}
```

Nixpacks is deprecated; RAILPACK detects pnpm from `pnpm-lock.yaml` and resolves its version from `packageManager` in `package.json` via Mise — never hardcode a pnpm version in Railway settings. The live build command runs the worker's own build script directly, so no `--env-mode` flag is involved; add `--env-mode=loose` only if you route the build through `turbo run build --filter=worker` (Railway injects build-time env vars not declared in `turbo.json`).

## 12. CI Pipeline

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
        # No `version:` input — resolves pnpm from `packageManager` in package.json.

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

## 13. Novedades 2.9 aplicables a CryptoDuels

> **Lazy-load**: para ejemplos completos lee `references/turbo-2-9-features.md`. Aqui solo enumeracion para decidir cuando es relevante.

## 14. Novedades 2.10.x aplicables a CryptoDuels

> Actualizado: 2026-10-06. Turborepo `^2.10.13` recomendado. Latest stable: **2.11.7** (Oct 2026, via 2.11.x patch series).

## 14.7 v2.11.3 — Sep 22, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.7.1 | **`fix(affected): Treat root internal dependency changes as global`** | [PR #14156](https://github.com/vercel/turborepo/pull/14156) | **CRITICO** — Cambios en archivos del root (ej. `turbo.json`, `pnpm-workspace.yaml`) ya se tratan correctamente como cambios globales en `--affected`. Antes podian pasar desapercibidos en PRs que solo modifican configuracion del monorepo. CI incremental de CryptoDuels ahora detecta correctamente cuando `turbo.json` o `pnpm-workspace.yaml` cambiaron. |

## 14.8 v2.11.4 — Sep 24, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.8.1 | **`fix: Respect negated global dependencies in affected detection`** | [PR #14164](https://github.com/vercel/turborepo/pull/14164) | **CRITICO** — Fix que asegura que `--affected` respeta correctamente las negaciones en `globalDependencies`/`inputs`. Combinado con §14.7.1, la deteccion de paquetes afectados en CI de CryptoDuels es ahora robusta para todos los escenarios de inputs globales. |

## 14.9 v2.11.5 — Sep 28, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.9.1 | **`fix: Stabilize pnpm per-workspace lockfile hashes`** | [PR #14253](https://github.com/vercel/turborepo/pull/14253) | **CRITICO** — Estabilizacion de hashes por workspace en lockfiles pnpm. CryptoDuels con `pnpm@12.5.1` se beneficia — hashes de cache mas estables, menos rebuilds innecesarios. |

## 14.10 v2.11.6 — Oct 1, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.10.1 | **`fix: Normalize task inputs consistently for affected detection and hashing`** | [PR #14341](https://github.com/vercel/turborepo/pull/14341) | **CRITICO** — Normalizacion consistente de inputs para `--affected` y hashing. Complementa los fixes de 2.11.3-2.11.4. CryptoDuels con worktrees via Orca CLI — consistente en todos los contextos de repo. |

## 14.11 v2.11.7 — Oct 2, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.11.1 | **`fix: Ignore Vercel OIDC token rotation in .env.local cache inputs`** | [PR #14356](https://github.com/vercel/turborepo/pull/14356) | **Aplicable SI** — Vercel OIDC tokens cambian frecuentemente, causando cache misses innecesarios. Si CryptoDuels usa OIDC en Vercel, este fix previene cache invalidation por tokens rotativos. |

> **Highlight 2.11.x**: Los fixes de **2.11.3–2.11.6** son colectivamente el upgrade mas relevante — mejoran la deteccion de `--affected` desde multiples angulos (root deps, negated deps, hash stabilization, input normalization). CryptoDuels se beneficia automaticamente. `^2.10.13` ya incluye todos estos fixes por semver. `2.11.7` es un fix menor de OIDC que aplica si se usa Vercel OIDC.

### 14.0 Deprecations y Breaking (preparar 3.0)

| # | Cambio | Impacto en CryptoDuels | Fuente |
|---|--------|------------------------|--------|
| 14.0.1 | `turbo scan` **deprecated** | No usar en CI ni scripts. Reemplazar por `turbo query affected` (§8, §13.4). | [PR #13376](https://github.com/vercel/turborepo/pull/13376) |
| 14.0.2 | `turbo-ignore` **deprecated** → `turbo query affected` | Si se usa `turbo-ignore` en scripts, migrar a `turbo query affected --json`. | [PR #13376](https://github.com/vercel/turborepo/pull/13376) |
| 14.0.3 | `daemon` option **removed** en 3.0 (deprecated en 2.x) | El daemon corre por defecto siempre en 2.x. Remover cualquier config `daemon: false` en `turbo.json` antes del upgrade a 3.0. | [PR #13538](https://github.com/vercel/turborepo/pull/13538) |
| 14.0.4 | `globalDependencies` → `global.inputs` (future flag `globalConfiguration`) | En 3.0, `globalDependencies` sera reemplazado. Mientras tanto, usar `inputs` por-task con `$TURBO_ROOT$` (§13.2) es la via preferida. | [PR #13446](https://github.com/vercel/turborepo/pull/13446) |
| 14.0.5 | `--parallel` deprecated → `--persistent` o concurrente por defecto | CryptoDuels ya migro de `--parallel` a `--persistent` en scripts. | [Docs](https://turbo.build/docs/command-line-reference/turbo-run#--no-parallel) |
| 14.0.6 | `--no-cache` deprecated → `--cache=false` | Si scripts CI usan `--no-cache`, migrar a `--cache=false` o `--cache local:,remote:rw`. | [Docs](https://turbo.build/docs/reference/command-line-reference#--cache) |
| 14.0.7 | `--remote-only` deprecated → `--cache local:,remote:rw` | Migrar si se usa `--remote-only` explcitamente. | [Docs](https://turbo.build/docs/reference/command-line-reference#--cache) |
| 14.0.8 | `--graph .png/.jpg/.pdf/.json` deprecated → .svg/.html/.mermaid/.dot | No aplica actualmente — no se usa `--graph` en CryptoDuels. | [PR #13595](https://github.com/vercel/turborepo/pull/13595) |

### 14.1 v2.10.8 — Jul 31, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.1.1 | **`gitdir` resolution for linked worktrees** | [Release v2.10.8](https://github.com/vercel/turborepo/releases/tag/v2.10.8) | **CRITICO** — CryptoDuels usa Git worktrees via Orca CLI (`/worktree`). Turbo ya resuelve correctamente la ruta git en linked worktrees, evitando errores de cache. Beneficio automatico con `^2.10.8`. |
| 14.1.2 | Massive package knowledge refactor (internal) | [Release v2.10.8](https://github.com/vercel/turborepo/releases/tag/v2.10.8) | Performance interna — mejora time-to-first-task. Beneficio automatico. |

### 14.2 v2.10.9 — Aug 7, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.2.1 | **Performance: massive pnpm lockfile rewrite** | [PRs #13648–#13643](https://github.com/vercel/turborepo/pulls?utf8=✓&q=is%3Apr+label%3Alockfile) | **CRITICO** — Reescritura completa del parser de lockfiles pnpm. CryptoDuels con `pnpm@12.5.1` se beneficia directamente. Beneficio automatico con `^2.10.9`. |
| 14.2.2 | **`devEngines.packageManager.version` acepta semver ranges** | [PR #13623](https://github.com/vercel/turborepo/pull/13623) | `turbo.json` acepta semver ranges como `"^12.1.0"` en `devEngines.packageManager.version`. CryptoDuels con `pnpm@12.5.1` exacto — ranges permitidos en migraciones futuras. |
| 14.2.3 | **`--affected` + `--filter` composable (interseccion)** | [PR #13656](https://github.com/vercel/turborepo/pull/13656) | Fix que asegura la interseccion correcta de paquetes. **Aplicable directo** — mejora CI incremental de CryptoDuels. |
| 14.2.4 | **Worktree cache path isolation** | [PR #13657](https://github.com/vercel/turborepo/pull/13657) | Documentacion explicita del aislamiento de cache por worktree. CryptoDuels con Git worktrees via Orca CLI — los caches se aíslan correctamente. Beneficio automatico. |
| 14.2.5 | `fix: Prevent Windows process cleanup PID reuse` | [PR #13695](https://github.com/vercel/turborepo/pull/13695) | Security fix para Windows. CryptoDuels en Windows — ya protegido con `^2.10.9`. |

### 14.3 v2.10.10 — Aug 14, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.3.1 | **Security: upgrade js-yaml 4.3.1** (RCE, GHSA-5p4m-2wfm-xmqj) | [PR #13704](https://github.com/vercel/turborepo/pull/13704) | **CRITICO** — js-yaml vulnerable a RCE via malicious YAML. CryptoDuels ya protegido con `^2.10.10`. |

### 14.4 v2.10.11 — Sep 2, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.4.1 | **Respect gitignore without git metadata** | [PR #13756](https://github.com/vercel/turborepo/pull/13756) | **CRITICO** — Turbo respeta .gitignore sin necesitar metadata git. CryptoDuels con worktrees via Orca CLI — los worktrees tienen `.git` como archivo que apunta al main repo, lo que podia causar hash mismatch. Este fix elimina esa fuente de cache misses. |
| 14.4.2 | **Tolerate transient input files** | [PR #13734](https://github.com/vercel/turborepo/pull/13734) | Reduce falsos cache misses por archivos temporales. CryptoDuels con Next.js builds se beneficia — menor cache churn. |

### 14.5 v2.10.12 — Sep 2, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.5.1 | **Run pnpm directly on Windows** | [PR #13843](https://github.com/vercel/turborepo/pull/13843) | **CRITICO** — Turbo ejecuta pnpm directamente en Windows sin `npx`. CryptoDuels en Windows (workstation) — elimina overhead de npx resolution. Beneficio automatico con `^2.10.12`. |
| 14.5.2 | **Include virtual tasks in affected query** | [PR #13805](https://github.com/vercel/turborepo/pull/13805) | Mejora `--affected` para incluir tasks virtuales. Beneficio futuro si se usan tasks basadas en file glob. |
| 14.5.3 | **Remove incremental task caching** (internal) | [PR #13773](https://github.com/vercel/turborepo/pull/13773) | Breaking interno sin impacto observable en la API. CryptoDuels no requiere cambios. |

### 14.6 v2.10.13 — Sep 14, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.6.1 | **Massive performance improvements** (binary search, compiled matchers, dense membership, batch queries) | [Release v2.10.13](https://github.com/vercel/turborepo/releases/tag/v2.10.13) | **CRITICO** — 30+ PRs de performance interna. CryptoDuels se beneficia automaticamente en cada `turbo run` command — time-to-first-task significativamente menor. Beneficio sin configuracion. |
| 14.6.2 | **Preserve task metadata for command overrides** | [PR #13915](https://github.com/vercel/turborepo/pull/13915) | Fix: task metadata se preserva con `command` field en workspace-level turbo.json. **Aplicable SI** — CryptoDuels usa Command Overrides (§13.3). |
| 14.6.3 | **Bound memory usage for streamed task output** | [PR #13908](https://github.com/vercel/turborepo/pull/13908) | Prevencion de memory leaks en tasks con output extenso. Proteccion automatica para builds grandes de Next.js. |
| 14.6.4 | **Add NEXT_DEPLOYMENT_ID to Next.js framework inference** | [PR #14065](https://github.com/vercel/turborepo/pull/14065) | Turbo detecta y pasa `NEXT_DEPLOYMENT_ID` automaticamente. CryptoDuels con Next.js se beneficia de la deteccion correcta. |
| 14.6.5 | **Fast-path numeric package manager versions** | [PR #13973](https://github.com/vercel/turborepo/pull/13973) | Optimizacion para parsing de versiones numericas (ej. `pnpm@12.5.1`). CryptoDuels con pnpm 12 se beneficia. |
| 14.6.6 | **Upgrade repository to pnpm 12** | [PR #13879](https://github.com/vercel/turborepo/pull/13879) | Confirma compatibilidad total con pnpm 12 — CryptoDuels ya usa pnpm 12 sin problemas. |
| 14.6.7 | **Pass through LOCALAPPDATA by default** | [PR #14056](https://github.com/vercel/turborepo/pull/14056) | Windows: `LOCALAPPDATA` se pasa por defecto. CryptoDuels en Windows — herramientas de Node pueden depender de esta variable. Beneficio automatico. |
| 14.6.8 | **Support pnpm 6 single-package lockfiles** | [PR #13928](https://github.com/vercel/turborepo/pull/13928) | Fix backward compatibility con lockfiles antiguos. CryptoDuels no usa pnpm 6 pero asegura migraciones. |

> **Highlight v2.10.13**: La mayoria son **performance interna** (binary search, compiled matchers, dense membership, batch queries). CryptoDuels se beneficia automaticamente. El fix de task metadata (§14.6.2) es el unico cambio observable directamente. **`^2.10.13` es la version minima recomendada para CryptoDuels.**

## 15. Anti-Patterns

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
| No `globalDependencies` for tsconfig | tsconfig changes miss cache | Usa `$TURBO_ROOT$` en `inputs` por-task — `globalDependencies` deprecated, sera reemplazado por `global.inputs` en 3.0 |

## 16. Reference Map

| Topic | Skill / Doc |
|-------|-------------|
| Railway deploy setup | `.pi/skills/railway-general-knowledge` |
| GitHub Actions CI patterns | `.pi/skills/github-actions-templates` |
| Deploy strategies (Vercel/Railway split) | `.pi/skills/deployment-strategies` |
| Full config examples | `references/turbo-config-examples.md` |
| Novedades 2.9+ (microsyntax, query, etc.) | `references/turbo-2-9-features.md` |
| `turbo prune` + Docker deploy | `references/turbo-prune-deployment.md` |
| 3.0 migration guide (deprecations, global.inputs, daemon removal) | https://turbo.build/repo/docs/reference/command-line-reference |
| Turborepo official docs | https://turbo.build/repo/docs |

| # | Feature | Cuando aplicarlo en CryptoDuels |
|---|---------|--------------------------------|
| 13.1 | `description` en tasks | Recomendado SIEMPRE — proyecto vibe-coded, ayuda a la AI a elegir tasks correctas |
| 13.2 | `$TURBO_ROOT$` en `inputs` | Cuando una task especifica depende de archivos root (ej. `tsconfig.json`). Mas preciso que `globalDependencies` |
| 13.3 | `$TURBO_EXTENDS$` en package configs | Cuando `apps/web/turbo.json` necesita appendear a arrays root (ej. outputs PWA Serwist) |
| 13.4 | `turbo query affected` (estable) | Debugging cuando `--affected` no detecta los paquetes esperados en CI |
| 13.5 | Graceful Shutdown (2.9.7) | Confirma que `apps/worker` en Railway recibe SIGTERM y ejecuta `drainingSeconds=30` |
| 13.6 | TypeScript Project References | **NO usar** — Turborepo lo desaconseja oficialmente. CryptoDuels ya esta alineado con `transpilePackages` |
| 13.7 | `futureFlags` (prep 3.0) | Ignorar por ahora; revisar antes del 3.0 release. Flags nuevos: `affectedUsingTaskInputs` (--affected contra `inputs` por task), `watchUsingTaskInputs`, `filterUsingTasks` (--filter resolution task-level), `strictTaskEntrypointSelection`, `longSignatureKey`, `pruneIncludesGlobalFiles`. Ver §14.x. |
| 13.8 | Schema URL real | `turbo.build/schema.json` — el repo ya usa esta URL. No `.dev` ni `.com` |
| 13.9 | `turbo prune` para Docker | Crea sub-monorepo con lockfile filtrado. `--scope` deprecado → usar posicional `turbo prune worker`. Nuevo: `pruneIncludesGlobalFiles` future flag. 2.10.x fix: pnpm patches con version range keys se preservan en prune [PR #13307](https://github.com/vercel/turborepo/pull/13307). Ver `references/turbo-prune-deployment.md` |

**Highlight Batch 2026**: Turbo 2.0+ ya incluye TS flags en el cache key (68-74% reduccion en builds incrementales) — esto NO requiere config nueva, viene activo por defecto.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/14-novedades-2-10-x-aplicables-a-cryptod.md`](references/14-novedades-2-10-x-aplicables-a-cryptod.md): 14. Novedades 2.10.x detalladas, 15. Anti-Patterns, 16. Reference Map.
