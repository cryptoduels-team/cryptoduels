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

> Verificado: 2026-08-25. Proyecto en **Turborepo `^2.10.12`** (root `package.json`). Latest stable: **2.10.12** (Aug 25, 2026). Turborepo **2.9** (Mar 2026): hasta **96% mejora en time-to-first-task**, `turbo query` estable (GraphQL + `turbo query affected`), repos con dependencias circulares ya no bloquean adopcion, OpenTelemetry experimental (`futureFlags.experimentalObservability`), structured logging JSON (`--json`, `--log-file`), future flags para preparar 3.0, **Graceful Shutdown** (2.9.7+ — relevante para `apps/worker` en Railway). **2.9.12** trajo tres CVEs (VSCode ext command injection GHSA-5xc8-49mv-x4mm, login CSRF, Yarn Berry RCE) — ya protegido en `^2.10.6`.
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
  "packageManager": "pnpm@12.1.0",
  "scripts": {
    "build": "turbo run build",
    "test": "turbo run test",
    "dev": "turbo run dev --persistent",
    "lint": "turbo run lint",
    "compile": "turbo run compile"
  },
  "devDependencies": {
    "turbo": "^2.10.12"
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
| `NEXT_PUBLIC_*` | `tasks.build.env` | Only web build |
| `SENTRY_DSN` | `tasks.build.env` | Only web build |
| `OPERATOR_PRIVATE_KEY` | NOT in turbo.json | Runtime only, never in build cache |
| `RONIN_RPC_URL` | `tasks.build.env` for worker | Worker build |
| `VAULT_ADDRESS` | `tasks.build.env` for worker | Worker build |

**NEVER put secrets in `globalEnv` or `inputs`** — that bakes them into the cache key hash and can leak via cache artifacts.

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

El contenido de profundidad de este documento vive en [`references/14-novedades-2-10-x-aplicables-a-cryptod.md`](references/14-novedades-2-10-x-aplicables-a-cryptod.md): 14. Novedades 2.10.x aplicables a CryptoDuels, 15. Anti-Patterns, 16. Reference Map.
