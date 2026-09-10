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

Production-ready GitHub Actions workflow patterns para el monorepo CryptoDuels (pnpm 9.15/+ / 11.5.0+ + Turborepo ^2.10.5 + Biome ^2.5.4 + Vitest 4.1 + TypeScript ~6.0.3 + Hardhat 3 + Vercel + Railway).

> Verificado: 2026-09-08. Latest: checkout@v7.0.1, setup-node@v7.0.0, upload-artifact@v7, download-artifact@v8.0.1, cache@v6.1.0, codeql-action@v4.37.9, pnpm/setup (successor of legacy pnpm/action-setup). Runner: ubuntu-latest = Ubuntu 24.04 (>v2.335.0). **Sep 2026**: `vulnerability-alerts: read` permission para GITHUB_TOKEN (Sep 3) — read-only Dependabot alerts sin scopes amplios, `job.workflow_ref`/`job.workflow_sha`/`job.workflow_repository`/`job.workflow_file_path` context properties para reusable workflows (Sep 3), REST API runner version deprecations `GET /actions/runners/deprecations/{version}` (Sep 3), download-artifact@v8.0.1 CJK artifact names support (Sep 5), codeql-action@v4.37.9 CodeQL Bundle 2.26.4 patches acumulados desde Aug 3 (Sep 5). **CRITICAL DEADLINE: Oct 1, 2026** — Actions retention expansion: checks, workflow runs y statuses pasan a seguir retention de artifacts/logs (default 90 días; antes 400+). Public repos capped a 90 días. Revisar retention setting del repo ANTES de Oct 1 si se necesita historial > 90 días. [fuente: https://github.blog/changelog/2026-08-27-actions-retention-will-cover-checks-workflow-runs-and-statuses/]. **Aug 2026**: pnpm/setup GA, CodeQL 2.26.3 SelfHostedQuery BREAKING, Code Quality billing path separation, Copilot Code Review effort levels GA, Dependabot branch name customization, CodeQL Action v4.37.5. **Jul 2026**: self-repository syntax `$/`, npm publish-time malware scanning, GH Actions holds malicious workflows, Dependabot alerts across ecosystems, npm bypass-2FA restrictions, Actions steps parallel execution, Dependabot package cooldown, Agentic autofix, Code scanning AI detections, GitHub Code Quality GA, npm install-time security. **H2 2026**: workflow lockfile, native egress firewall L7, scoped secrets, workflow execution protections, Actions Data Stream.

## Estado actual del proyecto: CI parcialmente activo

GitHub Actions tiene workflows activos parcial (Agosto 2026):

```
.github/
├── dependabot.yml                       # Activo (npm ecosystem, weekly para github-actions pendiente)
└── workflows/
    ├── aderyn.yml                       # ACTIVO — Aderyn static analysis (cyfrin/aderyn)
    ├── bdd.yml                          # ACTIVO — BDD tests (Cucumber/Playwright)
    └── type-check.yml.disabled          # DESACTIVADO — listo para reactivación
```

**Notas de activación**:
- `aderyn.yml` usa SHA pinning (v4.3.1) con comentario de versión — pattern correcto para OpenSSF Scorecard
- `bdd.yml` usa `@v4` refs (no SHA pin) — actualiza a v7+ cuando se reactive para consistencia
- `bdd.yml` usa `--no-frozen-lockfile` — intencional para BDD que instala Playwright browsers

**Cobertura actual**:
- ✅ Aderyn static analysis de contracts — cubierto en `aderyn.yml`
- ✅ BDD tests de worker — cubierto en `bdd.yml`
- ❌ Type-check (Turborepo) — `type-check.yml.disabled`, pendiente de reactivación
- ❌ Vitest unit tests — NO cubierto (aún no hay workflow)
- ❌ Hardhat compile + tests — NO cubierto (aún no hay workflow)
- ❌ Slither — NO cubierto (Aderyn es suficiente post-Skynet sunset)
- ❌ Lint (Biome) — NO cubierto (Vercel ya lo hace para web)

**Por qué `type-check.yml` está desactivado**:
1. Pre-revenue, free tier (2,000 min/mes) demasiado ajustado para monorepo con contracts + worker + web
2. Local quality gates ya cubren la superficie: `pnpm -w turbo run type-check`, vitest, hardhat test, pre-commit/pre-push hooks (el wiring de hooks del runtime)
3. Equipo 1-dev + AI — el AI valida pre-commit antes de push
4. **Vercel native checks** ya hacen lint/typecheck en build de `apps/web` (paralelo a deploy) — duplicar en GH Actions sería desperdicio

**Cómo reactivar `type-check.yml`** (cuando llegue revenue o crezca el equipo):

```bash
git mv .github/workflows/type-check.yml.disabled .github/workflows/type-check.yml
# Verificar versions de pnpm/Node, actualizar SHA pins a v7+, validar branch protection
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
        uses: actions/checkout@v7.0.1

      - name: Setup pnpm
        uses: pnpm/setup@v2
        with:
          version: 11.5.0   # Match `packageManager` en root package.json

      - name: Setup Node.js
        uses: actions/setup-node@v7.0.0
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
5. pnpm 9.15.0-12.1.0+ con cache nativo de `actions/setup-node@v7+`
6. Node 22 LTS (o 24 tras cuajar post-cuaternario)
7. `--frozen-lockfile` explícito (default en CI pero claridad ante todo)
8. `working-directory` por job en lugar de prefix `cd ...` en `run`
9. `cache-primary-key` / `cache-matched-key` outputs (setup-node@v7, preferido sobre cache-key legacy)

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

## CRITICAL: Checkout v6.1.0 — pull_request_target bloqueado

**Fecha de enforcement**: 20 de julio de 2026 (backport a v6, v5, v4, v3, v2). [fuente: https://github.blog/changelog/2026-06-18-safer-pull_request_target-defaults-for-github-actions-checkout/]

`actions/checkout@v7.0.1` (successor de v6.1.0) mantiene `pull_request_target` from forks **BLOCKED BY DEFAULT**. No se hace checkout del código del PR — el runner no ejecuta código no confiable con accesos a secrets. No se hace checkout del código del PR — el runner no ejecuta código no confiable con accesos a secrets.

### Comportamiento nuevo

```yaml
# ANTES (v6.0.x y anteriores) — el PR head se chequeaba por defecto:
- uses: actions/checkout@v6   # fork + secrets = vector de ataque abierto

# AHORA (v7+) — fork PR se bloquea automáticamente:
- uses: actions/checkout@v7.0.1   # fork PR → error, sin checkout (checkout v7.x blocks unsafe fork PRs by default)
```

### Workarounds habilitados

1. **`allow-unsafe-pr-checkout: true`** — opt-in explícito (RECOMENDADO NO USAR):
   ```yaml
   - uses: actions/checkout@v7.0.1
     with:
       allow-unsafe-pr-checkout: true
   ```
   Requiere `pull_request_target` + `contents: read` extra. **NO recomendado** — cada vez que uses esto, estás reabriendo el vector de ataque Wave 4.

2. **`pull_request` en vez de `pull_request_target`** — la alternativa segura:
   ```yaml
   on:
     pull_request:   # NO pull_request_target
       branches: [main]
   ```
   No tiene acceso a secrets de repo, pero para jobs de lint/typecheck/test no es necesario.

3. **`pull_request_target` + `if: github.event.pull_request.head.repo.full_name == github.repository`** — seguro condicional:
   ```yaml
   steps:
     - if: ${{ github.event.pull_request.head.repo.full_name == github.repository }}
       uses: actions/checkout@v7.0.1
     - if: ${{ github.event.pull_request.head.repo.full_name != github.repository }}
       run: echo "Skipping fork PR checkout for security"
   ```

### Impacto en CryptoDuels

- El workflow de CI planificado ya usa `pull_request: branches: [main]`, **no usa `pull_request_target`** — zero impacto.
- Dependabot crea PRs desde forks para `github-actions` ecosystem — los checks de tipo/lint/test seguirán funcionando (`pull_request` funciona, solo `secrets` no accesibles).
- Si se añade un workflow con `pull_request_target` (ej. para approval bots, assign labels, webhooks externos), debe actualizar pins a `@v7+` y evaluar si se necesita `allow-unsafe-pr-checkout`.

### Dependabot cooldown (2026-07-15)

Dependabot introduce default package cooldown: las actualizaciones de dependencias se ralentizan automáticamente (días de espera obligatorios antes de auto-merge). Esto protege contra supply-chain attacks — un atacante con acceso a un paquete comprometido tiene ~24h window, no instantáneo. [fuente: https://github.blog/changelog/2026-07-15/dependabot-package-cooldown/]

- Alineado con cooldown de 14 días post-Mini Shai-Hulud Wave 4 — Dependabot ahora fuerza el cooldown nativamente.
- Si se usa `release-please-action`, verificar compatibilidad con cooldown (release-please mantiene sus propios timelines semver).

### npm v12 — Security model (Jul 2026)

npm v12 introduces security changes for CI workflows using npm (CryptoDuels uses pnpm, but npm global steps exist): [fuente: https://github.blog/changelog/2026-07-08-npm-install-time-security-deprecates/]

- `allowScripts` defaults to `off` — npm install does NOT run postinstall scripts by default
- `npm approve-scripts --allow-scripts-pending` — workflow to review and approve pending scripts
- npm v12 deprecates install-time security features (Jul 8 changelog) — migrate to `pnpm audit`

**Impacto en CryptoDuels**: `npm install -g @railway/cli` en Railway deploy step — verificar `allowScripts`. Si se usa npm en algún step, añadir `--ignore-scripts` explícito.

### GitHub Code Quality GA (Jul 2026)

GitHub Code Quality is now generally available (Jul 20, 2026). Permite definir quality gates via rulesets — el merge se bloquea si no pasa el quality gate. [fuente: https://github.blog/changelog/2026-07-20-github-code-quality-is-now-generally-available/]

- **Configuración**: Settings → Branches → Branch protection rules → Add required status checks → GitHub Code Quality
- **Organization-level targeting** (Jul 9): se puede aplicar a nivel de organization, no solo repo
- **License estimate** (Jul 13): public preview — estima el coste de licencias GitHub Enterprise basado en usage
- **Relevante para CryptoDuels**: cuando se reactive CI, se puede usar como gate adicional sobre type-check/lint/tests

### GitHub MCP Server (Jul 2026)

GitHub introduce agentic autofix para code scanning alerts (public preview, Jul 10). [fuente: https://github.blog/changelog/2026-07-10/agentic-autofix-for-code-scanning-alerts-in-public-preview/]

- **Relevante para CryptoDuels**: Si se activa `slither.yml`, alerts de Slither autofixed por Copilot agent — reduce fix time de horas a minutos. Preview — verificar quality del fix antes de merge.

### gh CLI v2.97.0 — 4 CRITICAL CVEs (Jul 31)

**CRITICO**: Actualizar `gh` a v2.97.0 inmediatamente. [fuente: https://github.com/cli/cli/releases/tag/v2.97.0]

| CVE | Severidad | Impacto |
|-----|-----------|---------|
| GHSA-3m3g-3wcr-px46 | CRITICAL | Escape sequence injection en `gh gist view`, `gh api`, `gh pr diff` |
| GHSA-4fjg-2h4q-fwg3 | HIGH | URL path injection — valores con metacharacteres alteran el path |
| GHSA-cg6r-mpgc-h9mm | MEDIUM | `gh auth status` imprime token en plaintext para `github_pat_*` |
| GHSA-mm27-mwq9-fr5g | CRITICAL | `gh attestation verify` — regex injection en `--signer-repo` |

**Impacto en CryptoDuels**: `gh` se usa en pre-commit hooks y posiblemente en CI workflows. Asegurar que el runner tenga `gh >= v2.97.0`.

### Self-repository syntax `$/` (Jul 30)

GitHub permite ahora referenciar actions/workflows propios sin `./` ni checkout. Un `uses:` que empieza con `$/` resuelve al repositorio del workflow actual en el commit exacto de ejecución. [fuente: https://github.blog/changelog/2026-07-30-reference-same-repository-actions-with-self-repository-syntax/]

- **Relevante para CryptoDuels**: Cuando se cree un reusable workflow (`_setup-pnpm.yml`), se puede referenciar con `uses: $/.github/workflows/_setup-pnpm.yml` sin checkout explícito.
- Requiere runner >= v2.336.0.
- Mejora el SHA pinning: los refs internos se alinean automáticamente con el commit del workflow caller.

### npm publish-time malware scanning (Jul 28)

npm escanea paquetes publish-time antes de hacerlos disponibles. Delay típico ~5 min, hasta 15+ min en picos. [fuente: https://github.blog/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/]

- **Impacto en CryptoDuels**: `npm install -g @railway/cli` en CI — verificar delay. `npm dist-tag` funciona mientras scanning está pendiente. `contentPolicy` + `DISCLOSURE` para dual-use content.

### GitHub Actions holds malicious workflows (Jul 28)

GitHub Actions now holds certain workflow runs for approval before they start — detecta workflows potencialmente maliciosos de supply chain attacks. [fuente: https://github.blog/changelog/2026-07-28-github-actions-holds-potentially-malicious-workflows-for-approval/]

- **Impacto en CryptoDuels**: Si se reactiva CI, algunos workflow runs pueden ser "held" para approval si se detectan patrones sospechosos. Un collaborator con write access debe aprobar via web.
- Solo aplica a repos publicos por ahora. GitHub Enterprise Server no aplica.

### Dependabot alerts on malicious packages across more ecosystems (Jul 28)

Dependabot alerts expand beyond npm to GitHub Actions, Docker, pip, etc. (Jul 28, 2026). [fuente: https://github.blog/changelog/2026-07-28-dependabot-alerts-on-malicious-packages-across-more-ecosystems/]. Cuando se reactive CI, Dependabot creará alerts para `github-actions` ecosystem también.

### Restricting npm bypass-2FA granular access tokens (Jul 31)

npm restringe el uso de granular access tokens que bypass-2FA para publishing de dual-use packages. [fuente: https://github.blog/changelog/2026-07-31-restricting-npm-bypass-2fa-granular-access-tokens/]

- **Impacto en CryptoDuels**: No aplica directamente (no publish npm packages).

### Xcode 27 runner image public preview (Jul 16)

Nuevo runner image Xcode 27 en public preview. [fuente: https://github.blog/changelog/2026-07-16-xcode-27-runner-image-now-in-public-preview/]

- **Impacto en CryptoDuels**: No aplica (no build iOS/macOS).

### Actions steps can now run in parallel (Jun 25)

GitHub Actions permite steps en paralelo dentro de un job. [fuente: https://github.blog/changelog/2026-06-25-actions-steps-can-now-be-run-in-parallel/]

- **Impacto futuro**: Podría acelerar CI de CryptoDuels — pasos de setup (pnpm + node) en paralelo.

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
      - uses: pnpm/setup@v2
        with: { version: 11.5.0 }
      - uses: actions/setup-node@v7.0.0
        with: { node-version: '22', cache: 'pnpm' }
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
      - uses: actions/checkout@v7.0.1
      - uses: pnpm/setup@v2
        with: { version: 11.5.0 }
      - uses: actions/setup-node@v7.0.0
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

## Action versions reference (Aug 2026)

| Action | Latest | Runtime | Notas |
|--------|--------|---------|-------|
| `actions/checkout` | **@v7.0.1** | Node 24 | **BREAKING**: `pull_request_target` from forks BLOCKED BY DEFAULT. v7.0.1 bugfixes: unsafe PR check skip, ASCII whitespace trim, `--unset` escaping. [v7.0.1](https://github.com/actions/checkout/releases/tag/v7.0.1) |
| `actions/setup-node` | **@v7.0.0** | Node 24 (ESM) | ESM migration, `cache-primary-key`/`cache-matched-key` outputs, `NODE_AUTH_TOKEN` dummy removed. [v7.0.0](https://github.com/actions/setup-node/releases/tag/v7.0.0) |
| `pnpm/action-setup` | **DEPRECATED** | — | Successor: `pnpm/setup` (GA). `pnpm/action-setup@v6.0.10` es el último release del path legacy. [PR #282](https://github.com/pnpm/action-setup/pull/282). pnpm 11.19.0. Cache restore keys support. [v6.0.10](https://github.com/pnpm/action-setup/releases/tag/v6.0.10) |
| `actions/upload-artifact` | **@v7.0.1** | Node 24 | Documentation updates (archive format consistency). [v7.0.1](https://github.com/actions/upload-artifact/releases/tag/v7.0.1) |
| `actions/download-artifact` | **@v8.0.1** | Node 24 | Companion de upload-artifact@v7, soporta `archive: false`. v8.0.1: CJK artifact names support. [v8.0.1](https://github.com/actions/download-artifact/releases/tag/v8.0.1) |
| `actions/cache` | **@v6.1.0** | Node 24 (ESM) | **NEW**: Read-only cache for untrusted triggers (`cache-private: true`). ESM migration en v6.0.0. [v6.1.0](https://github.com/actions/cache/releases/tag/v6.1.0) |
| `github/codeql-action` | **@v4.37.9** | Node 24 | CodeQL Bundle 2.26.4, parches acumulados desde Aug 3. `tools` input via repo property `github-codeql-tools`. **BREAKING (2.26.3)**: `codeql.actions.security.SelfHostedQuery` module eliminado. [v4.37.9](https://github.com/github/codeql-action/releases/tag/v4.37.9) |

v7+ requiere Actions Runner 2.336.0+. GitHub-hosted runners ya lo tienen. Self-hosted requiere v2.336.0+.

**ESM migration**: setup-node@v7 y cache@v6 migran a ES modules internos — breaking para composite actions con `node` inline. Ver migration guides en cada release.

### Runner images (Jul 2026)

| Label | OS | Cuándo usar |
|-------|-----|------|
| `ubuntu-latest` | Ubuntu 24.04 (runner >v2.335.0) | Default — tests, builds, compile |
| `ubuntu-22.04` | Ubuntu 22.04 | Solo si necesitas reproducir bug viejo |
| `ubuntu-slim` | Container 1 vCPU, 15min max | **Lint, typecheck, validación YAML** (Q1 2026 GA) |
| `macos-26` | Apple Silicon arm64 | NO usar (10x precio Linux) |

### Node.js timeline crítico

| Fecha | Evento |
|-------|--------|
| **2026-06-02** | Runners default a **Node 24**. Opt-out: `ACTIONS_ALLOW_USE_UNSECURE_NODE_VERSION=true` |
| Ahora | Runner soporta Node 20 (legacy), 22 (LTS), 24 (default). CryptoDuels usa 22 LTS. |
| Otoño 2026 | Node 20 eliminado completamente |

Para CryptoDuels: usar Node 22 LTS hasta que Node 24 madure en producción local. Las actions v6+ usan Node 24 nativo (ESM).

> Nota: Node 24 no soporta macOS 13.4- ni ARM32 self-hosted runners.

## Aug 2026 changelog highlights

Cambios recientes relevantes:

| Cambio | Fecha | Impacto CryptoDuels |
|---|---|---|
| **codeql-action@v4.37.9 / CodeQL 2.26.4** | 2026-09-05 | Parches acumulados desde Aug 3. Actualizar en templates Slither/CodeQL. [v4.37.9](https://github.com/github/codeql-action/releases/tag/v4.37.9) |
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
  with: { version: 11.5.0 }

# AHORA (successor GA):
- uses: pnpm/setup@v2
  with: { version: 11.5.0 }
```

- `pnpm/action-setup@v6.0.10` es el último release del path legacy — no habrá v7.
- `pnpm/setup@v2` usa el mismo formato de inputs (`version`), migration es directa.
- **Impacto en CryptoDuels**: Cuando se reactive CI (type-check.yml), usar `pnpm/setup@v2` en lugar de `pnpm/action-setup@v6.0.10`. Los templates existentes en esta skill también deben migrar cuando se reactive.
- El workflow desactivado (type-check.yml.disabled) y los templates de CI usan `pnpm/action-setup@v6.0.10` — actualizarlos en la reactivación.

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

## Runner version deprecations API (Sep 3, 2026)

REST API `GET /actions/runners/deprecations/{version}` permite consultar deprecaciones de versiones de runner. [fuente: https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/]

- **Impacto en CryptoDuels**: Relevante para self-hosted runners (no aplica a GitHub-hosted). Si se usa self-hosted en el futuro, consultar deprecaciones antes de actualizar runner.

## Best practices (resumen)

| Práctica | Razón |
|----------|-------|
| SHA pin third-party actions | Tags son mutables — SHA es inmutable. Ver `references/security-hardening.md` |
| `concurrency: cancel-in-progress` | Ahorra minutes en pushes seguidos a la misma PR |
| `permissions: contents: read` (default) | Least privilege — escalada explícita por job |
| `timeout-minutes` en cada job | Evita jobs zombies que consumen minutes |
| `paths:` filter en triggers | Cambios en docs no consumen minutes |
| `pnpm install --frozen-lockfile` | Determinismo (default en CI pero explícito) |
| `pnpm/setup@v2` | Successor de `pnpm/action-setup` (DEPRECATED Aug 2026) |
| `cache: 'pnpm'` en setup-node v7+ | Cache automático de `~/.pnpm-store`. `cache-primary-key`/`cache-matched-key` outputs (preferido sobre `cache-key` legacy, v7+) |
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
| `npm ci` o `npm install` en CI | `pnpm install --frozen-lockfile` (CryptoDuels usa pnpm 9.15+/11.5.0+) |
| `pnpm/action-setup@v6.0.10` | `pnpm/setup@v2` — `pnpm/action-setup` DEPRECATED (Aug 2026) |
| npm global install (ej: Railway CLI) | `npm i -g @railway/cli` con `NODE_OPTIONS='--no-warnings'`; npm v12 `allowScripts` off by default — global installs pueden fallar postinstall, verificar flags |
| Tests sin local chain | Hardhat in-memory network (no fork mainnet en CI por costo RPC) |
| Workflow monolítico | Jobs separados con `needs:` para paralelización |
| Secrets hardcodeados | `${{ secrets.NAME }}` con least privilege |
| Sin `permissions:` declarado | Siempre declarar `permissions:` (default `contents: read`) |
| Sin `concurrency:` en PR workflows | Siempre `cancel-in-progress: true` para PRs |
| `pull_request_target` con checkout PR head | NUNCA — ejecuta código de fork con secrets (vuln crítica). v7+ bloquea por defecto |
| Matrix Node `[20, 22, 24]` cuando solo soportas 22 | Matrix de 1 = sin matrix |
| `runs-on: macos-*` para tasks que corren en Linux | macOS = 10x precio Linux |
| Duplicar lint/typecheck que Vercel ya hace | Solo cubrir el gap (worker + contracts) |
| `NODE_AUTH_TOKEN` dummy en setup-node v7 | Eliminado en v7 — usar OIDC o `~/.npmrc` directo |

## References

| Documento | Cuándo leer |
|---|---|
| `references/security-hardening.md` | Antes de reactivar CI o tocar workflow seguridad — SHA pinning, OIDC, Vercel/Railway federation, zizmor, 2026 roadmap, checklist pre-reactivación |
| `references/free-tier-optimization.md` | Cuando planifiques reactivación — pricing, ubuntu-slim, paths-ignore, concurrency, Turborepo --filter, estimaciones de minutes, Vercel native checks |
| `references/supply-chain-2026.md` | Mini Shai-Hulud Wave 4 (CVE-2026-45321) — cadena de ataque completa, por qué `npm audit signatures` es insuficiente, defensas por capa, roadmap H2 2026 |
| `references/critical-fork-pr-checkout.md` | checkout@v7 breaking: pull_request_target fork blocking, allow-unsafe-pr-checkout, workarounds seguros |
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
