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

> Verificado: 2026-05-29. Latest: checkout@v6 (v6.0.2), setup-node@v6 (v6.4.0), pnpm/action-setup@v6, upload-artifact@v7 (v7.0.1), download-artifact@v5, cache@v5. Runner: ubuntu-latest = Ubuntu 24.04 (v2.332.0). Node 20 EOL 2026-04-30; siempre usar `setup-node` explícito. **Jun 2 / Jun 16 2026**: runners internos default a Node 24 (advertencia Jun 2 en actions; rollout oficial Jun 16 changelog — usar el explícito igualmente). **Sep 16 2026**: Node 20 eliminado completamente de runners. **`setup-node@v6.0.0`**: breaking — auto-caching limitado solo a npm; pnpm sigue requiriendo `pnpm/action-setup` separado (relevante para CryptoDuels). **May 2026**: Mini Shai-Hulud Wave 4 (TeamPCP, CVE-2026-45321, CVSS 9.6) — primer worm que produce SLSA Build Level 3 válido vía secuestro de pipeline. `npm audit signatures` ya NO garantiza seguridad. **May 2026**: concurrency groups soportan hasta 100 runs en cola (`queue: max`). **Apr 2026**: OIDC custom properties GA, custom runner images GA, service container override, 50 reruns/workflow. **Ene 2026**: `ubuntu-slim` GA (1 vCPU, 5 GB RAM, 25% costo Linux normal, max 15 min/job), runner pricing -39%. **Roadmap H2 2026**: workflow lockfile (deps section), native egress firewall L7, scoped secrets, workflow execution protections, Actions Data Stream (S3/Azure).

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
        uses: actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd # v6.0.2

      - name: Setup pnpm
        uses: pnpm/action-setup@8912a9102ac27614460f54aedde9e1e7f9aec20d # v6.0.5
        with:
          version: 9.15.0   # Match `packageManager` en root package.json

      - name: Setup Node.js
        uses: actions/setup-node@<SHA> # v6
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

## Mini Shai-Hulud Wave 4 — Lección mayo 2026

**CVE-2026-45321 (CVSS 9.6)** — TeamPCP comprometió TanStack, Mistral AI, Guardrails AI y 170+ paquetes npm/PyPI en 48h.

**Cadena de ataque** (3 fases encadenadas):
1. `pull_request_target` + orphaned commit en fork → "Pwn Request" con checkout de código no confiable
2. Cache poisoning de GitHub Actions runner
3. Extracción de OIDC token de memoria del runner → publicación de paquetes con **SLSA Build Level 3 válido**

**Por qué es histórico**: primer worm que bypassea provenance attestations. Sigstore verificó el build correctamente porque el step malicioso formaba parte del pipeline legítimo. `npm audit signatures` retorna válido — el artefacto es criptográficamente correcto pero malicioso.

**Lección operativa**:
- `npm audit signatures` = necesario pero NO suficiente
- Combinar con: version cooldown 7-14 días + behavioral analysis + hash verification de deps críticas
- SHA pinning protege el runner, NO protege si el runtime de la action exfiltra tu OIDC token
- Ver `references/supply-chain-2026.md` para detalle completo + mitigaciones

**Impacto en CryptoDuels** (cuando reactivemos CI):
- Añadir `pinact --min-age 14` al checklist pre-reactivación (subir de 7 a 14 días post-Wave 4)
- NO usar `pull_request_target` — reforzado (antes era "no necesario", ahora es "vector crítico conocido")
- Revisar que Dependabot bump de actions/pnpm pase cooldown antes de merge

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

Cuando hay 3+ workflows con el mismo setup, extrae a `workflow_call` (`.github/workflows/_setup-pnpm.yml`). Un caller invoca con `uses: ./.github/workflows/_setup-pnpm.yml`.

**Composite action** vs **Reusable workflow**: composite comparte el runner (ideal para DRY dentro de un job); reusable crea un runner nuevo por call (ideal para jobs completos reutilizables). Para CryptoDuels (1 workflow activo): ninguno necesario todavía. Si crece a 3+, extraer setup a composite.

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

### Slither + Aderyn (análisis estático de contratos en PR)

Workflow para static analysis de `contracts/` — gap que ni Vercel ni Railway cubren. Solo corre cuando `contracts/**` cambia.

