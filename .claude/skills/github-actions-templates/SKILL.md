---
name: github-actions-templates
description: >-
  Create production-ready GitHub Actions workflows for automated testing, building, and deploying
  applications. Use when setting up CI/CD with GitHub Actions, automating development workflows,
  or creating reusable workflow templates.
trigger: "cuando configures CI/CD con GitHub Actions, automatices workflows, o crees templates"
scope: shared
auto_invoke:
  - "crear workflows GitHub Actions"
  - "configurar CI/CD automatizado"
  - "crear workflow templates reutilizables"
  - "automatizar testing/build/deploy"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# GitHub Actions Templates

Production-ready GitHub Actions workflow patterns para el monorepo CryptoDuels (pnpm 9.15 + Turborepo + Vitest 4.1 + Hardhat 3 + Vercel + Railway).

> Verificado: 2026-05-01. Latest: checkout@v6, setup-node@v6, upload-artifact@v7, cache@v5. Runner: ubuntu-latest = Ubuntu 24.04 (v2.332.0). Node 20 EOL abril 2026; runners default Node 24 desde 2026-06-02. **Apr 2026**: OIDC custom properties GA, service container entrypoint/command override, workflows limited a 50 reruns, Copilot Code Review consume Actions minutes desde Jun 1 2026. **Q1 2026**: 1 vCPU `ubuntu-slim` runner GA, runner pricing reducido hasta -39%.

## Estado actual del proyecto: CI DESACTIVADO

