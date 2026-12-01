# github-actions-templates — material de referencia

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
      - uses: actions/checkout@v7.0.1
      - uses: pnpm/setup@v3  # v3 auto-detects pnpm 12.5.1 from packageManager
      - uses: actions/setup-node@v7
        with: { node-version-file: 'package.json', cache: 'pnpm' }
      - run: pnpm install --frozen-lockfile
      - run: pnpm exec turbo run type-check --filter=...[origin/main]   # Solo afectados

  lint:
    runs-on: ubuntu-slim
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v7.0.1
      # ... setup pnpm + node ...
      - run: pnpm exec biome ci .   # Biome 2.4+ — más rápido que ESLint+Prettier

  test-worker:
    runs-on: ubuntu-latest
    needs: [type-check, lint]
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7.0.1
      # ... setup ...
      - run: pnpm --filter @cryptoduels/worker test -- --run
        # Vitest 4.1+ con pool:forks (configurado en vitest.config.ts)

  test-web:
    runs-on: ubuntu-latest
    needs: [type-check, lint]
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7.0.1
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
      - uses: actions/checkout@v7.0.1
      # ... setup ...
      - run: cd contracts && pnpm exec hardhat compile
      - run: cd contracts && pnpm exec hardhat test   # Hardhat 3 + node:test
```

**Decisiones técnicas**:
- **`turbo run --filter=...[origin/main]`**: solo paquetes afectados → builds incrementales
- **`ubuntu-slim` para lint/typecheck**: 1 vCPU es suficiente, ahorra costo
- **`ubuntu-latest` para tests y compile**: necesitan más CPU/RAM
- **NO matrix Node**: solo soportamos Node 24.x (package.json) → matrix de 1 = no necesitas matrix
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
      - uses: actions/checkout@v7.0.1
      - uses: pnpm/setup@v3  # v3 auto-detects pnpm 12.5.1 from packageManager
      - uses: actions/setup-node@v7
        with: { node-version-file: 'package.json', cache: 'pnpm' }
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
      - uses: actions/checkout@v7.0.1
        with:
          fetch-depth: 0   # Historial completo para conventional commits
      - name: Create release
        uses: googleapis/release-please-action@v3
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
    # NUEVO (Aug 2026): branch name customization
    pull-request-branch-name:
      separator: "-"       # "dependabot-gh-actions-checkout-v7"
      truncate: true       # Trunca a 100 chars
    # Dependabot actualiza SHAs en pins automáticamente + comment de semver
    # Cooldown 7-14 días post-Wave 4 (Jul 14)
```

**Importante**: el dependabot.yml actual usa `package-ecosystem: "npm"` con schedule `daily` para pnpm deps. El bloque `github-actions` debe ser `weekly` — las actions no requieren daily bumps y reducen ruido de PRs.

> Nota: el `.github/dependabot.yml` actual (Agosto 2026) tiene `open-pull-requests-limit: 15` para npm y usa `minor-and-patch` group. El bloqueo de `github-actions` debe mantener `interval: "weekly"` y `limit: 5`.

**Cooldown (Jul 2026)**: Dependabot introduce package cooldown por defecto — los bumps de dependencias pasan un periodo de espera automático antes de auto-merge. Alineado con cooldown de 14 días post-Mini Shai-Hulud Wave 4.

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

## Action versions reference (Oct 2026)

