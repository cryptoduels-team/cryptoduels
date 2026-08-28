# Verify Report — patterns group (2026-08-26)

> Fuente: verify-skills (--no-agents) tras el deep refresh de patrones. Read-only.
> Run: #1083 — chore(skills): update patterns group (deep refresh 2026-08-26)

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| clean-architecture | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| clean-code | 4 | 4 | 2 | 0 | 0 | 50% | Violation |
| error-handling-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| state-machine-patterns | 8 | 0 | 1 | 0 | 0 | 89% | Parcial |
| idempotency-patterns | 9 | 0 | 0 | 0 | 0 | 100% | Completo |
| money-decimal-handling | 9 | 0 | 0 | 0 | 0 | 100% | Completo |
| logging-best-practices | 5 | 1 | 4 | 0 | 0 | 56% | Parcial |
| data-validation-patterns | 4 | 0 | 7 | 1 | 0 | 36% | Pre-impl |
| api-patterns | 7 | 0 | 2 | 0 | 0 | 78% | Completo |
| caching-strategies | 8 | 0 | 1 | 0 | 0 | 89% | Completo |
| systematic-debugging | 4 | 1 | 5 | 0 | 1 | 38% | Pre-impl |
| typescript-expert | 6 | 0 | 2 | 1 | 0 | 75% | Parcial |
| typescript-advanced-types | 5 | 0 | 3 | 0 | 1 | 63% | Parcial |
| zod-4 | 9 | 0 | 2 | 1 | 0 | 75% | Parcial |
| verification-before-completion | 9 | 0 | 1 | 0 | 0 | 90% | Completo |
| code-review | 5 | 2 | 2 | 0 | 5 | 56% | Violation |
| analyze-new-repo | 8 | 0 | 0 | 0 | 0 | 100% | Completo |

## Violations (con evidencia)

- [ ] **clean-code/no-generic-root-folders** (severity: error) — folders tecnicos bajo raiz, viola GGA "domain-first":
  - `apps/web/src/lib/` (13 archivos: query-keys, query-client, security-headers, bigint-json, etc.)
  - `apps/web/src/hooks/` (4 archivos: use-game-config, use-simulate-write)
  - `apps/web/src/components/` (2 archivos: WebVitals)
  - `apps/worker/src/lib/` (16 archivos: idempotency, json, pubsub, singleflight, redact, etc.)
- [ ] **logging-best-practices/no-unstructured-strings** (severity: error) — `console.log` residual en scripts de deploy/integracion (no prod): `scripts/e2e-integration/*.ts`, `contracts/scripts/*.ts` — `apps/web/src/ws/...` (100+ matches). Qualifier: infraestructura, no codigo de app.
- [ ] **systematic-debugging/genie-behavior-guard** (severity: warn) — `: any` sin supresion justificada en `packages/shared/src/types/cross-machine-invariants.ts:9` (`(...args: any[]) => boolean | string`, recomendado `unknown[]`).
- [ ] **code-review/d3-empty-catch** (severity: error) — `apps/web/e2e/duel-vrf.spec.ts:115` — `} catch {}` vacio.
- [ ] **code-review/d2-dead-code** (severity: warn) — TODO en produccion: `apps/web/src/lobby/actions/game-feedback.ts:44` (`// TODO: persist feedback to database when backend is available`).

Falsos positivos descartados:

- [x] error-handling-patterns/catch-empty — el match en `create-duel-saga.property.test.ts:274` es un comentario que describe la regla, no un `catch {}` real.
- [x] idempotency-patterns/idempotency-key-generation — `generateIdempotencyKey` existe en `apps/worker/src/lib/idempotency.ts:19`.
- [x] money-decimal-handling/reconciliation-invariant — encontrado en `apps/worker/src/matchmaking/matchmaking-integration-2.test.ts:231`.
- [x] code-review/d1-base64-obfuscation — `atob(` en `cursor-pagination.ts:34` es uso legitimo de decodificacion de cursor, no ofuscacion.
- [x] code-review/d1-casino-terminology — `wager` solo en archivos de test/comentarios.
- [x] code-review/d1-curl-shell-exec y d1-prompt-injection — 68+15 matches en `.md` son ejemplos de seguridad en documentacion, no codigo ejecutable.
- [x] typescript-advanced-types/unknown-not-any — 45 matches de `: any` con `biome-ignore`/`eslint-disable` justificado (test mocks, viem instances).
- [x] verification-before-completion/no-skip-without-ticket — 3 `it.skip` tienen `TODO-SPEC` como ticket de seguimiento.

## NOT_IMPL destacados (patrones documentados sin implementar)

- [ ] data-validation-patterns: 7 reglas sin implementar (brand-types via Zod `.brand()`, env-validation `packages/shared/src/env.ts` ausente, etc.). Coverage 36%.
- [ ] systematic-debugging: 5 reglas de proceso (single-hypothesis, multi-component-diagnosis, vitest-inspect, git-bisect, 3-fixes-architectural) sin evidencia en codigo. Coverage 38%.
- [ ] state-machine-patterns/vrf-guard — regex mismatch: Solidity usa `if (duel.status != DuelStatus.ACTIVE) return;` (patron equivalente al de la regla).
- [ ] logging-best-practices: environment-context (no version/commit/region) y fund-action-enum (actions como string literal, no enum centralizado).
- [ ] api-patterns: siwe-nonce-route-handler (auth SIWE via WS, no HTTP), opaque-cursors, ulid-correlation, server-enforced-max-page.
- [ ] code-review: d1-agents-md-compliance y d2-refactor-mapping sin keywords en codigo.
- [ ] typescript-expert: const-derived-types (`as const.*typeof` no usado; repo usa `Object.freeze()` + `satisfies`), turborepo-buildinfo (turbo.json sin `.tsbuildinfo` en outputs).
- [ ] typescript-advanced-types: branded-domain-types (`Brand<T,S>` definido pero no aplicado en DuelId/Address/Amount), abi-const (ABIs via artifacts), type-testing (sin `*.test-d.ts`).
- [ ] zod-4: loose-record y interface-recursive no usados.
- [ ] verification-before-completion: aderyn-static-analysis (aderyn no se menciona en `.sol`).
- [ ] caching-strategies/ttl-jitter — jitter existe (`packages/worker/src/lib/jitter.ts:18`) pero no aplicado en todas las keys de cache.

## Drift (versiones)

- [x] zod-4/zod-version-minimum: package.json `"zod": "^4.4"` — regex de regla espera patch explicito, version real 4.4.x >= 4.3.6 correcto. No es drift real.
- [ ] data-validation-patterns/zod-prototype-pollution: version de Zod requiere verificacion manual de instalacion real.
- [ ] typescript-expert/version: `"typescript": "~6.0.3"` coincide con la regla (6.x estable; TS 7.0 no instalado, correcto para el monorepo).

## Observaciones

- Skills con mejores resultados: analyze-new-repo (100%), clean-architecture (100%), error-handling-patterns (100%), idempotency-patterns (100%), money-decimal-handling (100%).
- Skills candidatas a refactor/siguiente iteracion: clean-code + code-review (violations reales), data-validation-patterns + systematic-debugging (coverage bajo por reglas de proceso no implementadas).
- El reporte se incluye en el PR del run (verificado 2026-08-26).