GitHub Actions está **intencionalmente desactivado** en CryptoDuels (PR #205, May 2026):

```
.github/
├── dependabot.yml                       # Activo (auto-PRs de deps)
└── workflows/
    └── type-check.yml.disabled          # DESACTIVADO (renamed)
```

**Por qué desactivado**:
1. Pre-revenue, free tier (2,000 min/mes) demasiado ajustado para monorepo con contracts + worker + web
2. Local quality gates ya cubren la superficie: `pnpm -w turbo run type-check`, vitest, hardhat test, pre-commit/pre-push hooks (`.claude/hooks/`)
3. Equipo 1-dev + AI — el AI valida pre-commit antes de push
4. **Vercel native checks** ya hacen lint/typecheck en build de `apps/web` (paralelo a deploy) — duplicar en GH Actions sería desperdicio

**Cómo se reactiva** (cuando llegue revenue o crezca el equipo):

```bash
git mv .github/workflows/type-check.yml.disabled .github/workflows/type-check.yml
# Verificar versiones de pnpm/Node, regenerar SHA pins, validar branch protection
```

GitHub Actions solo carga archivos `.yml`/`.yaml` bajo `.github/workflows/`. Renombrar con `.disabled` preserva contenido para reactivación, sin que el runner lo ejecute.

**Decisión persistida**: `project_ci_postponed.md` (memory) + comentario completo en el archivo `.disabled`.

> Antes de reactivar, leer `references/free-tier-optimization.md` (estimación de minutes y patrones de ahorro) y `references/security-hardening.md` (checklist pre-reactivación).

## Workflow del proyecto (preservado en `.disabled`)

El workflow desactivado sirve como **template canónico** del proyecto. Patrones aplicados:

```yaml
name: Type Check

on:
  pull_request:
    branches: [main]

# Cancela runs viejas cuando hay nuevo push (ahorra minutes)
concurrency:
  group: type-check-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

# Least privilege — explícito a nivel workflow
permissions:
  contents: read

jobs:
  type-check:
    name: Type-check (worker + web + shared)
    runs-on: ubuntu-latest
    timeout-minutes: 10

    steps:
      # SHA pinning + comment de versión humana (OpenSSF Scorecard)
      - name: Checkout
        uses: actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5 # v4.3.1

      - name: Setup pnpm
        uses: pnpm/action-setup@a15d269cd4658e1107c09f1fabf4cbd7bd1f308a # v4.4.0
        with:
          version: 9.15.0   # Match `packageManager` en root package.json

      - name: Setup Node.js
        uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
        with:
          node-version: '22'   # LTS, alineado con dev local
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile   # Default en CI, explícito por claridad

      - name: Type-check apps/worker (strict)
        working-directory: apps/worker
        run: pnpm exec tsc --noEmit

      - name: Type-check apps/web (strict)
        working-directory: apps/web
        run: pnpm exec tsc --noEmit

      - name: Type-check packages/shared (strict)
        run: pnpm --filter @cryptoduels/shared run type-check
```

**Patrones clave del proyecto**:
1. SHA pinning con comentario de versión semver
2. `concurrency` + `cancel-in-progress` (ahorra minutes en pushes seguidos)
3. `permissions: contents: read` explícito (least privilege)
4. `timeout-minutes` por job (nunca jobs infinitos)
5. pnpm 9.15.0 con cache nativo de `actions/setup-node@v4+`
6. Node 22 LTS (no 20 EOL, no 24 todavía hasta cuajar)
7. `--frozen-lockfile` explícito (default en CI pero claridad ante todo)
8. `working-directory` por job en lugar de prefix `cd ...` en `run`

## Templates por tipo de workflow

### CI completo (cuando reactivemos)

Workflow planificado post-reactivación que cubre el GAP de Vercel (que NO corre Vitest ni Hardhat tests):

```yaml
name: CI

on:
  pull_request:
    branches: [main]
    paths:
      - 'apps/**'
      - 'packages/**'
      - 'contracts/**'
      - 'pnpm-lock.yaml'
      - '.github/workflows/**'

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

permissions:
  contents: read

jobs:
  type-check:
    runs-on: ubuntu-slim   # 1 vCPU container — barato para tareas ligeras (Q1 2026)
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@<SHA> # v6
      - uses: pnpm/action-setup@<SHA> # v4
        with: { version: 9.15.0 }
      - uses: actions/setup-node@<SHA> # v6
        with: { node-version: '22', cache: 'pnpm' }
      - run: pnpm install --frozen-lockfile
      - run: pnpm exec turbo run type-check --filter=...[origin/main]   # Solo afectados

  lint:
    runs-on: ubuntu-slim
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@<SHA> # v6
      # ... setup pnpm + node ...
      - run: pnpm exec biome ci .   # Biome 2.4 — más rápido que ESLint+Prettier

  test-worker:
    runs-on: ubuntu-latest
    needs: [type-check, lint]
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@<SHA> # v6
      # ... setup ...
      - run: pnpm --filter @cryptoduels/worker test -- --run
        # Vitest 4.1 con pool:forks (configurado en vitest.config.ts)

  test-web:
    runs-on: ubuntu-latest
    needs: [type-check, lint]
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@<SHA> # v6
      # ... setup ...
      - run: pnpm --filter @cryptoduels/web test -- --run

  test-contracts:
    runs-on: ubuntu-latest
    needs: [type-check]
    timeout-minutes: 15
    if: |
      contains(github.event.pull_request.changed_files, 'contracts/') ||
      github.event_name == 'workflow_dispatch'
    steps:
      - uses: actions/checkout@<SHA> # v6
      # ... setup ...
      - run: cd contracts && pnpm exec hardhat compile
      - run: cd contracts && pnpm exec hardhat test   # Hardhat 3 + node:test
```

**Decisiones técnicas**:
- **`turbo run --filter=...[origin/main]`**: solo paquetes afectados → builds incrementales
- **`ubuntu-slim` para lint/typecheck**: 1 vCPU es suficiente, ahorra costo
- **`ubuntu-latest` para tests y compile**: necesitan más CPU/RAM
- **NO matrix Node**: solo soportamos Node 22 → matrix de 1 = no necesitas matrix
- **Tests de contracts solo cuando cambia `contracts/`**: ahorra ~4min/run
- **Biome `biome ci`**: modo CI con exit code apropiado (más rápido que `lint && format check`)

### Reusable workflow

Cuando hay múltiples workflows con el mismo setup, extrae a `workflow_call`:

```yaml
# .github/workflows/_setup-pnpm.yml
on:
  workflow_call:
    inputs:
      node-version:
        type: string
        default: '22'

jobs:
  setup:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<SHA> # v6
      - uses: pnpm/action-setup@<SHA> # v4
        with: { version: 9.15.0 }
      - uses: actions/setup-node@<SHA> # v6
        with:
          node-version: ${{ inputs.node-version }}
          cache: 'pnpm'
      - run: pnpm install --frozen-lockfile
```

Usar desde otro workflow:

```yaml
jobs:
  call-setup:
    uses: ./.github/workflows/_setup-pnpm.yml
```

**Cuándo usar reusable vs composite**:
- **Composite action** (`.github/actions/foo/action.yml`): pasos reutilizables dentro de un job. Comparten el runner.
- **Reusable workflow** (`workflow_call`): job(s) completos reutilizables. Cada call = runner nuevo.

CryptoDuels: como solo hay 1 workflow ahora, ninguno es necesario. Si crece a 3+, extraer setup a composite.

### Deploy (Vercel ya lo hace nativo)

**Hallazgo Batch 1 (preserver del refresh anterior)**: Vercel ya hace lint + typecheck + build de `apps/web` en su pipeline (paralelo a deploy preview/prod). NO duplicar en GH Actions.

```jsonc
// vercel.json — defaults son suficientes
{
  "buildCommand": "pnpm run build",
  // Next.js 16 corre tsc + Biome dentro de "next build"
}
```

**Cobertura por Vercel build**:
- TypeScript errors → bloquea deploy
- Biome errors → bloquea deploy
- Next.js build errors → bloquea deploy
- ❌ Vitest / Hardhat tests → Vercel NO los corre (gap real para CI futura)

Si por alguna razón se necesita deploy manual desde GH Actions (ej. organization sin Vercel Pro):

```yaml
- name: Deploy to Vercel
  env:
    VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
    VERCEL_PROJECT_ID: ${{ secrets.VERCEL_PROJECT_ID }}
  run: |
    pnpm exec vercel pull --yes --environment=production --token=${{ secrets.VERCEL_TOKEN }}
    pnpm exec vercel build --prod --token=${{ secrets.VERCEL_TOKEN }}
    pnpm exec vercel deploy --prebuilt --prod --token=${{ secrets.VERCEL_TOKEN }}
```

**Token-less Vercel deploy via OIDC**: feature request abierto en Vercel community (May 2026), no GA. Vercel emite `VERCEL_OIDC_TOKEN` en runtime para sus funciones — pero el deploy en sí desde GH Actions aún requiere `VERCEL_TOKEN` long-lived. Ver `references/security-hardening.md` para evolución.

### Railway deploy

Railway no soporta OIDC nativo todavía (May 2026). Para deploy desde CI:

```yaml
- name: Deploy worker to Railway
  env:
    RAILWAY_TOKEN: ${{ secrets.RAILWAY_TOKEN }}
  run: |
    npm install -g @railway/cli   # No hay action oficial estable
    railway up --service worker --detach
```

**Recomendado**: usar deploy automático de Railway via branch tracking (push a `main` → auto deploy del worker). Cero tokens en GH Actions.

## Action versions reference (May 2026)

| Action | Latest | Runtime | Notas |
|--------|--------|---------|-------|
| `actions/checkout` | **@v6** | Node 24 | v5 fue Node 24 inicial; v6 estable |
| `actions/setup-node` | **@v6** | Node 24 | Auto-cache npm/yarn/pnpm si `packageManager` en package.json. `always-auth` eliminado. **Importante**: pnpm 6.10+ soportado |
| `pnpm/action-setup` | **@v4** | — | Requerido aparte de setup-node@v6 (setup-node detecta pnpm pero no lo instala) |
| `actions/upload-artifact` | **@v7** | Node 24 | `archive: false` para upload sin zip (necesita download-artifact@v8) |
| `actions/download-artifact` | **@v8** | Node 24 | Requerido si upload-artifact@v7 con `archive: false` |
| `actions/cache` | **@v5** | Node 24 | Backend cache v2. Limite 10GB/repo |

v5+ requiere Actions Runner 2.327.1+. GitHub-hosted runners ya lo tienen (v2.332.0). Self-hosted requiere v2.329.0+ desde 2026-03-16.

### Runner images (May 2026)

| Label | OS | Cuándo usar |
|-------|-----|------|
| `ubuntu-latest` | Ubuntu 24.04 | Default — tests, builds, compile |
| `ubuntu-22.04` | Ubuntu 22.04 | Solo si necesitas reproducir bug viejo |
| `ubuntu-slim` | Container 1 vCPU, 15min max | **Lint, typecheck, validación YAML** (Q1 2026 GA) |
| `macos-26` | Apple Silicon arm64 | NO usar (10x precio Linux) |

### Node.js timeline crítico

| Fecha | Evento |
|-------|--------|
| Ahora | Runner soporta Node 20 y 24, default = Node 20 |
| **2026-06-02** | Runners default a **Node 24**. Opt-out: `ACTIONS_ALLOW_USE_UNSECURE_NODE_VERSION=true` |
| Otoño 2026 | Node 20 eliminado completamente |

Para CryptoDuels: usar Node 22 LTS hasta que Node 24 madure en producción local. Las actions v4 internamente usan Node 20; v5+/v6+ usan Node 24 nativo.

> Nota: Node 24 no soporta macOS 13.4- ni ARM32 self-hosted runners.

## Apr 2026 changelog highlights

Cambios recientes relevantes:

| Cambio | Fecha | Impacto CryptoDuels |
|---|---|---|
| **OIDC custom properties GA** | Apr 2026 | Trust policies más granulares para Vercel/Railway/AWS |
| **Service container entrypoint/command override** | Apr 2026 | Útil si añadimos Postgres/Redis como service container en CI |
| **50 reruns/workflow límite** | Apr 2026 | Refactoriza flaky tests antes de retry-loop |
| **GitHub App tokens nuevo formato** | Apr 27 — mid-May 2026 | Backward compatible — sin acción requerida |
| **Copilot Code Review consume minutes** | Jun 1 2026 | Si usamos Copilot Code Review, contar minutes en plan |
| **Reduced runner pricing** | Jan 2026 | Hasta -39% en algunos runners |

## Best practices (resumen)

| Práctica | Razón |
|----------|-------|
| SHA pin third-party actions | Tags son mutables — SHA es inmutable. Ver `references/security-hardening.md` |
| `concurrency: cancel-in-progress` | Ahorra minutes en pushes seguidos a la misma PR |
| `permissions: contents: read` (default) | Least privilege — escalada explícita por job |
| `timeout-minutes` en cada job | Evita jobs zombies que consumen minutes |
| `paths:` filter en triggers | Cambios en docs no consumen minutes |
| `pnpm install --frozen-lockfile` | Determinismo (default en CI pero explícito) |
| `cache: 'pnpm'` en setup-node | Cache automático de `~/.pnpm-store` |
| `turbo run --filter=...[origin/main]` | Solo paquetes afectados — builds incrementales |
| `if: ${{ !cancelled() }}` para upload artifacts | Sube reportes incluso si tests fallan |
| Solo `chromium` en Playwright CI | Ahorra ~3min vs todos los browsers |
| Dependabot para `github-actions` ecosystem | Bumps automáticos de SHAs |

## Anti-patterns

| DON'T | DO |
|-------|-----|
| `@latest` o `@master` en actions | SHA pin con comentario `# v6` |
| `npm ci` o `npm install` en CI | `pnpm install --frozen-lockfile` (CryptoDuels usa pnpm 9.15) |
| Tests sin local chain | Hardhat in-memory network (no fork mainnet en CI por costo RPC) |
| Workflow monolítico | Jobs separados con `needs:` para paralelización |
| Secrets hardcodeados | `${{ secrets.NAME }}` con least privilege |
| Sin `permissions:` declarado | Siempre declarar `permissions:` (default `contents: read`) |
| Sin `concurrency:` en PR workflows | Siempre `cancel-in-progress: true` para PRs |
| `pull_request_target` con checkout PR head | NUNCA — ejecuta código de fork con secrets (vuln crítica) |
| Matrix Node `[20, 22, 24]` cuando solo soportas 22 | Matrix de 1 = sin matrix |
| `runs-on: macos-*` para tasks que corren en Linux | macOS = 10x precio Linux |
| Duplicar lint/typecheck que Vercel ya hace | Solo cubrir el gap (worker + contracts) |

## References

| Documento | Cuándo leer |
|---|---|
| `references/security-hardening.md` | Antes de reactivar CI o tocar workflow seguridad — SHA pinning, OIDC, Vercel/Railway federation, zizmor, 2026 roadmap, checklist pre-reactivación |
| `references/free-tier-optimization.md` | Cuando planifiques reactivación — pricing, ubuntu-slim, paths-ignore, concurrency, Turborepo --filter, estimaciones de minutes, Vercel native checks |

## Related skills

| Necesidad | Skill |
|---|---|
| Gestión de secrets en CI (GitHub Secrets, Vercel) | `secrets-management` |
| Estrategias de deploy (canary, rollback, preview) | `deployment-strategies` |
| Performance tests en CI (k6, Lighthouse CI) | `performance-load-testing` |
| Vulnerability scanning en CI (TruffleHog, OWASP) | `vulnerability-scanner` |
| Monorepo Turborepo — `turbo run --filter` en CI | `turborepo-monorepo` |
| Deploy de contratos (Hardhat test en CI) | `deploy-ronin`, `solidity-testing` |
| Vercel deployment patterns | `deploy-to-vercel` |
| Railway deployment del worker | `railway-general-knowledge` |
