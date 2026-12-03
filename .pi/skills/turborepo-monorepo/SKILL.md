---
name: turborepo-monorepo
description: >-
  Turborepo monorepo configuration for CryptoDuels. turbo.json pipeline
  setup, workspace dependencies (contracts, apps/web, apps/worker,
  packages/shared, specs, subgraph), task caching, --filter for selective
  builds, --env-mode=loose when Railway runs the turbo CLI, --affected for
  incremental CI, shared TypeScript types without barrel imports, and split
  deploy (Vercel for web, Railway Dockerfile for worker).
  Triggers on turbo.json, Turborepo, monorepo, workspace, --filter,
  --affected, pnpm workspace, shared types, packages/shared.
trigger: "cuando se configura el monorepo o se trabaja con workspaces"
scope: root
verified: 2026-12-01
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

> Verificado: 2026-12-01. Repo pin **`turbo ^2.11.10`** (root `package.json`); latest stable upstream **2.11.13** (2026-11-18; canary 2.11.14). Sin breaking changes entre 2.11.10 y 2.11.13 — solo fixes y features ([releases](https://github.com/vercel/turborepo/releases)); ver §14.12.
>
> **Reposicionamiento vendor (2026-11): "the build system for coding agents"** ([turborepo.dev](https://turborepo.dev/)). La superficie CLI se amplió para agentes con `turbo docs` (busca la doc desde el terminal — ej. `turbo docs "remote caching"`; API ref: [turborepo.dev/docs/reference/docs](https://turborepo.dev/docs/reference/docs)), `turbo query --schema` (obtiene el schema GraphQL del monorepo sin abrir el playground: [turborepo.dev/docs/reference/query](https://turborepo.dev/docs/reference/query)) y **Agent Skills** (`turborepo@add` skill, 2.11.12, [PR #15014](https://github.com/vercel/turborepo/pull/15014)) que inyectan best practices de Turborepo a agentes de código. Efecto práctico en este repo: un agente puede resolver dudas de `turbo.json`/cache/`--affected` contra la doc oficial sin salir del terminal, y el schema del grafo se consulta con `turbo query --schema`. No cambia nada del pipeline actual (§3): son comandos de consulta, no de build. Ver §13.10.
>
> **Docs canonicas: `turborepo.dev`.** `turbo.build/repo/docs/core-concepts/caching` hoy responde **301** a [`turborepo.dev/docs/crafting-your-repository/caching`](https://turborepo.dev/docs/crafting-your-repository/caching). El schema del repo sigue siendo `https://turbo.build/schema.json` (sirve el JSON, no redirige).
>
> Turborepo **2.9** (Mar 2026): hasta **96% mejora en time-to-first-task**, `turbo query` estable (GraphQL + `turbo query affected`), repos con dependencias circulares ya no bloquean adopcion, OpenTelemetry experimental (`futureFlags.experimentalObservability`), structured logging JSON (`--json`, `--log-file`), future flags para preparar 3.0, **Graceful Shutdown** (2.9.7+ — relevante para `apps/worker` en Railway). **2.9.12** trajo tres CVEs (VSCode ext command injection GHSA-5xc8-49mv-x4mm, login CSRF, Yarn Berry RCE) — ya protegido en `^2.10.6`.
>
> **Microsyntax** ya disponible (estables): `$TURBO_ROOT$` en `inputs` (rutas relativas al repo root, ideal para `tsconfig.json` compartido) y `$TURBO_EXTENDS$` en package configs para heredar+append en lugar de reemplazar arrays. **`description` field** en tasks: util para onboarding y AI agents (relevante en proyecto vibe-coded). **`turbo prune` deprecó `--scope`** → usar argumento posicional. **Command Overrides** (2.10.x): nuevo campo `command` en tasks permite override por workspace sin duplicar `dependsOn`. Nueva `pruneIncludesGlobalFiles` future flag copia `globalDependencies` al output pruned.
>
> **Schema URL real del repo**: `https://turbo.build/schema.json` (medido 2026-11-18: `turbo.build/schema.json` responde 200 y sirve `turborepo.dev/schema.json`; `turbo.com` ya no pertenece a Vercel y redirige a otra cosa). El `turbo.json` del repo no se cambia: la URL actual funciona.
>
> Upgrade: `npx @turbo/codemod migrate`.

# Turborepo Monorepo — CryptoDuels

## 1. CryptoDuels Monorepo Structure

```
cryptoduels/                  # root workspace
├── turbo.json                # task pipeline (fuente de verdad; §3)
├── pnpm-workspace.yaml       # workspace globs + settings pnpm 11+
├── package.json              # root scripts + devDependencies
├── .railway/railway.ts       # Railway IaC (DOCKERFILE builder) — §11
├── contracts/                # Hardhat/Solidity — compile, test, deploy
│   ├── hardhat.config.ts
│   ├── contracts/            # .sol files
│   ├── deploy/               # hardhat-deploy scripts
│   └── package.json          # name: "@cryptoduels/contracts"
├── apps/
│   ├── web/                  # Next.js 16.4.x App Router — Vercel deploy
│   │   └── package.json      # name: "web"
│   └── worker/               # Node.js WS server — Railway (Dockerfile)
│       └── package.json      # name: "worker"
├── packages/
│   └── shared/               # Types, constants, schemas only — build `tsc -b` → dist/
│       ├── src/
│       └── package.json      # name: "@cryptoduels/shared"
├── specs/                    # name: "@cryptoduels/specs" — BDD harness + tsconfig propio
└── subgraph/                 # name: "@cryptoduels/subgraph" — The Graph indexer
```

Each package has its own `package.json` with a `name` field — Turborepo uses these names for `--filter` and dependency resolution.

## 2. pnpm Workspace Setup

**`pnpm-workspace.yaml`** (root) — cinco globs, cada uno un `package.json` real:
```yaml
packages:
  - specs                 # @cryptoduels/specs
  - "apps/*"              # web, worker
  - "packages/*"          # shared
  - contracts             # @cryptoduels/contracts
  - subgraph              # @cryptoduels/subgraph
```

Ese archivo es tambien donde viven **todos** los settings de pnpm 11+ (`nodeLinker: hoisted`, `overrides`, `minimumReleaseAge`, `patchedDependencies`, `audit`). pnpm lee los settings pnpm-especificos solo de aqui: en `.npmrc` se ignoran en silencio. Unico escritor del lockfile: `pnpm install`.

**Estado de la línea pnpm 12 (2026-12-01)**: sigue activa; `latest-12` = **12.25.1** ([npm dist-tags](https://www.npmjs.com/package/pnpm)). El repo pinnea `pnpm@12.5.1` (resuelto por `packageManager` en Vercel/Railway); un bump dentro de la 12 no trae breaking (los breaking de la 12 son de 12.0: `--frozen-lockfile=false` eliminado → `--no-frozen-lockfile`, git deps como identidades, [pnpm 12.0 release notes](https://pnpm.io/blog/releases/12.0)). Nueva feature de la línea: **registry revisions** (pin `<version>+rN` y `pnpm update --patches`). Solo relevante al migrar el pin.


**Root `package.json`** — lo que Turborepo consume: `packageManager` (pnpm 12.5.1, de ahi lo resuelve Vercel/Railway), `engines.node` (`24.x`), `devDependencies.turbo` (`^2.11.10`) y los scripts que delegan en turbo:
```json
{
  "name": "cryptoduels",
  "private": true,
  "packageManager": "pnpm@12.5.1",
  "engines": { "node": "24.x" },
  "scripts": {
    "build": "turbo build",
    "dev": "turbo dev",
    "test": "turbo test",
    "test:run": "turbo run test:run",
    "test:coverage": "turbo run test:coverage",
    "test:e2e": "turbo run test:e2e",
    "type-check": "turbo run type-check && tsc --noEmit -p specs/tsconfig.json && tsc --noEmit -p scripts/e2e-integration/tsconfig.json",
    "deploy": "turbo deploy"
  },
  "devDependencies": { "turbo": "^2.11.10" }
}
```

`lint` **no** pasa por turbo: es `biome check --error-on-warnings .` sobre el repo entero (un solo proceso, sin cache por workspace). `compile` tampoco existe como script raiz: se ejecuta con `pnpm --filter contracts compile`.

> **Cada `tsconfig.json` fuera de los workspaces de turbo se cablea en este string en el mismo commit.** `turbo run type-check` solo ve workspaces de `pnpm-workspace.yaml`; un `tsconfig` añadido bajo `specs/` o `scripts/` que nadie pasa a `tsc -p` es config muerta: ningún gate lo lee, y si el path tampoco está en los `includes` de `biome.json`, el código bajo ella queda sin tipos ni lint (PR #1814: `scripts/e2e-integration/tsconfig.json` nació huérfano y por eso `bot-funding.ts` compilaba con un `Hex` sin importar — dos rondas de review lo cazaron antes que un gate). Fuente: `package.json:69` (`type-check`).

**CRITICAL**: Always commit `pnpm-lock.yaml`. Turborepo uses the lockfile to compute dependency hashes. Missing lockfile = unpredictable cache behavior. `hooks-guard` bloquea la edicion manual del lockfile; CI instala con `--frozen-lockfile`.

## 3. turbo.json Configuration

Full CryptoDuels `turbo.json` — **abreviado** (el archivo real lista cada `NEXT_PUBLIC_*` por separado y ~30 `globalPassThroughEnv`; `turbo.json` es la fuente de verdad):

```json
{
  "$schema": "https://turbo.build/schema.json",
  "globalEnv": ["NODE_ENV", "CI"],
  "globalPassThroughEnv": [
    "REDIS_URL", "CHAIN_ID", "RONIN_RPC_URL", "METRICS_TOKEN", "APP_VERSION", "GIT_SHA",
    "RAILWAY_REGION", "WORKER_LOG_LEVEL", "WORKER_LOG_FILE", "WORKER_INTERNAL_URL",
    "OTEL_EXPORTER_OTLP_LOGS_ENDPOINT", "OTEL_EXPORTER_OTLP_LOGS_HEADERS",
    "RONIN_MAX_BLOCK_RANGE", "DUEL_EXPIRATION_BLOCKS", "ORPHAN_KEEPER_INTERVAL_MS",
    "PLAYWRIGHT_BASE_URL", "PLAYWRIGHT_PROD", "RUN_LOAD", "..."
  ],
  "tasks": {
    "compile": {
      "dependsOn": ["^compile"],
      "outputs": ["artifacts/**", "typechain-types/**", "generated/abis/**", "generated/artifacts/**"]
    },
    "build": {
      "dependsOn": ["^build"],
      "outputs": [".next/**", "!.next/cache/**", "dist/**"],
      "env": ["NEXT_PUBLIC_WS_URL", "NEXT_PUBLIC_CHAIN_ID", "NEXT_PUBLIC_VAULT_ADDRESS", "...", "WORKER_HTTP_URL"]
    },
    "dev":     { "cache": false, "persistent": true, "dependsOn": ["^build"], "passThroughEnv": ["OPERATOR_PRIVATE_KEY", "VRF_ORACLE_KEY", "..."] },
    "test":     { "dependsOn": ["^build"], "env": ["REDIS_URL", "CHAIN_ID", "RONIN_RPC_URL", "RUN_LOAD", "PLAYWRIGHT_PROD"] },
    "test:run": { "dependsOn": ["^build"], "env": ["..."], "passThroughEnv": ["OPERATOR_PRIVATE_KEY", "VRF_ORACLE_KEY", "..."] },
    "test:coverage": { "dependsOn": ["^build"], "outputs": ["coverage/**"] },
    "test:bdd":      { "dependsOn": ["^build"], "cache": true, "env": ["..."] },
    "test:property": { "dependsOn": ["^build"], "outputs": [] },
    "test:e2e":      { "dependsOn": ["^build"], "cache": false, "env": ["PLAYWRIGHT_PROD"] },
    "lint": {},
    "type-check": {
      "dependsOn": ["^build"],
      "inputs": ["**/*.ts", "tsconfig.json", ".tsbuildinfo"],
      "outputs": [".tsbuildinfo"]
    }
  }
}
```

> **Notas sobre el turbo.json real**: **no** usa `globalDependencies` (los `inputs` por task son globs planos: `**/*.ts`, `tsconfig.json`, `.tsbuildinfo`); si algun dia una task tiene que trackear un archivo del root, la herramienta es `$TURBO_ROOT$` en `inputs` (§13.2). `compile` usa `"dependsOn": ["^compile"]` para respetar el orden topologico entre workspaces de contratos. `test:e2e` es `cache: false` porque Playwright levanta servidores; `test:bdd` declara `cache: true` explicito porque es determinista. `lint` esta vacio: los scripts `lint` existen en web/worker/shared, pero el gate real es `pnpm lint` en el root (`biome check --error-on-warnings .`), que cubre el arbol entero en un proceso — no hay `turbo run lint` en ningun script ni workflow.

> **Command Overrides** (2.10.x): cada workspace puede tener su propio `turbo.json` con un campo `command` que override el command del root pipeline sin duplicar `dependsOn` ni `outputs`. Hoy **no hay ningun `turbo.json` por workspace en el repo** (`find . -name turbo.json` devuelve solo el raiz). Ver §13.3.

## 4. Task Dependencies

The `^` prefix means "run this task in all dependencies first" (topological). Without `^`, it means "run within this same package."

| Task | `dependsOn` | Meaning |
|------|-------------|---------|
| `compile` | `["^compile"]` | Contratos: compila antes de que dependientes compilen |
| `build` | `["^build"]` | `packages/shared:build` (tsc -b → dist/) antes de web/worker |
| `test` / `test:run` / `test:coverage` | `["^build"]` | shared debe existir en dist/ antes de importar |
| `test:bdd` / `test:property` | `["^build"]` | Idem; el harness BDD vive en `specs/` |
| `test:e2e` | `["^build"]`, `cache: false` | Playwright levanta servidores: nunca cachear |
| `lint` | `{}` | Sin deps: `turbo run lint` no se usa hoy (root `pnpm lint` = biome) |
| `dev` | `["^build"]`, `cache: false`, `persistent: true` | shared compilado, luego watchers |
| `type-check` | `["^build"]` | `inputs` restringidos a `.ts` + tsconfig + `.tsbuildinfo` |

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

**`.turbo/` directory**: local cache store. Add to `.gitignore` (el repo lo tiene como `.turbo/`). Never commit. `turbo setup` ya no **exige** que este ignorado ([PR #14822](https://github.com/vercel/turborepo/pull/14822)), pero la regla sigue vigente aqui.

**Git Worktree Cache Sharing** (verificado 2026-11-18). Al detectar un linked worktree (`git worktree add`), Turborepo **redirige el cache local al `.turbo/cache` del worktree principal**: trabajo hecho en la rama A produce cache hit en la rama B del mismo repo, sin duplicar entradas en disco. Relevante en CryptoDuels porque el trabajo ocurre en worktrees de Orca (`auto-a-*`), donde `.git` es un *archivo* que apunta al repo principal — caso cubierto desde 2.10.8 (`gitdir` resolution) y 2.10.11 (gitignore sin metadata git). Fuente: [turborepo.dev — Caching § Git Worktree Cache Sharing](https://turborepo.dev/docs/crafting-your-repository/caching#git-worktree-cache-sharing).

**Dependencias del `package.json` raiz en el global hash** (2.11.13, [PR #15053](https://github.com/vercel/turborepo/pull/15053)). El run calcula **dos** global hashes: las tasks **JavaScript, del root o de toolchain desconocido** usan el que incluye las dependencias (internas y externas) del `package.json` raiz; las tasks Rust/Python/Go usan el hash sin ellas. Efecto practico en este repo (100% JS/TS): subir un `devDependency` raiz (`turbo`, `biome`, `knip`, `viem`) **invalida el cache de todas las tasks JS**, y `--affected` selecciona todas — correcto, porque el bump puede cambiar el output de cualquiera. `engines`, `globalDependencies` y `globalEnv` siguen aplicando a todas las tasks.

**Remote caching** — dos opciones:

| Opción | Costo | Setup |
|--------|-------|-------|
| Vercel Remote Cache | **Gratis** para cualquier cuenta Vercel (sin plan de pago requerido) | `turbo login && turbo link` — zero config en Vercel builds |
| Self-hosted ([ducktors/turborepo-remote-cache](https://github.com/ducktors/turborepo-remote-cache)) | Open source | Requiere infra propia; soporta S3, R2, GCS |

**CVEs 2026 (nov-2026)**: CVE-2026-45772 y CVE-2026-45773, parcheadas en **2.9.14** — NO alcanzan al repo (`^2.11.10`). CVE-2026-46508 afecta solo a la extension LSP de VS Code, no al CLI. Fuente: [NVD](https://nvd.nist.gov/vuln/detail/cve-2026-45772).

En Vercel builds, Remote Cache se activa automáticamente — no hace falta `TURBO_TOKEN` ni config extra. Para CI externo (Railway build sidecar, GitHub Actions con Vercel Remote):
```bash
# Variables de entorno necesarias para CI con Vercel Remote Cache
TURBO_TOKEN=<token from vercel>
TURBO_TEAM=<team slug>
```

**Firma de artefactos del remote cache (HMAC-SHA256)**: `remoteCache.signature: true` + `TURBO_REMOTE_CACHE_SIGNATURE_KEY` firma cada artefacto para integridad y autenticidad — relevante si el remote cache es escrito por varios actores (Vercel para `apps/web` + CI). Opcional: sin firma, un artefacto corrupto o manipulado en el bucket se restaura tal cual. No activa hoy en CryptoDuels (remote cache solo en Vercel builds); activar si se añade un `TURBO_TOKEN` compartido con CI o un self-hosted. Fuente: [turborepo.dev — Remote Caching](https://turborepo.dev/docs/core-concepts/remote-caching).

**Disable cache for dev tasks**:
```json
"dev": { "cache": false, "persistent": true }
```

**Cache auto-eviction** (2.10.x): `cacheMaxAge` (days, default 30) y `cacheMaxSize` (MB, default 5000 = 5GB) en `turbo.json` root config gestionan auto-eviccion del cache local/remote. CryptoDuels no necesita config default — los valores por defecto son apropiados. Desde 2.11.13 tambien aplican al directorio de grafos de `turbo trace`. Docs canonicas: [CLI reference](https://turborepo.dev/docs/reference) y [configuracion](https://turborepo.dev/docs/reference/configuration). *(El antiguo `turbo.build/docs/reference/turbojson` responde 404 hoy.)*

**When caching helps**: build, test, type-check, lint.
**When to disable**: dev servers, watch modes, anything with side effects.

**Por que esto escala**: el hash de una task es direccionado por contenido (inputs + env declarado + hashes de dependencias), no por tiempo ni por orden de ejecucion. Consecuencia operativa: trabajo en N worktrees/CI runners en paralelo no colisiona ni se invalida entre si, y el coste de un build crece con el **tamano del cambio**, no con el tamano del repo ni con el numero de duels concurrentes — el estado de duelo vive en worker/Redis/on-chain, nunca en el cache de build. Fuente: [turborepo.dev — Caching](https://turborepo.dev/docs/crafting-your-repository/caching).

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
**Railway deploy**: `apps/worker/Dockerfile` corre `pnpm turbo build --filter worker` (§11). Ahora `--env-mode=loose` no aplica porque Railway no ejecuta el CLI de turbo.

**--affected + --filter combinables** (2.10.x): `--affected` y `--filter` se pueden combinar en un solo command — el resultado es la **interseccion** de paquetes que cumplen AMBos criterios (cambiados EN git Y coincidentes con el filter). Ej:
```bash
# Solo builds de packages que cambiaron Y son web O worker (excluye contracts)
turbo run build --affected --filter=web --filter=worker
```
Ver [Turborepo docs: --filter](https://turborepo.dev/docs/reference).

## 7. Deprecated flags (2.10.8+) — migrar ANTES de 3.0

| Flag viejo | Reemplazo | CryptoDuels | Fuente |
|------------|-----------|-------------|--------|
| `--parallel` | `--persistent` (sin `--parallel` es concurrente por defecto) | Root `dev` es `turbo dev` a secas: sin `--parallel`, sin `--persistent` explicito | [Docs](https://turborepo.dev/docs/reference) |
| `--no-cache` | `--cache=false` o `--cache local:,remote:rw` | No se usa: CI activa, y ningun workflow pasa `--no-cache` | [Docs](https://turborepo.dev/docs/reference) |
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

**Estado en el repo (2026-11-18): `--affected` NO se usa todavia.** Los 23 workflows de `.github/workflows/` seleccionan packages con `--filter` explicito (§12); no hay ningun `--affected` ni `TURBO_SCM_BASE` en CI. Es la via de entrada cuando el coste de CI lo justifique — y exige `fetch-depth: 0` en el checkout.

**Fixes de affected detection 2.11.11→2.11.13** (relevantes al adoptarlo):

| Fix | Efecto en un monorepo como este | Fuente |
|-----|--------------------------------|--------|
| `globalDependencies` se evalua **antes** del mapeo package/lockfile | Un cambio global gana al mapeo fino en lugar de perderse | [#15007](https://github.com/vercel/turborepo/pull/15007) |
| Cambios de lockfile **scoped a nivel de task** | Un cambio de `patchedDependencies` invalida solo las tasks que lo consumen | [#14963](https://github.com/vercel/turborepo/pull/14963), [#14899](https://github.com/vercel/turborepo/pull/14899) |
| Cambio del `.gitattributes` **raiz** selecciona **todas** las tasks | Correcto y relevante: el `.gitattributes` de este repo fuerza `eol=lf` en `.mjs/.json/.yaml/...`, asi que puede cambiar el contenido hasheado de todo el arbol | [#15010](https://github.com/vercel/turborepo/pull/15010) |
| Renames staged incluyen **ambos** paths | Un `git mv` de un modulo de `packages/shared` marca origen y destino | [#14855](https://github.com/vercel/turborepo/pull/14855) |
| `overrides` de pnpm scoped a packages afectados | Bump de un override de CVE (el repo tiene ~40) ya no reconstruye todo | [#14959](https://github.com/vercel/turborepo/pull/14959) |

## 9. Environment Variables

**How Turborepo handles env vars**:
- `globalEnv`: affect cache of ALL tasks (e.g., `NODE_ENV`, `CI`)
- `tasks[].env`: affect cache of specific task only
- `--env-mode=loose`: all env vars pass through (Railway workaround)
- `--env-mode=strict` (default): only declared vars are available

**Railway problem**: Railway injects many env vars at build time that aren't declared in `turbo.json`. Solution: add `--env-mode=loose` to the Railway build command. **Hoy no aplica** (el build es un Dockerfile y no hay turbo en el buildCommand de Railway): solo si se mueve el build a `turbo run build --filter=worker` ejecutado por Railway.

**Posicion docs (2.11.x)**: Strict es el default y el modo recomendado; `--env-mode=loose` se documenta como paso de migracion TEMPORAL y trae advertencia de **cache-poisoning** (un env no declarado puede cambiar el output sin invalidar el cache). La via preferida es declarar `env`/`globalEnv`/`passThroughEnv` en `turbo.json` — este repo ya lo hace a fondo (§3: `globalEnv`, ~30 `globalPassThroughEnv`, `env` por task), asi que si Railway llega a ejecutar el CLI de turbo, el camino correcto es completar la declaracion, no caer en `loose`. Fuente: [turborepo.dev — Using Environment Variables](https://turborepo.dev/docs/crafting-your-repository/using-environment-variables).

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

**Se compila a `dist/` (`tsc -b`), no se exporta TS crudo.** Eso es lo que hace que `build.dependsOn: ["^build"]` sea obligatorio para web/worker y por que el Dockerfile del worker corre `turbo build --filter worker` (§11).

**`packages/shared/package.json`** (real, extracto):
```json
{
  "name": "@cryptoduels/shared",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".":              { "types": "./dist/index.d.ts", "default": "./dist/index.js" },
    "./constants/*":  { "types": "./dist/constants/*.d.ts", "default": "./dist/constants/*.js" },
    "./types/*":      { "types": "./dist/types/*.d.ts", "default": "./dist/types/*.js" },
    "./schemas/*":    { "types": "./dist/schemas/*.d.ts", "default": "./dist/schemas/*.js" },
    "./validation/*": { "types": "./dist/validation/*.d.ts", "default": "./dist/validation/*.js" },
    "./testing/*":    { "types": "./dist/testing/*.d.ts", "default": "./dist/testing/*.js" },
    "./games/*":      { "types": "./dist/games/*.d.ts", "default": "./dist/games/*.js" },
    "./lib/*":        { "types": "./dist/lib/*.d.ts", "default": "./dist/lib/*.js" },
    "./env/*":        { "types": "./dist/env/*.d.ts", "default": "./dist/env/*.js" }
  },
  "scripts": { "build": "tsc -b", "test": "vitest run", "test:coverage": "vitest run --coverage", "type-check": "tsc --noEmit" }
}
```

**NO barrel imports** — importa por subpath del `exports` map. La forma `/src/...` **ya no resuelve** (el map no expone `src`; los comentarios que la mencionan en `src/index.ts` y `src/types/message.ts` son residuo historico):
```typescript
// WRONG — barrel: carga el paquete entero y rompe tree-shaking
import { DuelStatus } from "@cryptoduels/shared"
// WRONG — el exports map no expone src/
import type { Duel } from "@cryptoduels/shared/src/types/duel"

// CORRECT — subpath del exports map (resuelve a dist/)
import { TIERS } from "@cryptoduels/shared/constants/tiers"
import type { GameType } from "@cryptoduels/shared/types/duel"
```

`packages/shared/src/index.ts` es un stub deliberado: `export {};` con un comentario que documenta la regla. Existe solo para la resolucion de `main`, nunca para re-exportar.

**Consuming workspace** (`apps/web/package.json`, `apps/worker/package.json`, `specs`, `contracts`):
```json
{ "dependencies": { "@cryptoduels/shared": "workspace:*" } }
```

**`apps/web/next.config.mjs`** — no hace falta transpilar TS crudo, pero se declara porque Next resuelve el paquete por el exports map:
```js
const nextConfig = { transpilePackages: ['@cryptoduels/shared'] }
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

La config **ya no es `railway.json`**: es IaC tipada en **`.railway/railway.ts`** (`defineRailway` del paquete `railway/iac`), diffeada contra el entorno vivo en cada deploy y commiteada en el repo. Forma real (extracto):

```ts
import { defineRailway, github, preserve, service } from "railway/iac";

export const partial = "worker";

export default defineRailway(() => {
  const worker = service("worker", {
    source: github("cryptoduels-team/cryptoduels"),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/worker/Dockerfile",
      watchPatterns: ["apps/worker/**", "packages/shared/**", "scripts/**",
        "apps/worker/Dockerfile", "package.json", "pnpm-lock.yaml", "turbo.json"],
    },
    start: "node --import ./apps/worker/dist/otel-bootstrap.js apps/worker/dist/index.js",
    healthcheck: "/healthz",
    healthcheckTimeout: 60,
    deploy: { drainingSeconds: 30, restartPolicyType: "ALWAYS" },
  });
});
```

Claves para Turborepo:

- **Builder `DOCKERFILE`, no Railpack.** La imagen necesita el binario Stockfish pinneado y Railpack no tiene paso de build para el; el Dockerfile es multistage (build + runtime glibc, no alpine).
- **`turbo` dentro del Dockerfile, no en el buildCommand de Railway.** `apps/worker/Dockerfile` hace `pnpm install --frozen-lockfile --ignore-scripts` y luego `pnpm turbo build --filter worker`: `@cryptoduels/shared` exporta `./dist/*`, asi que un `pnpm --filter worker build` pelado dejaba 38 imports sin resolver. Turbo respeta `build.dependsOn: ["^build"]` y compila shared primero. **Esto es la razon por la que `^build` no es decorativo.**
- **`watchPatterns` incluye `turbo.json`, `pnpm-lock.yaml` y `scripts/**`** porque el Dockerfile hace `COPY . .`: un cambio ahi cambia la imagen aunque no toque `apps/worker`.
- **`--env-mode=loose` no aplica hoy**: Railway no invoca el CLI de turbo en su build, y dentro del Docker build no hay env vars inyectadas por Railway. Solo si se mueve el build a `turbo run build --filter=worker` ejecutado por Railway habra que añadirlo (Railway inyecta vars no declaradas en `turbo.json` y el modo estricto las eliminaria).

`multiRegionConfig` y `sleepApplication` no existen en la forma `defineRailway()`: son dashboard/CLI-only ([Railway config-as-code reference](https://docs.railway.com/config-as-code/reference)). La guia de plataforma vive en `.pi/skills/railway-general-knowledge`.

## 12. CI Pipeline

**Estado real (2026-11-18): CI NO esta postpuesto.** Hay **23 workflows** en `.github/workflows/` (no queda ningun `.disabled`). Ninguno usa `--affected`: cada workflow nombra sus packages con `--filter`, que es la seleccion barata y determinista cuando el grafo es de 6 packages.

| Workflow | Invocacion turbo | Por que asi |
|----------|------------------|-------------|
| `unit-tests.yml` | `pnpm turbo run test --filter=worker --filter=@cryptoduels/shared` | Sube `.turbo/logs/` como artifact si falla |
| `type-check.yml` | `pnpm exec turbo run type-check --filter=!./contracts` | `contracts` excluido: su type-check importa `generated/artifacts/**` (gitignored) y vive en contracts-tests tras el compile |
| `contracts-tests.yml` | `pnpm exec turbo run test --filter=./contracts` y `... type-check --filter=./contracts` | Tras `compile`; turbo respeta `^build` |
| `e2e.yml` | `pnpm turbo build --filter=web...` | `web...` construye shared primero |
| `bdd.yml`, `bdd-mutation.yml` | `pnpm turbo build --filter=worker...` | Idem para worker |
| `web-smoke.yml` | `pnpm turbo build --filter=@cryptoduels/shared` y `--filter=web...` | Un `next build` pelado falla sin shared en `dist/` |

**Regla que se repite**: en CI se usa `--filter=<pkg>...` (con puntos suspensivos) para que `dependsOn: ["^build"]` construya `packages/shared` antes. Un `pnpm --filter web build` directo se salta el grafo y falla.

```yaml
# .github/workflows/ci.yml — PLANTILLA, no existe hoy. Solo para cuando se adopte --affected.
name: CI
on:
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
          fetch-depth: 0  # obligatorio para --affected

      - uses: pnpm/action-setup@v4
        # Sin `version:` — se resuelve de `packageManager` en package.json

      - uses: actions/setup-node@v4
        with:
          node-version-file: 'package.json'   # 24.x
          cache: 'pnpm'

      - run: pnpm install --frozen-lockfile
      - run: pnpm turbo run build --affected
      - run: pnpm turbo run test --affected
```

Los workflows reales fijan el pnpm con un step previo que compara `pnpm --version` contra el pin de `packageManager` y aborta si no coincide (nunca confian en el default del runner).

**Why `fetch-depth: 0`**: `--affected` needs full git history to compare branches. Shallow clones break change detection.

## 13. Novedades 2.9 aplicables a CryptoDuels

> **Lazy-load**: para ejemplos completos lee `references/turbo-2-9-features.md`. Aqui solo enumeracion para decidir cuando es relevante.

## 14. Novedades 2.10.x aplicables a CryptoDuels

> Actualizado: 2026-11-18. Repo pin `^2.11.10`; latest stable upstream **2.11.13**. Sin breaking changes en la serie 2.11.x. Novedades de 2.11.11→2.11.13 en §14.12.

### 14.12 v2.11.11 → v2.11.13 (Nov 2026) — lo que entra con el pin actual

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.12.1 | **`turbo trace` experimental** (2.11.12) — traza dependencias de tests (vitest) y glob imports del task graph; desde 2.11.13 el directorio de grafos respeta `cacheMaxAge`/`cacheMaxSize` | [#14992](https://github.com/vercel/turborepo/pull/14992), [#15051](https://github.com/vercel/turborepo/pull/15051) | Sirve para ver **por que** `--filter=web...` re-ejecuta shared (traza hasta los imports de tests vitest y los glob imports). Experimental: no meterlo en CI ni en scripts del repo. Fixes de trazado de vitest/globs entraron en canary 2.11.14 (no usar) |
| 14.12.2 | Soporte de lockfile **pnpm v13** | [#15042](https://github.com/vercel/turborepo/pull/15042) | Repo en pnpm 12.5.1: solo importa al migrar |
| 14.12.3 | Root deps JS **acotadas** a tasks JS y del root (dos global hashes) | [#15053](https://github.com/vercel/turborepo/pull/15053) | Ver §5: bump de un devDependency raiz invalida todas las tasks JS y `--affected` las selecciona todas |
| 14.12.4 | Affected: `globalDependencies` antes del mapeo, lockfile por task, `.gitattributes` raiz = todas las tasks, renames staged | [#15007](https://github.com/vercel/turborepo/pull/15007), [#14963](https://github.com/vercel/turborepo/pull/14963), [#15010](https://github.com/vercel/turborepo/pull/15010), [#14855](https://github.com/vercel/turborepo/pull/14855) | Ver §8. Importante aqui: el `.gitattributes` raiz normaliza `eol=lf` en `.mjs/.json/.yaml/.sh` |
| 14.12.5 | Hashing de inputs mas robusto: renames staged, `tracked outputs` como inputs, symlinks dentro del repo, patch contents (Bun), permisos ejecutables tras future flag | [#14855](https://github.com/vercel/turborepo/pull/14855), [#14831](https://github.com/vercel/turborepo/pull/14831), [#14825](https://github.com/vercel/turborepo/pull/14825) | Menos falsos cache hits/misses en un arbol con scripts ejecutables (`scripts/hooks/*.sh`, `scripts/*.mjs`) |
| 14.12.6 | Cache remote: se mantienen las **lecturas** con token read-only o upload prohibido; restauracion sin nombres temporales; manifiesto escrito antes de retornar | [#14797](https://github.com/vercel/turborepo/pull/14797), [#14898](https://github.com/vercel/turborepo/pull/14898), [#14872](https://github.com/vercel/turborepo/pull/14872) | Si algun dia se configura `TURBO_TOKEN` de solo lectura en CI, los hits siguen funcionando |
| 14.12.7 | `turbo setup` ya no exige `.turbo/` en `.gitignore` | [#14822](https://github.com/vercel/turborepo/pull/14822) | El repo lo mantiene igualmente (§5) |
| 14.12.8 | `turbo query` expone **hash** y **log file** de cada task | [#14995](https://github.com/vercel/turborepo/pull/14995), [#14996](https://github.com/vercel/turborepo/pull/14996) | Debug de cache sin `--dry=json` completo: el hash de `worker#build` es consultable |
| 14.12.9 | **Superficie para agentes** (2.11.12): `turborepo@add` skill (Agent Skills de Turborepo) + reposicionamiento "build system for coding agents" con `turbo docs` y `turbo query --schema` | [PR #15014](https://github.com/vercel/turborepo/pull/15014), [releases](https://github.com/vercel/turborepo/releases), [turborepo.dev](https://turborepo.dev/) | Comandos de consulta, no de build: el pipeline (§3) no cambia. Ver §13.10 |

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

> **Highlight 2.11.x**: Los fixes de **2.11.3–2.11.6** son colectivamente el upgrade mas relevante — mejoran la deteccion de `--affected` desde multiples angulos (root deps, negated deps, hash stabilization, input normalization). `^2.11.10` (pin del repo) ya incluye todos estos fixes por semver, mas los de 2.11.11–2.11.13 (§14.12).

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

> **Highlight v2.10.13**: La mayoria son **performance interna** (binary search, compiled matchers, dense membership, batch queries). CryptoDuels se beneficia automaticamente. El fix de task metadata (§14.6.2) es el unico cambio observable directamente. **`^2.11.10` (pin actual) es el minimo recomendado para CryptoDuels.**

## 15. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|-------------|---------|-----|
| Barrel imports from `packages/shared` | Loads entire package, breaks tree-shaking | Import from specific source file |
| Missing `dependsOn: ["^build"]` in app tasks | Shared package not built before app | Always declare upstream deps |
| `"cache": true` on `dev` tasks | Dev server cached, never re-runs | `"cache": false, "persistent": true` |
| No `--filter` in the worker image build | `turbo build --filter worker` sin filtro compila contracts y web dentro de la imagen | `--filter worker` (lo que hace el Dockerfile) |
| `pnpm --filter worker build` en el Dockerfile | `@cryptoduels/shared` exporta `./dist/*`: 38 imports sin resolver | `pnpm turbo build --filter worker` (respeta `^build`) |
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
| 3.0 migration guide (deprecations, global.inputs, daemon removal) | https://turborepo.dev/docs/reference/command-line-reference |
| Turborepo official docs (dominio canonico) | https://turborepo.dev/docs |
| Caching + worktree cache sharing | https://turborepo.dev/docs/crafting-your-repository/caching |
| Releases (fuente de verdad de versiones) | https://github.com/vercel/turborepo/releases |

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
| 13.10 | Superficie para agentes: `turbo docs`, `turbo query --schema`, Agent Skills | Consulta de doc/schema sin salir del terminal; `turborepo@add` skill (2.11.12, [PR #15014](https://github.com/vercel/turborepo/pull/15014)) añade las Agent Skills de Turborepo al workspace del agente. Útil al debuggear `--affected`/cache (§5, §8) o validar `turbo.json` contra el schema del grafo. No cambia el pipeline. Fuentes: [turborepo.dev](https://turborepo.dev/), [reference/docs](https://turborepo.dev/docs/reference/docs), [reference/query](https://turborepo.dev/docs/reference/query) |

**Highlight Batch 2026**: Turbo 2.0+ ya incluye TS flags en el cache key (68-74% reduccion en builds incrementales) — esto NO requiere config nueva, viene activo por defecto.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/14-novedades-2-10-x-aplicables-a-cryptod.md`](references/14-novedades-2-10-x-aplicables-a-cryptod.md): 14. Novedades 2.10.x detalladas, 15. Anti-Patterns, 16. Reference Map.
