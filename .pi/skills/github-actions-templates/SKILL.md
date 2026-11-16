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

> Verificado: 2026-11-16 (estado de CI, contra docs/runbooks/ci-runners.md). Pins: 2026-10-06. Latest: checkout@v7.0.1, setup-node@v7.0.0, upload-artifact@v7, download-artifact@v8.0.1, cache@v6.1.0, codeql-action@v4.38.x (bundle v2.27.1), pnpm/setup@v3.0.0, release-please-action@v5.0.0. Runner: ubuntu-latest → Ubuntu 26.04 rollout Oct 19 – Nov 19, 2026. **Oct 2026**: Stateless GitHub App tokens rolled out (Oct 2) — `ghs_APPID_JWT` format. npm trusted publishing configs sin validar ahora expiran (Oct 2). npm staged publishing soporta crear paquetes nuevos (Oct 2). Secret scanning añade Lovable, Supabase (Oct 5). Copilot code review: API support + new default effort level. Ubuntu 26.04 rollout Oct 19 – Nov 19. pnpm/setup@v3 BREAKING: runid in cache key, auto-detect Node version files. **Sep 2026**: `vulnerability-alerts: read` permission para GITHUB_TOKEN (Sep 3), `job.workflow_ref`/`workflow_sha`/`workflow_repository`/`workflow_file_path` context properties (Sep 3), REST API runner version deprecations (Sep 3), download-artifact@v8.0.1 CJK support (Sep 5), codeql-action@v4.37.x bundle v2.26.4+ (Sep 5), `cache-private: true` para caches read-only en triggers no confiables (Sep 3). [fuente: https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/]. **CRITICAL DEADLINE: Oct 1, 2026** — Actions retention expansion: checks, workflow runs y statuses pasan a seguir retention de artifacts/logs (default 90 días; antes 400+). Public repos capped a 90 días. Revisar retention setting del repo ANTES de Oct 1 si se necesita historial > 90 días. [fuente: https://github.blog/changelog/2026-08-27-actions-retention-will-cover-checks-workflow-runs-and-statuses/]. **Aug 2026**: pnpm/setup GA, CodeQL 2.26.3 SelfHostedQuery BREAKING, Code Quality billing path separation, Copilot Code Review effort levels GA, Dependabot branch name customization, CodeQL Action v4.37.5. **Jul 2026**: self-repository syntax `$/`, npm publish-time malware scanning, GH Actions holds malicious workflows, Dependabot alerts across ecosystems, npm bypass-2FA restrictions, Actions steps parallel execution, Dependabot package cooldown, Agentic autofix, Code scanning AI detections, GitHub Code Quality GA, npm install-time security. **H2 2026**: workflow lockfile, native egress firewall L7, scoped secrets, workflow execution protections, Actions Data Stream.

## Estado actual del proyecto: CI en cadencia, solo programado

**La fuente de verdad es `docs/runbooks/ci-runners.md` (clase N, norma).** Si esta tabla y
el runbook se contradicen, manda el runbook y este archivo se corrige.

Desde 2026-11-11 **no hay CI por pull request ni por push**, con una única excepción:

| Disparador | Qué corre | Por qué |
|---|---|---|
| `schedule` `0 3 */4 * *` | los ~23 workflows del árbol, todos en el mismo minuto | una pasada completa cada 4 días |
| `pull_request` que toca código | **solo** `type-check` | es el gate más barato y el que cazó un error de tipos que vivió en main |
| `push` a main | nada | el PR ya validó el mismo árbol |
| `workflow_dispatch` | nada | `_policy-guard.yml` lo rechaza a propósito |

**El motivo fue el volumen, no la duración** (medido en el runbook): 2 500 ejecuciones y
~1 800 minutos facturables entre el 2026-11-01 y el 2026-11-11, contra los 2 000 del plan
Free. 21 de 23 workflows ya tenían filtros `paths:` y 22 `cancel-in-progress`; el gasto
venía de la cantidad de ejecuciones, no de que estuvieran mal configurados.

**Consecuencia operativa:** ningún PR se valida en CI antes de mergear. La señal vive en
local: `pnpm ci:local` (el gate completo, 13 etapas verdes en ~2 m), los hooks de
pre-commit y pre-push (que incluyen `scripts/check-affected-tests.mjs`, que corre solo las
pruebas que el diff puede alcanzar) y `hooks-guard`.

**Antes de proponer "activar CI en PRs", leer el runbook y traer números.** Activar el
disparador de PR sobre este árbol lanzaba ~13 gates por push; sin un plan de cuota, el
resultado es la cuenta bloqueada otra vez.

> Los templates de este archivo (checkout, setup-node, pnpm/setup, caché, matrix,
> seguridad) siguen siendo válidos para cuando se reactive. Lo que ya no es cierto es el
> inventario de workflows y el estado de `type-check.yml`: hoy está **activo** en la
> cadencia, no `.disabled`.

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

## Version pins y seguridad (referencia fechada)

Los avisos de versiones y seguridad de 2025-2026 (checkout v6.1.0, Ubuntu 26.04,
pnpm/setup v3, release-please v5, secret scanning, tokens stateless) ya viven en
[`references/templates-por-tipo-de-workflow.md`](references/templates-por-tipo-de-workflow.md),
que es donde apunta la sección «Material de referencia». Estaban también copiados aquí
dentro, y esa duplicación es lo que empujaba al archivo por encima del presupuesto de
tokens: se borra la copia, no se crea una tercera.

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