```yaml
# .github/workflows/slither.yml
name: Contract Security Analysis
on:
  pull_request:
    branches: [main]
    paths: ['contracts/**', '.github/workflows/slither.yml']
concurrency:
  group: slither-${{ github.ref }}
  cancel-in-progress: true
permissions:
  contents: read
  security-events: write  # Sube SARIF a GitHub Security tab
jobs:
  slither:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@<SHA> # v6
      - uses: pnpm/action-setup@<SHA> # v4
        with: { version: 9.15.0 }
      - uses: actions/setup-node@<SHA> # v6
        with: { node-version: '22', cache: 'pnpm' }
      - run: pnpm install --frozen-lockfile
      - run: pnpm exec hardhat compile
        working-directory: contracts
      - uses: crytic/slither-action@<SHA>
        with:
          target: contracts/
          slither-args: '--hardhat-ignore-compile --json slither-output.json'
          fail-on: high  # Solo falla en high+, medium/low son advertencias
        continue-on-error: true
      - uses: github/codeql-action/upload-sarif@<SHA>
        with: { sarif_file: slither-output.json, category: slither }
```

**Notas**: `fail-on: high` — no bloquear en medium/low (ruido). Aderyn (Cyfrin) no tiene action oficial estable — correr via CLI. Cross-ref: skills `slither-analysis` + `aderyn-analysis` para config completa.

### Release semver (tags en main)

```yaml
# .github/workflows/release.yml
name: Release

on:
  push:
    branches: [main]

permissions:
  contents: write   # Para crear tags y GitHub Release

jobs:
  release:
    name: Semver tag + GitHub Release
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@<SHA> # v6
        with:
          fetch-depth: 0   # Historial completo para conventional commits
      - name: Create release
        uses: googleapis/release-please-action@<SHA>
        with:
          release-type: node
          package-name: cryptoduels
          # Detecta feat/fix/BREAKING CHANGE desde conventional commits
          # Genera CHANGELOG.md + bump semver automático
```

**Alternativa sin action**: `semantic-release` vía npm script — más control, más config. `release-please` es más simple y alineado con conventional commits.

### Dependabot — añadir github-actions ecosystem

El `.github/dependabot.yml` actual cubre `npm` (pnpm workspaces). Falta el bloque para actions:

```yaml
# AÑADIR al .github/dependabot.yml existente:
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"    # Diario es excesivo para actions — semanal suficiente
    open-pull-requests-limit: 5
    commit-message:
      prefix: "chore(deps-dev)"
      include: "scope"
    # Dependabot actualiza SHAs en pins automáticamente + comment de semver
    # Con cooldown de 7-14 días en review (post-Mini Shai-Hulud Wave 4)
```

**Importante**: el dependabot.yml actual usa `package-ecosystem: "npm"` con schedule `daily` para pnpm deps. El bloque `github-actions` debe ser `weekly` — las actions no requieren daily bumps y reducen ruido de PRs.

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