| Action | Latest | Runtime | Notas |
|--------|--------|---------|-------|
| `actions/checkout` | **@v7.0.1** | Node 24 | **BREAKING**: `pull_request_target` from forks BLOCKED BY DEFAULT. v7.0.1 bugfixes: unsafe PR check skip, ASCII whitespace trim, `--unset` escaping. [v7.0.1](https://github.com/actions/checkout/releases/tag/v7.0.1) |
| `actions/setup-node` | **@v7.0.0** | Node 24 (ESM) | ESM migration, `cache-primary-key`/`cache-matched-key` outputs, `NODE_AUTH_TOKEN` dummy removed. [v7.0.0](https://github.com/actions/setup-node/releases/tag/v7.0.0) |
| `pnpm/action-setup` | **DEPRECATED** | — | Successor: `pnpm/setup` (GA). `pnpm/action-setup@v6.0.10` es el último release del path legacy. [PR #282](https://github.com/pnpm/action-setup/pull/282). pnpm 11.19.0. Cache restore keys support. [v6.0.10](https://github.com/pnpm/action-setup/releases/tag/v6.0.10) |
| `pnpm/setup` | **@v3.0.0** | Node 24 | **BREAKING**: runid in cache key, auto-detect Node version files from `.nvmrc`/`.node-version`/`engines.node`/`packageManager`. [v3.0.0](https://github.com/pnpm/setup/releases/tag/v3.0.0) |
| `actions/upload-artifact` | **@v7.0.1** | Node 24 | Documentation updates (archive format consistency). [v7.0.1](https://github.com/actions/upload-artifact/releases/tag/v7.0.1) |
| `actions/download-artifact` | **@v8.0.1** | Node 24 | Companion de upload-artifact@v7, soporta `archive: false`. v8.0.1: CJK artifact names support. [v8.0.1](https://github.com/actions/download-artifact/releases/tag/v8.0.1) |
| `actions/cache` | **@v6.1.0** | Node 24 (ESM) | **NEW**: Read-only cache for untrusted triggers (`cache-private: true`). ESM migration en v6.0.0. [v6.1.0](https://github.com/actions/cache/releases/tag/v6.1.0) |
| `github/codeql-action` | **@v4.38.x** | Node 24 | CodeQL Bundle v2.27.1 (Sep 22). `tools` input via repo property `github-codeql-tools`. **BREAKING (2.26.3)**: `codeql.actions.security.SelfHostedQuery` module eliminado. [v4.37.9](https://github.com/github/codeql-action/releases/tag/v4.37.9) |
| `googleapis/release-please-action` | **@v5.0.0** | Node 24 | **BREAKING**: upgrade to Node 24. Migrar desde v3 → v5 actualizando pin. [v5.0.0](https://github.com/googleapis/release-please-action/releases/tag/v5.0.0) |

v7+ requiere Actions Runner 2.327.1+ (actions/cache v5+/v6 en self-hosted; hosted runners ya llevan v2.338.2, Latest 26-oct-2026 — [releases](https://github.com/actions/runner/releases)). Self-hosted requiere v2.327.1+. GHES 3.23 RC (19-nov-2026) exige runner min 2.337.0 self-hosted ([docs](https://docs.github.com/en/enterprise-server@3.23/admin/release-notes)).

**ESM migration**: setup-node@v7 y cache@v6 migran a ES modules internos — breaking para composite actions con `node` inline. Ver migration guides en cada release.

### Runner images (Oct 2026)

| Label | OS | Cuándo usar |
|-------|-----|------|
| `ubuntu-latest` | Ubuntu 26.04 (desde Nov 19) / 24.04 (pre-rollout) | Default — tests, builds, compile. **Rollout Oct 19 – Nov 19** |
| `ubuntu-24.04` | Ubuntu 24.04 | **Recomendado**: pin explícito para workflows que no toleren cambios toolchain. Ver sección CRITICAL SKILL.md. |
| `ubuntu-22.04` | Ubuntu 22.04 | Solo si necesitas reproducir bug viejo |
| `ubuntu-slim` | Container 1 vCPU, 15min max | **Lint, typecheck, validación YAML** (Q1 2026 GA). También migrará a Ubuntu 26.04 base. |
| `macos-26` | Apple Silicon arm64 | NO usar (10x precio Linux) |

### Node.js timeline crítico

| Fecha | Evento |
|-------|--------|
| **2026-06-02** | Runners default a **Node 24**. Opt-out: `ACTIONS_ALLOW_USE_UNSECURE_NODE_VERSION=true` |
| **2026-09-23** | **Node 20 removido del runner** (fin del legado) |
| Ahora | Runner corre acciones internas en Node 24 (rollback: `ACTIONS_RUNNER_FORCED_INTERNAL_NODE_VERSION=node20`); runner Latest v2.338.2, Docker 29.8.2 ([releases](https://github.com/actions/runner/releases)). CryptoDuels usa **Node 24.x** vía `node-version-file: 'package.json'` (`engines.node`). |
| **2026-12-08** | Hosted runners dejan soporte job execution **ARM32** ([fuente](https://github.blog/changelog/2026-11-12-actions-for-arm32-linux-windows-retirement/)) |

Para CryptoDuels: la versión de Node vive en `engines.node` de `package.json` (24.x) y el CI la lee con `node-version-file: 'package.json'`. Las actions v6+ usan Node 24 nativo (ESM).

> Nota: Node 24 no soporta macOS 13.4- ni ARM32 self-hosted runners.

## Oct 2026 changelog highlights

Cambios recientes relevantes:

| Cambio | Fecha | Impacto CryptoDuels |
|---|---|---|
| **Ubuntu 26.04 rollout** | Oct 19 – Nov 19 | `ubuntu-latest` migrará a Ubuntu 26.04 — ver sección CRITICAL en SKILL.md. Recomendar `ubuntu-24.04` pin hasta confirmar compatibilidad. [fuente](https://github.com/actions/runner-images/issues/14748) |
| **pnpm/setup@v3 BREAKING** | Sep 20 | runid en cache key, auto-detect Node version files — ver sección CRITICAL en SKILL.md. Migrar CI de v2 → v3 cuando se reactive. [v3.0.0](https://github.com/pnpm/setup/releases/tag/v3.0.0) |
| **release-please-action@v5 BREAKING** | Apr 22 | Node 24 upgrade — break de v3 a v5. Actualizar pin en release.yml cuando se use. [v5.0.0](https://github.com/googleapis/release-please-action/releases/tag/v5.0.0) |
| **codeql-action bundle v2.27.1** | Sep 22 | Latest bundle version — actualizar templates si se usa CodeQL. [fuente](https://github.com/github/codeql-action/releases/tag/codeql-bundle-v2.27.1) |
| **Secret scanning Lovable/Supabase** | Oct 5 | Nuevos detectores de secrets — no afecta CI directamente, pero good practice. [fuente](https://github.blog/changelog/2026-10-05-secret-scanning-adds-detectors-for-lovable-supabase-and-more) |
| **Stateless GitHub App tokens** | Oct 2 | `ghs_APPID_JWT` format — no aplica a CryptoDuels directamente. [fuente](https://github.blog/changelog/2026-10-02-stateless-github-app-installation-tokens-rolled-out) |
| **npm trusted publishing expire** | Oct 2 | Configs sin validar expiran — no aplica (pnpm). [fuente](https://github.blog/changelog/2026-10-02/) |
| **Copilot code review API** | Oct 2 | API support + default effort level — relevante para CI gate. [fuente](https://github.blog/changelog/2026-10-copilot-code-review-api/) |

---

## Aug 2026 changelog highlights

Cambios recientes relevantes:

| Cambio | Fecha | Impacto CryptoDuels |
|---|---|---|
| **codeql-action@v4.37.x / CodeQL 2.27.x** | 2026-09-22 | Bundle v2.27.1 (latest). Antes estaba en v2.26.4 (Sep 5). [v4.37.9](https://github.com/github/codeql-action/releases/tag/v4.37.9) |
| **download-artifact@v8.0.1** | 2026-09-05 | CJK artifact names support. Actualizar en tabla de versiones. [v8.0.1](https://github.com/actions/download-artifact/releases/tag/v8.0.1) |
| **`vulnerability-alerts: read` permission** | 2026-09-03 | Read-only Dependabot alerts. Nuevo patrón de permissions para workflows de seguridad. [fuente](https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/) |
| **New context properties** | 2026-09-03 | `job.workflow_ref`/`workflow_sha`/`workflow_repository`/`workflow_file_path` para reusable workflows. [fuente](https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/) |
| **Actions retention expansion** | 2026-10-01 | **DEADLINE**: checks/runs/statuses siguen retention de artifacts (default 90d). Configurar antes de Oct 1 si se necesita historial > 90d. [fuente](https://github.blog/changelog/2026-08-27-actions-retention-will-cover-checks-workflow-runs-and-statuses/) |
| **checkout@v7.0.1** | 2026-08-03 | Bugfixes: unsafe PR check skip, ASCII whitespace trim, `--unset` escaping. Successor de v6.1.0 |
| **pnpm/action-setup@v6.0.10** | 2026-08-03 | pnpm 11.19.0. Cache restore keys support. DEPRECATED — successor: `pnpm/setup`. |
| **CodeQL 2.26.3 — BREAKING + mejoras** | 2026-08-19 | `codeql.actions.security.SelfHostedQuery` eliminado (custom queries se rompen). Queries mejoradas: `actions/cache-poisoning` clasifica schedule, `actions/envvar-injection` sin falsos positivos con PR head labels, `merge_group` detection. [CodeQL 2.26.3](https://codeql.github.com/docs/codeql-overview/codeql-changelog/codeql-cli-2.26.3/) |
| **CodeQL Action v4.37.5 / CodeQL 2.26.2** | 2026-08-03 | `tools` input via repo property `github-codeql-tools`. Network error streaming fix. |
| **Self-repository syntax `$/`** | 2026-07-30 | Referenciar actions propios sin `./` ni checkout. Runner >= v2.336.0 |
| **npm publish-time malware scanning** | 2026-07-28 | Packages scanned before available (~5 min delay). `contentPolicy` + `DISCLOSURE` para dual-use |
| **GitHub Actions holds malicious workflows** | 2026-07-28 | Workflow runs held for approval if potentially malicious. Public repos only |
| **gh CLI v2.97.0 — 4 CRITICAL CVEs** | 2026-07-31 | Escape injection, URL path injection, token leak, attestation bypass. Actualizar `gh` |
| **Dependabot alerts across more ecosystems** | 2026-07-28 | Alerts ahora para GitHub Actions, Docker, pip, etc. No solo npm |
| **Restricting npm bypass-2FA tokens** | 2026-07-31 | Relevant para publish de dual-use packages |
| **Xcode 27 runner image preview** | 2026-07-16 | No aplica a CryptoDuels |
| **Actions steps parallel execution** | 2026-06-25 | Steps en paralelo dentro de un job. Potencialmente útil para CI |
| **Copilot Code Review effort levels GA** | 2026-08-07 | Lite y Balanced reemplazan Low/Medium. code_review_effort config. GA Aug 7 |
| **MCP allowlists enterprise** | 2026-08-06 | Enterprise owners controlán MCP servers. Solo aplica si se migra a org |
| **Dependabot branch name customization** | 2026-08-04 | `pull-request-branch-name` config. `separator` + `truncate`. Impacto directo |
| **Code scanning default setup at scale** | 2026-08-04 | Default code scanning a nivel org. Future-proof para migración a org |
| **Secret scanning coverage updates** | 2026-08-07 | Más tipos de secrets detectados. Precaución antes de reactivar CI |

## pnpm/setup — Successor de pnpm/action-setup (Aug 2026)

`pnpm/setup` es el nuevo official action de pnpm para GitHub Actions. Reemplaza al deprecated `pnpm/action-setup`. [PR #282](https://github.com/pnpm/action-setup/pull/282) | [v6.0.10 release](https://github.com/pnpm/action-setup/releases/tag/v6.0.10)

**Migración**:
```yaml
# ANTES (legacy — DEPRECATED desde Aug 2026):
- uses: pnpm/action-setup@v6.0.10
  with: { version: 12.5.1 }  # legacy action requiere version explícita

# AHORA (v3 — latest):
- uses: pnpm/setup@v3  # v3 auto-detects pnpm 12.5.1 from packageManager
```

- `pnpm/action-setup@v6.0.10` es el último release del path legacy — no habrá v7.
- `pnpm/setup@v3.0.0` (Sep 20) introduces BREAKING CHANGES:
  1. **runid en cache key**: invalida compatibilidad de cache entre runs del mismo commit (primer run post-migración pierde cache)
  2. **Auto-detect Node version**: detecta automáticamente desde `.nvmrc`/`.node-version`/`engines.node`/`packageManager` [PR #49](https://github.com/pnpm/setup/pull/49)
- El workflow desactivado (type-check.yml.disabled) y los templates de CI usan `pnpm/action-setup@v6.0.10` — migrar a `pnpm/setup@v3` cuando se reactive.
- **Recomendación**: Mantener `node-version` explícito en setup-node como fuente de verdad; usar `.nvmrc` solo para dev local.

## CodeQL 2.26.3 — BREAKING: SelfHostedQuery eliminado (Aug 19)

CodeQL 2.26.3 rompe el módulo `codeql.actions.security.SelfHostedQuery`. [fuente: https://codeql.github.com/docs/codeql-overview/codeql-changelog/codeql-cli-2.26.3/]

**Causa**: GitHub Actions runner labels ya no distinguen self-hosted de managed. El módulo que permitía custom queries condicionadas a `self-hosted` runners ya no tiene sentido.

**Impacto en CryptoDuels**:
- Si se usa `slither.yml` workflow con custom CodeQL queries que referencian `codeql.actions.security.SelfHostedQuery`, el workflow fallará.
- **Mitigación**: Eliminar cualquier referencia a `codeql.actions.security.SelfHostedQuery`. Todos los runners GitHub-hosted son managed desde la perspectiva de CodeQL.
- Si se usan self-hosted runners propios, los runners serán tratados como managed por CodeQL.

**Mejoras de queries (no breaking)**:
- `actions/cache-poisoning` ahora clasifica correctamente `schedule` triggers — menos falsos positivos.
- `actions/envvar-injection` ya no genera falsos positivos con PR head labels.
- `merge_group` event detection mejorada.

## Code Quality billing path separation (Aug 20)

GitHub separa billing de Code Quality de Code Scanning (Aug 20, 2026). [fuente: https://github.blog/changelog/2026-08-20-separate-github-actions-path-for-github-code-quality/]. Billing path cambia de `dynamic/github-code-scanning/codeql` a `dynamic/github-code-quality/codeql`. Code Quality y Code Scanning pueden tener billing separado — importante para estimar costes de reactivación CI.

## Code scanning — Mitigated alert dismissal (Aug 20)

Nuevo motivo `mitigated` para dismissar alerts en code scanning (Aug 20, 2026). [fuente: https://github.blog/changelog/2026-08-20-code-scanning-adds-a-mitigated-alert-dismissal-reason/]. Permite dismiss alerts mitigados por WAF, CSP, rate limiting, etc.

## Copilot Code Review — Effort levels GA (Aug 7)

Copilot Code Review effort levels GA (Aug 7, 2026). Lite y Balanced reemplazan Low/Medium. [fuente: https://github.blog/changelog/2026-08-07-copilot-code-review-effort-levels-are-generally-available/]

| Effort Level | Cuándo usar |
|---|---|
| **Lite** | PRs de docs, typo fixes, trivial refactors |
| **Balanced** | PRs de features, cambios de lógica, refactors significativos |

**Configuración**:
```yaml
- uses: github/codeql-action/upload-sarif@v4.37.9
  with:
    category: /languages:javascript-typescript,languages:solidity
# O desde Settings > Code scanning > CodeQL config:
# code_review_effort: balanced   # GA Aug 7
```

### Customize Dependabot branch names (Aug 4)

Dependabot branch name customization via `pull-request-branch-name` (Aug 4, 2026). [fuente: https://github.blog/changelog/2026-08-04-customize-dependabot-pull-request-branch-names/]. Opciones de `separator`: `"-"` (default), `"/"`, `"."`, `"_"`. `truncate: true` corta a 100 chars.

### Code scanning default setup at scale (Aug 4)

Code scanning defaults a nivel de organization (Aug 4, 2026). [fuente: https://github.blog/changelog/2026-08-04-customize-code-scanning-default-setup-at-scale/]. `codeql-config.yml` default para repos nuevos en la organization.

## Jul 2026 changelog highlights

Cambios recientes relevantes:

| Cambio | Fecha | Impacto CryptoDuels |
|---|---|---|
| **checkout@v6.1.0: fork PR blocking** | 2026-07-20 | `pull_request_target` desde forks BLOCKED BY DEFAULT. workflow de CI actual usa `pull_request`, no impacta. Ver sección CRITICAL arriba |
| **setup-node@v7 ESM migration** | 2026-07 | `cache-primary-key`/`cache-matched-key` outputs. `NODE_AUTH_TOKEN` dummy removed. OES migration, breaking para composite actions con `node` inline |
| **pnpm/action-setup@v6 — pnpm 11.7.0** | 2026-07 | pnpm v11 native. Update required: `version: 11.5.0` match `packageManager` |
| **actions/cache@v6 read-only** | 2026-07 | `cache-private: true` para triggers no confiables (untrusted forks). ESM migration |
| **Dependabot package cooldown** | 2026-07-14 | Cooldown default — bump deps pasan cooldown automático. Alineado con post-Wave 4 |
| **Agentic autofix for code scanning** | 2026-07-10 | Preview — GitHub Copilot agent auto-fixes code scanning alerts; create PR with fix. Alineado con SaaS AI era |
| **Code scanning: AI security detections en PRs** | 2026-07-14 | Code scanning muestra detecciones de seguridad AI (prompt injection, insecure AI calls) en PRs — nuevo panel Security tab |
| **GitHub Code Quality GA** | 2026-07-20 | Quality gates via rulesets — se puede bloquear merge si fails quality gate. organization-level targeting. License estimate public preview |
| **CodeQL 2.26.0: AI prompt injection** | 2026-07-10 | Nuevo detector de AI prompt injection attacks — relevante si el codebase usa LLMs/AI SDKs |
| **GitHub MCP Server: next spec** | 2026-07-23 | Soporte nuevo spec de MCP — relevante para agentic workflows |

## CRITICAL: Actions retention expansion (Oct 1, 2026)

Desde Oct 1, 2026, GitHub Actions retention expansion cubre checks, workflow runs y statuses — ahora siguen el mismo retention setting de artifacts y logs (default 90 días, antes 400+). Public repos quedan capped a 90 días. [fuente: https://github.blog/changelog/2026-08-27-actions-retention-will-cover-checks-workflow-runs-and-statuses/]

**Impacto en CryptoDuels**:
- El historial de CI (jscpd, Slither, BDD, type-check) se perderá después de 90 días a menos que se configure retention explícito.
- Si se necesita historial > 90 días (auditorías, compliance), ajustar `retention-days` en workflow settings **antes de Oct 1**.
- Configuración: Settings → Actions → General → "Artifact and log retention" → ajustar a 365 días (o el que necesite el repo).

**Checklist pre-Oct 1**:
- [ ] Revisar retention setting actual del repo (Settings → Actions → General)
- [ ] Si se necesita > 90 días de historial: incrementar retention antes de Oct 1
- [ ] Documentar decisión de retention en `references/free-tier-optimization.md`

## `vulnerability-alerts: read` — nuevo permiso (Sep 3, 2026)

Nuevo permiso `vulnerability-alerts: read` para GITHUB_TOKEN (Sep 3, 2026). Acceso read-only a Dependabot alerts sin necesidad de scopes amplios. [fuente: https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/]

**Patrón para CryptoDuels** (cuando se reactive CI con Dependabot alerts):
```yaml
permissions:
  contents: read
  vulnerability-alerts: read   # Acceso read-only a Dependabot alerts
```

- Útil para workflows que necesiten consultar alerts de seguridad (ej. dashboard de vulnerabilidades, post-deploy checks).
- NO reemplaza `security-events: write` (necesario para subir SARIF de Slither/CodeQL).
- Mantener least privilege: solo añadir cuando el workflow consume Dependabot alerts explícitamente.

## Nuevos context properties para reusable workflows (Sep 3, 2026)

GitHub Actions añade 4 nuevas context properties para reusable workflows: `job.workflow_ref`, `job.workflow_sha`, `job.workflow_repository`, `job.workflow_file_path`. [fuente: https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/]

**Impacto en CryptoDuels** (cuando se creen reusable workflows):
- Permite al reusable workflow saber qué workflow caller lo invocó, su SHA, repo, y path del archivo.
- Útil para logging, audit trails, y workflows que ajustan comportamiento según el caller.
- Ejemplo: `if: job.workflow_repository != github.repository` para workflows multi-repo.

## `cache-private: true` — Read-only cache para triggers no confiables (Sep 3, 2026)

`actions/cache@v6` introduce `cache-private: true` para prevenir cache poisoning cuando workflows son disparados por triggers no confiables (forks, PRs externas). [fuente: https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/]

**Patrón para CryptoDuels** (cuando se reactive CI con PRs desde forks):
```yaml
- name: Cache pnpm
  uses: actions/cache@v6.1.0
  with:
    path: ~/.pnpm-store
    key: pnpm-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}
    cache-private: true   # Read-only: no escribe cache desde triggers no confiables
```

- Sin `cache-private: true`: un PR desde un fork podría escribir un cache corrupto/malicioso que los futuros builds consumirían.
- Con `cache-private: true`: la cache se lee pero no se escribe cuando el trigger es no confiable.
- **CryptoDuels**: el workflow de CI usa `pull_request: branches: [main]` no `pull_request_target` — los forks no tienen acceso a secrets. Pero si Dependabot crea bumps desde forks, añadir `cache-private: true` protege el cache de dependencias.
- Alternativa: `if: github.event.pull_request.head.repo.full_name == github.repository` antes del cache step (solo cachea desde el repo principal).

## Runner version deprecations API (Sep 3, 2026)

REST API `GET /actions/runners/deprecations/{version}` permite consultar deprecaciones de versiones de runner. [fuente: https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/]

- **Impacto en CryptoDuels**: Relevante para self-hosted runners (no aplica a GitHub-hosted). Si se usa self-hosted en el futuro, consultar deprecaciones antes de actualizar runner.

## Best practices (resumen)

| Práctica | Razón |
|----------|-------|
| SHA pin third-party actions | Tags son mutables — SHA es inmutable. Mecanismo estándar actual: **workflow lockfiles + artifact attestations** (vs solo SHA). [fuente: https://docs.github.com/en/actions/how-tos/secure-your-work]. Ver `references/security-hardening.md` |
| `concurrency: cancel-in-progress` | Ahorra minutes en pushes seguidos a la misma PR |
| `permissions: contents: read` (default) | Least privilege — escalada explícita por job |
| `timeout-minutes` en cada job | Evita jobs zombies que consumen minutes |
| `paths:` filter en triggers | Cambios en docs no consumen minutes |
| `pnpm install --frozen-lockfile` | Determinismo (default en CI pero explícito) |
| `pnpm/setup@v3` | Successor de `pnpm/action-setup` (DEPRECATED Aug 2026). BREAKING: runid in cache key, auto-detect Node version files. [v3.0.0](https://github.com/pnpm/setup/releases/tag/v3.0.0) |
| `cache: 'pnpm'` en setup-node v7+ | Cache automático de `~/.pnpm-store`. `cache-primary-key`/`cache-matched-key` outputs (preferido sobre `cache-key` legacy, v7+) |
| `cache-private: true` en actions/cache@v6+ | Read-only cache para triggers no confiables (forks, scheduled from forks). Previene cache poisoning. [fuente: https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/] |
| `turbo run --filter=...[origin/main]` | Solo paquetes afectados — builds incrementales |
| `turbo.json` pipeline con `dependencies` (v2.10+) | Turborepo detecta y corre solo jobs con deps afectadas |
| `uses: $/` para actions propios | Self-repository syntax (Jul 30) — sin checkout, runner >= v2.336.0 |
| `pull-request-branch-name` en dependabot | Branch name customization (Aug 4) — `separator` + `truncate` |
| `if: ${{ !cancelled() }}` para upload artifacts | Sube reportes incluso si tests fallan |
| Solo `chromium` en Playwright CI | Ahorra ~3min vs todos los browsers |
| Dependabot para `github-actions` ecosystem | Bumps automáticos de SHAs. Cooldown 7-14 días post-Wave 4 |

## Anti-patterns

| DON'T | DO |
|-------|-----|
| `@latest` o `@master` en actions | SHA pin con comentario `# v7.0.1` |
| `npm ci` o `npm install` en CI | `pnpm install --frozen-lockfile` (CryptoDuels usa pnpm 9.15+/12.5.1+) |
| `pnpm/action-setup@v6.0.10` | `pnpm/setup@v3` — `pnpm/action-setup` DEPRECATED (Aug 2026). BREAKING in v3: runid in cache key, auto-detect Node version files. |
| npm global install (ej: Railway CLI) | `npm i -g @railway/cli` con `NODE_OPTIONS='--no-warnings'`; npm v12 `allowScripts` off by default — global installs pueden fallar postinstall, verificar flags |
| Tests sin local chain | Hardhat in-memory network (no fork mainnet en CI por costo RPC) |
| Workflow monolítico | Jobs separados con `needs:` para paralelización |
| Secrets hardcodeados | `${{ secrets.NAME }}` con least privilege |
| Sin `permissions:` declarado | Siempre declarar `permissions:` (default `contents: read`) |
| Sin `concurrency:` en PR workflows | Siempre `cancel-in-progress: true` para PRs |
| `pull_request_target` con checkout PR head | NUNCA — ejecuta código de fork con secrets (vuln crítica). v7+ bloquea por defecto |
| Matrix Node `[20, 22, 24]` cuando solo soportas 24.x (package.json) | Matrix de 1 = sin matrix; usa `node-version-file: 'package.json'` |
| `runs-on: macos-*` para tasks que corren en Linux | macOS = 10x precio Linux |
| Duplicar lint/typecheck que Vercel ya hace | Solo cubrir el gap (worker + contracts) |
| `NODE_AUTH_TOKEN` dummy en setup-node v7 | Eliminado en v7 — usar OIDC o `~/.npmrc` directo |

## References

| Documento | Cuándo leer |
|---|---|
| `references/security-hardening.md` | Antes de reactivar CI o tocar workflow seguridad — SHA pinning, OIDC, Vercel/Railway federation, zizmor, 2026 roadmap, checklist pre-reactivación |
| `references/free-tier-optimization.md` | Cuando planifiques reactivación — pricing, ubuntu-slim, paths-ignore, concurrency, Turborepo --filter, estimaciones de minutes, Vercel native checks |
| `references/supply-chain-2026.md` | Mini Shai-Hulud Wave 4 (CVE-2026-45321) — cadena de ataque completa, por qué `npm audit signatures` es insuficiente, defensas por capa, roadmap H2 2026 |
| `references/rules.yaml` | Reglas verificables para verify-skills — SHA pinning, concurrency, permissions, timeout, frozen-lockfile |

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
