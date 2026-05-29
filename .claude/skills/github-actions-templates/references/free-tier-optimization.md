# Free-Tier Optimization — GitHub Actions

> CryptoDuels está en pre-revenue. CI desactivado por ahora. Esta referencia
> existe para diseñar el plan de reactivación con consumo mínimo de minutes.

## Contexto

**Free tier GitHub Actions** (private repos): **2,000 minutes/mes**.
**CryptoDuels monorepo**: contracts (Hardhat) + apps/worker (Vitest) + apps/web (Next.js + Vitest) + packages/shared.

**Por qué se desactivó CI** (decision recordada en `project_ci_postponed.md`, PR #205):
1. Pre-revenue — minutes son caros relativos al stage
2. Local quality gates ya cubren la misma superficie (turbo run type-check, vitest, hardhat test, pre-commit/pre-push hooks)
3. Equipo de 1 dev + AI — el AI ya hace local validation pre-commit
4. Vercel hace lint/typecheck en su build (paralelo a deploy)

**Cuándo reactivar**: post-revenue O cuando el equipo crezca a 2+ devs.

## Pricing (Jan 2026 update)

GitHub redujo precios de runners hasta **-39%** en Jan 2026:

| Runner | Minutes incluidos (Free) | Cost extra ($/min) |
|---|---|---|
| Linux 2-core (default) | 2,000 | $0.008 |
| Linux 4-core | — | $0.016 |
| Windows 2-core | — | $0.016 (multiplier 2x sobre Linux) |
| macOS 3-core | — | $0.08 (multiplier 10x) |

**Para CryptoDuels**: NUNCA usar Windows o macOS. Todo en `ubuntu-latest`.

## ubuntu-slim runner (GA Q1 2026)

Nuevo runner **container-based, 1 vCPU, 15min max**. Ideal para tareas ligeras:

```yaml
runs-on: ubuntu-slim
```

**Cuándo usar**:
- Lint (Biome corre en < 30s)
- Type-check (tsc --noEmit en < 1min cuando warm cache)
- Bash/yaml validation

**Cuándo NO usar**:
- Tests con Vitest (necesita > 1 vCPU para paralelización)
- Build Next.js (RAM y CPU intensivo)
- Hardhat compile + test

Ahorro estimado: **75% del costo** por job (ubuntu-slim = 25% del precio de un Linux 2-core normal, GA desde ene 22 2026). Especificaciones: 1 vCPU, 5 GB RAM, max 15 min/job.

## Estrategias para minimizar minutos

### 1. `paths-ignore` y `paths` filter

Solo trigger en cambios relevantes:

```yaml
on:
  pull_request:
    branches: [main]
    paths:
      - 'apps/**'
      - 'packages/**'
      - 'contracts/**'
      - 'pnpm-lock.yaml'
      - '.github/workflows/**'
    paths-ignore:
      - '**.md'
      - 'docs/**'
      - '.vscode/**'
```

Cambios en docs no consumen minutes.

### 2. `concurrency:` con cancel

Cancelar runs viejas cuando hay nuevo push (ya aplicado en workflow `.disabled`):

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

Si el dev push 3 commits seguidos, solo el último corre — ahorra 2x minutes.

### 3. Jobs paralelos con `needs:` mínimo

```yaml
jobs:
  lint: { ... }       # ~30s
  typecheck: { ... }  # ~90s — NO needs:lint
  test:
    needs: lint       # Solo si lint pasó (test es caro)
```

Lint y typecheck en paralelo ahorra ~90s por run.

### 4. Cache agresivo

```yaml
- uses: actions/setup-node@v6
  with:
    node-version: '22'
    cache: 'pnpm'      # Auto-cache de ~/.pnpm-store

- uses: actions/cache@v5
  with:
    path: |
      .next/cache
      node_modules/.cache
    key: nextjs-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}-${{ hashFiles('apps/web/**.[jt]s', 'apps/web/**.[jt]sx') }}
    restore-keys: |
      nextjs-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}-
```

Cache de Next.js + node_modules reduce builds de 4min a ~90s en cache hit.

### 5. Turborepo `--filter` por path afectado

Solo correr tasks de paquetes que cambiaron:

```yaml
- run: pnpm exec turbo run type-check --filter=...[origin/main]
```

`...[origin/main]` = "todos los paquetes afectados desde main". Si solo cambia `apps/web`, no se ejecuta type-check de `apps/worker`.

Combinado con caching de Turbo (remote cache opcional via Vercel) → builds incrementales casi gratis.

### 6. Matrix solo cuando aporta valor

NO uses matrix `node: [18, 20, 22]` salvo que tengas razón. CryptoDuels solo soporta Node 22 LTS → matrix de 1 = no necesitas matrix.

### 7. Skip workflow con commit message

```yaml
on:
  pull_request:
    branches: [main]

jobs:
  lint:
    if: "!contains(github.event.head_commit.message, '[skip ci]')"
```

Permite docs-only commits con `[skip ci]` (aunque `paths-ignore` es preferible).

## Vercel native checks como alternativa

**Hallazgo Batch 1**: Vercel ya hace lint y typecheck durante el build (paralelo a deploy).

```jsonc
// vercel.json (implicit defaults)
{
  "buildCommand": "pnpm run build",
  // Next.js corre tsc + eslint/biome dentro de "next build"
}
```

**Cobertura por Vercel build**:
- ✅ TypeScript errors (block deploy)
- ✅ ESLint/Biome errors (block deploy)
- ✅ Next.js build errors (block deploy)
- ❌ Vitest unit tests (Vercel NO corre tests)
- ❌ Hardhat tests (Vercel NO toca contratos)
- ❌ Worker build (apps/worker se deploya en Railway, no Vercel)

**Para CryptoDuels**: Vercel cubre apps/web. El gap real es:
- apps/worker (Railway no hace pre-deploy checks por defecto)
- contracts (sin CI = solo local + manual deploy)

**Plan futuro post-revenue**: workflow mínimo enfocado en el gap, NO duplicar lo que Vercel ya hace.

```yaml
# Hipotético workflow post-revenue (~5 min/run)
jobs:
  worker-test:
    # Vitest en apps/worker — Vercel no lo corre
    runs-on: ubuntu-slim
  contracts-test:
    # Hardhat test en contracts/ — solo si .sol cambió
    runs-on: ubuntu-latest
    if: contains(github.event.pull_request.changed_files, 'contracts/')
```

## Estimación de minutes (post-reactivación)

Asumiendo workflow optimizado para CryptoDuels:

| Job | Tiempo | Frecuencia |
|---|---|---|
| Type-check (3 workspaces) | ~3min | Cada PR |
| Vitest worker | ~2min | Cada PR (cuando worker/* cambia) |
| Vitest web | ~3min | Cada PR (cuando web/* cambia) |
| Hardhat test | ~4min | Cada PR (cuando contracts/* cambia) |

**Promedio**: ~8-10min por PR. Con 50 PRs/mes → ~500min/mes (25% del free tier). Holgura suficiente para reruns y manual triggers.

**Sin optimización**: ~25min/PR → 1,250min/mes (62% del tier) → riesgo de límite.

## Migración Vercel Remote Cache (Turborepo)

Si reactivamos CI con Turborepo, configurar remote cache:

```bash
pnpm exec turbo login
pnpm exec turbo link
```

Resultado: builds que ya corrieron en máquina local (o en deploy de Vercel) se reusan en CI → 0 minutes consumidos para esos packages.

**Coste**: Remote cache gratis hasta 5GB en Vercel (Hobby plan). CryptoDuels cabe holgadamente.

## Métricas a monitorear post-reactivación

- **Average run time** por workflow (target < 10min)
- **Cache hit rate** de actions/cache (target > 80%)
- **Cancelled runs** por concurrency (target > 30% — significa que el cancel funciona)
- **Minutes consumidos/mes** (target < 50% del tier)

`gh api /repos/{owner}/{repo}/actions/cache/usage` — revisa uso de cache.
`gh api /repos/{owner}/{repo}/actions/runs --jq '.workflow_runs | length'` — runs por mes.

## Triggers para reactivar CI

Reactiva cuando ocurra cualquiera de:

1. Revenue > $X/mes que justifique los costos
2. Equipo crece a 2+ devs (no podemos confiar en pre-commit local 100%)
3. Frecuencia de bugs en producción > tolerancia (señal de que pre-commit no captura)
4. Onboarding de auditor externo (necesita CI público para confianza)
5. Competidor encuentra exploit que CI hubiera detectado