| Action | Latest | SHA canónico | Runtime | Notas |
|--------|--------|-------------|---------|-------|
| `actions/checkout` | **@v6** (v6.0.2) | `de0fac2e4500dabe0009e67214ff5f5447ce83dd` # v6.0.2 | Node 24 | `persist-credentials` usa `$RUNNER_TEMP` (requiere runner ≥ v2.329.0) |
| `actions/setup-node` | **@v6** (v6.4.0) | Obtener de [releases](https://github.com/actions/setup-node/releases) | Node 24 | v6.0.0 breaking: auto-cache solo npm. pnpm: usar `pnpm/action-setup` separado siempre. `always-auth` eliminado |
| `pnpm/action-setup` | **@v6** (v6.0.5) | `8912a9102ac27614460f54aedde9e1e7f9aec20d` # v6.0.5 | Node 24 | v6 añade soporte pnpm v11. Mantener `version: 9.15.0` (pinned por el proyecto) |
| `actions/upload-artifact` | **@v7** (v7.0.1) | Obtener de [releases](https://github.com/actions/upload-artifact/releases) | Node 24 | v7: direct upload sin zip (`archive: false`), ESM. Artifacts inmutables |
| `actions/download-artifact` | **@v5** | Obtener de [releases](https://github.com/actions/download-artifact/releases) | Node 24 | v5 corrige inconsistencia de paths en descarga por ID |
| `actions/cache` | **@v5** | Obtener de [releases](https://github.com/actions/cache/releases) | Node 24 | Backend cache v2. Límite 10 GB/repo |

v6 de actions/* requiere Actions Runner ≥ v2.327.1. GitHub-hosted runners ya lo tienen (v2.332.0). Self-hosted: verificar versión antes de actualizar.

### Runner images (May 2026)

| Label | OS | Cuándo usar |
|-------|-----|------|
| `ubuntu-latest` | Ubuntu 24.04 | Default — tests, builds, compile |
| `ubuntu-22.04` | Ubuntu 22.04 | Solo si necesitas reproducir bug viejo |
| `ubuntu-slim` | Container 1 vCPU, 5 GB RAM, 15min max | **Lint, typecheck, validación YAML** (GA ene 22 2026, 25% costo Linux normal) |
| `macos-26` | Apple Silicon arm64 | NO usar (10x precio Linux) |

### Node.js timeline crítico

| Fecha | Evento |
|-------|--------|
| **2026-04-30** | Node 20 llega a EOL |
| **2026-06-02** | Warnings en actions que usan Node 20; `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24=true` para forzar ahead-of-time |
| **2026-06-16** | Runners hacen default a **Node 24** para el runtime interno de las actions (changelog oficial). Opt-out temporal: `ACTIONS_ALLOW_USE_UNSECURE_NODE_VERSION=true` |
| **2026-09-16** | Node 20 eliminado completamente de runner images — opt-out deja de funcionar |

**Regla práctica**: SIEMPRE especificar `node-version` explícito vía `actions/setup-node` — independientemente del default del runner (cambió a Node 24 en Jun 16 2026, antes era Node 20). Para CryptoDuels: Node 22 LTS. Actions v6+ internamente usan Node 24.

> Nota: Node 24 no soporta macOS 13.4- ni ARM32 self-hosted runners.

## 2026 changelog highlights

Cambios recientes relevantes:

| Cambio | Fecha | Impacto CryptoDuels |
|---|---|---|
| **Node 24 default en runners** | Jun 16 2026 | Runners internos usan Node 24. Sep 16: Node 20 eliminado. Usar `setup-node` explícito siempre |
| **`setup-node@v6.0.0` breaking** | Oct 2025 | Auto-cache limitado a npm — pnpm sigue requiriendo `pnpm/action-setup` separado (CryptoDuels: sin cambios) |
| **`upload-artifact@v7`** | Feb 2026 | Direct upload sin zip (`archive: false`), migrado a ESM + Node 24 |
| **Concurrency `queue: max`** | May 7 2026 | Hasta 100 runs en cola por grupo. Incompatible con `cancel-in-progress: true`. Útil para deploys secuenciales |
| **Node 20 EOL** | Abr 30 2026 | EOL oficial — sin soporte de seguridad. Usar `setup-node` explícito |
| **OIDC custom properties GA** | Abr 2026 | Trust policies más granulares para Vercel/Railway/AWS |
| **Service container entrypoint/command override** | Abr 2026 | Útil si añadimos Postgres/Redis como service container en CI |
| **50 reruns/workflow límite** | Abr 2026 | Refactoriza flaky tests antes de retry-loop |
| **GitHub App tokens nuevo formato** | Abr 27 — mid-May 2026 | Backward compatible — sin acción requerida |
| **windows-latest → VS 2026** | Jun 8-15 2026 | Sin impacto CryptoDuels (no usamos Windows runners) |
| **macos-latest → macOS 26** | Jun 15 2026 (+30 días) | Sin impacto CryptoDuels (no usamos macOS runners) |
| **Reduced runner pricing** | Ene 2026 | Hasta -39% en algunos runners |

## Best practices (resumen)

| Práctica | Razón |
|----------|-------|
| SHA pin third-party actions | Tags son mutables — SHA es inmutable. Ver `references/security-hardening.md` |
| `concurrency: cancel-in-progress` | Ahorra minutes en pushes seguidos a la misma PR. Para deploys secuenciales: `queue: max` (hasta 100 en cola) |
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
| `references/supply-chain-2026.md` | Mini Shai-Hulud Wave 4 (CVE-2026-45321) — cadena de ataque completa, por qué `npm audit signatures` es insuficiente, defensas por capa, roadmap H2 2026 |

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
