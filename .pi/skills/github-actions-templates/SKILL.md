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

Production-ready GitHub Actions workflow patterns para el monorepo CryptoDuels (pnpm 12.5.1 + Turborepo ^2.10.5 + Biome ^2.5.4 + Vitest 4.1 + TypeScript ~6.0.3 + Hardhat 3 + Vercel + Railway).

> Verificado: 2026-10-06. Latest: checkout@v7.0.1, setup-node@v7.0.0, upload-artifact@v7, download-artifact@v8.0.1, cache@v6.1.0, codeql-action@v4.38.x (bundle v2.27.1), pnpm/setup@v3.0.0, release-please-action@v5.0.0. Runner: ubuntu-latest → Ubuntu 26.04 rollout Oct 19 – Nov 19, 2026. **Oct 2026**: Stateless GitHub App tokens rolled out (Oct 2) — `ghs_APPID_JWT` format. npm trusted publishing configs sin validar ahora expiran (Oct 2). npm staged publishing soporta crear paquetes nuevos (Oct 2). Secret scanning añade Lovable, Supabase (Oct 5). Copilot code review: API support + new default effort level. Ubuntu 26.04 rollout Oct 19 – Nov 19. pnpm/setup@v3 BREAKING: runid in cache key, auto-detect Node version files. **Sep 2026**: `vulnerability-alerts: read` permission para GITHUB_TOKEN (Sep 3), `job.workflow_ref`/`workflow_sha`/`workflow_repository`/`workflow_file_path` context properties (Sep 3), REST API runner version deprecations (Sep 3), download-artifact@v8.0.1 CJK support (Sep 5), codeql-action@v4.37.x bundle v2.26.4+ (Sep 5), `cache-private: true` para caches read-only en triggers no confiables (Sep 3). [fuente: https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/]. **CRITICAL DEADLINE: Oct 1, 2026** — Actions retention expansion: checks, workflow runs y statuses pasan a seguir retention de artifacts/logs (default 90 días; antes 400+). Public repos capped a 90 días. Revisar retention setting del repo ANTES de Oct 1 si se necesita historial > 90 días. [fuente: https://github.blog/changelog/2026-08-27-actions-retention-will-cover-checks-workflow-runs-and-statuses/]. **Aug 2026**: pnpm/setup GA, CodeQL 2.26.3 SelfHostedQuery BREAKING, Code Quality billing path separation, Copilot Code Review effort levels GA, Dependabot branch name customization, CodeQL Action v4.37.5. **Jul 2026**: self-repository syntax `$/`, npm publish-time malware scanning, GH Actions holds malicious workflows, Dependabot alerts across ecosystems, npm bypass-2FA restrictions, Actions steps parallel execution, Dependabot package cooldown, Agentic autofix, Code scanning AI detections, GitHub Code Quality GA, npm install-time security. **H2 2026**: workflow lockfile, native egress firewall L7, scoped secrets, workflow execution protections, Actions Data Stream.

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

      - name: Enable corepack (the packageManager field pins pnpm)
        run: corepack enable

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
5. pnpm 12.5.1 con cache nativo de `actions/setup-node@v7+`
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

## CRITICAL: Ubuntu 26.04 rollout (Oct 19 – Nov 19, 2026)

El `ubuntu-latest` label migrará de Ubuntu 24.04 a Ubuntu 26.04 durante un rollout de varias semanas comenzando el 19 de octubre de 2026, completándose el 19 de noviembre de 2026. [fuente: https://github.com/actions/runner-images/issues/14748]

**Cambios de toolchain en Ubuntu 26.04**:
- GCC 13.3 → GCC 14.x
- Python 3.12 → Python 3.12 (actualizada)
- OpenSSL 3.0 → OpenSSL 3.3
- Node.js 22/24 siguen soportados
- glibc 2.35 → glibc 2.39

**Impacto en CryptoDuels**:
1. Hardhat ^3.17.0 — probar que compila en Ubuntu 26.04 (el rollout es gradual, se puede verificar en el mismo job si se necesita)
2. pnpm 12.5.1 — no debería afectar (JavaScript puro, no nativo)
3. Node 22 — soportado en Ubuntu 26.04 (Node.js LTS soporta 3 releases de Ubuntu)
4. Si algún paso tiene dependencias nativas (ej. esbuild, sharp, node-gyp), verificar compatibilidad

**Recomendación de pinning**:
- Para workflows que sean **críticos y no tolerantes a cambios** en toolchain, fijar `runs-on: ubuntu-24.04` explícito hasta confirmar compatibilidad post-rollout
- Para workflows nuevos, usar `ubuntu-24.04` hasta que Hardhat 3 y las dependencias nativas se verifiquen en Ubuntu 26.04
- `ubuntu-slim` — verificar que también migra a Ubuntu 26.04 base (probablemente sí, por consistencia)

**Ejemplo de pinning explícito**:
```yaml
# Fijar a ubuntu-24.04 hasta confirmar compatibilidad con Ubuntu 26.04
jobs:
  compile-contracts:
    runs-on: ubuntu-24.04  # Pin explícito, no usa ubuntu-latest
    timeout-minutes: 15
```

**Verificación post-rollout** (luego de Nov 19):
- Cambiar `runs-on: ubuntu-24.04` → `runs-on: ubuntu-latest` (ahora = 26.04)
- Verificar que `pnpm install --frozen-lockfile` y `hardhat compile` pasan
- Si algo falla, pin temporal a `ubuntu-24.04` mientras se hace el fix

## pnpm/setup@v3.0.0 — BREAKING CHANGES (Sep 20, 2026)

`pnpm/setup`@v3.0.0 introduce dos breaking changes. [v3.0.0](https://github.com/pnpm/setup/releases/tag/v3.0.0)

### BREAKING 1: runid incluido en cache key
La key de cache ahora incluye el workflow run ID. Esto invalida la compatibilidad de cache entre runs del mismo commit.

**Impacto en CryptoDuels**: 
- Después de migrar a v3, la primera ejecución de cada workflow perderá la cache de pnpm (se regenera en el primer run)
- A partir del segundo run, la cache se conserva correctamente
- No es un problema de funcionalidad, solo un hit de rendimiento en el primer run post-migración

### BREAKING 2: Auto-detección de Node.js version files
v3 ahora detecta automáticamente la versión de Node.js desde `.nvmrc`, `.node-version`, `engines.node`, o el `packageManager` field. [PR #49](https://github.com/pnpm/setup/pull/49)

**Impacto en CryptoDuels**:
- El workflow de tipo-check.yml.disabled explicita `node-version: '22'` — esto sigue funcionando (explicit preference wins)
- Sin embargo, si se añade un `.nvmrc` o `.node-version` con otro valor, la detección automática puede sobrescribir el explicito en casos edge
- **Recomendación**: Mantener `node-version` explícito en setup-node como fuente de verdad, usar `.nvmrc` solo para dev local

### Migración

```yaml
# ANTES (v2):
- uses: pnpm/setup@v2
  with: { version: '12.5.1' }

# AHORA (v3) — mismo formato, pero considerar auto-detect:
- uses: pnpm/setup@v3
  with: { version: '12.5.1' }  # o omitir para auto-detect desde packageManager
```

## CRITICAL: release-please-action@v5.0.0 — BREAKING (Node 24)

`release-please-action`@v5.0.0 es un salto mayor desde v3, con BREAKING CHANGE: upgrade a Node 24. [v5.0.0](https://github.com/googleapis/release-please-action/releases/tag/v5.0.0)

**Impacto en CryptoDuels**:
- Si se usa en el workflow de `release.yml`, asegurar que el runner soporta Node 24 (github-hosted sí, desde Jun 2026)
- El action itself corre en el runner — no tiene dependencias de Node versión específica del repositorio
- `release-please-action`@v3 → v5 requiere actualización de pin, no hay cambios en inputs

## Oct 2026 — Secret scanning updates (Oct 5)

Secret scanning añade nuevos detectores: Lovable Labs (`lovable_api_key`), Pydantic (`logfire_token`, `pydantic_ai_gateway_api_key`), Supabase (`supabase_oauth_access_token`, `supabase_scoped_personal_access_token`). [fuente: https://github.blog/changelog/2026-10-05-secret-scanning-adds-detectors-for-lovable-supabase-and-more]

**Impacto en CryptoDuels**: Si se reactiva CI con workflows que usan secrets, secret scanning escaneará los repos automáticamente. No afecta workflows existentes, pero es buena práctica revisar que no hay secrets leakados en logs o artifacts.

## Oct 2026 — Stateless GitHub App tokens (Oct 2)

Stateless GitHub App installation tokens rolled out — formato `ghs_APPID_JWT` para tokens de apps. [fuente: https://github.blog/changelog/2026-10-02-stateless-github-app-installation-tokens-rolled-out]

**Impacto en CryptoDuels**: No aplica directamente (CryptoDuels no usa GitHub Apps con installation tokens). Solo relevante si se integra con un GitHub App en el futuro.

## Oct 2026 — Copilot code review: API + default effort level

Copilot code review ahora soporta API y tiene un nuevo effort level por default. [fuente: https://github.blog/changelog/2026-10-copilot-code-review-api/]

**Impacto en CryptoDuels**: Cuando se reactive CI, se puede configurar Copilot Code Review como gate de PR con effort level adecuado (Balanced para logic changes, Lite for docs/typo).

## Material de referencia

El contenido de profundidad de este documento vive en [`references/templates-por-tipo-de-workflow.md`](references/templates-por-tipo-de-workflow.md): Templates por tipo de workflow, Action versions reference (Oct 2026), Oct 2026 changelog highlights, CRITICAL: Ubuntu 26.04 rollout, pnpm/setup@v3 BREAKING, release-please-action@v5 BREAKING, Aug 2026 changelog highlights, pnpm/setup — Successor de pnpm/action-setup (Aug 2026), CodeQL 2.26.3 — BREAKING: SelfHostedQuery eliminado (Aug 19), Code Quality billing path separation (Aug 20), Code scanning — Mitigated alert dismissal (Aug 20), Copilot Code Review — Effort levels GA (Aug 7), Jul 2026 changelog highlights, CRITICAL: Actions retention expansion (Oct 1, 2026), `vulnerability-alerts: read` — nuevo permiso (Sep 3, 2026), Nuevos context properties para reusable workflows (Sep 3, 2026), Runner version deprecations API (Sep 3, 2026), Best practices (resumen), Anti-patterns, References, Related skills.
