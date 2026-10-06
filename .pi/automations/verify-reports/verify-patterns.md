# Verify-skills — Grupo patterns (2026-10-06)

Run: update-skills --deep --group patterns · PR branch `cryptoduels-team/auto-a-skills-patterns-run-4-20261006T0000` · commit `65c8707d` (skills refresh) + este commit (reporte).
Método: 3 subagentes verify-skills inline (`--no-agents`), porciones 6/6/5 skills, read-only.

## Resumen por skill

- [x] analyze-new-repo — 8 OK / 0 Viol / 0 NImpl — Coverage 100% — Completo
- [x] api-patterns — 8 OK / 0 Viol / 2 NImpl — Coverage 80% — Parcial (1 target stale + 1 regex false positive; ver NOT_IMPL)
- [x] caching-strategies — 7 OK / 0 Viol / 1 NImpl — Coverage 78% — Parcial
- [x] clean-architecture — 8 OK / 0 Viol / 0 NImpl — Coverage 89% — Parcial (regla never-serialize-bigint: regex demasiado amplia, FP descartado)
- [x] clean-code — 3 OK / 0 Viol / 4 Unk — Coverage 50% — OK (4 reglas llm-eval semánticas no ejecutables inline)
- [x] code-review — 3 OK / 1 Viol válida / 1 NImpl / 2 Unk — Coverage 43% — Requiere seguimiento (ver VIOLATIONS)
- [x] data-validation-patterns — 8 OK / 0 Viol / 1 NImpl — Coverage 100% — OK
- [x] error-handling-patterns — 7 OK / 0 Viol / 2 NImpl — Coverage 78% — OK
- [x] idempotency-patterns — 8 OK / 0 Viol / 0 NImpl — Coverage 100% — OK
- [x] logging-best-practices — 8 OK / 0 Viol / 1 NImpl / 1 Unk — Coverage 89% — OK
- [x] money-decimal-handling — 8 OK / 0 Viol / 1 NImpl — Coverage 89% — OK
- [x] state-machine-patterns — 8 OK / 0 Viol / 2 NImpl — Coverage 89% — Parcial (XState v5 y useReducer wallet: reglas documentan objetivo no implementado)
- [x] systematic-debugging — 6 OK / 0 Viol / 2 NImpl — Coverage 75% — Parcial (reglas de proceso, no de código)
- [x] typescript-advanced-types — 8 OK / 0 Viol / 0 NImpl — Coverage 100% — Completo
- [x] typescript-expert — 6 OK / 0 Viol / 1 NImpl — Coverage 86% — Completo (1 regex false negative documentado)
- [x] verification-before-completion — 8 OK / 0 Viol / 2 NImpl — Coverage 80% — Completo
- [x] zod-4 — 11 OK / 0 Viol / 3 NImpl — Coverage 79% — Parcial (features Zod 4.6 aún no usadas en código: loose-record, overwrite, z.interface)

## VIOLATIONS (1 válida — resuelta en este PR)

- [x] `code-review/d1-wide-event-missing` (severity: error) — llamadas `console.*` en código de producción:
  - `apps/worker/src/infra/pubsub.ts:98` → migrado a `logger.error`, `:149` → `logger.warn`, `:167` → `logger.error` (round-2 advisories, este PR)
  - `apps/worker/src/logger.ts:173,187,199` (`console.warn` en fallos de `WORKER_LOG_FILE`)
  - Nota: las de `logger.ts` son fallback intencional cuando el logger no puede loguear (fail-safe de logging); las de `pubsub.ts` resuelto en este PR (round-2 advisories): pubsub.ts migrado a logger pino; los console.warn de logger.ts son fallback fail-safe intencional y quedan documentados.

## Falsos positivos descartados (verificados contra código)

- [x] `clean-architecture/never-serialize-bigint` — regex `Response\.json({[^}]*}` demasiado amplia; `rate-limit.ts:161` no serializa BigInt.
- [x] `code-review/d3-empty-catch` — `catch {}` en `create-duel-saga.property.test.ts:278` es un test que fija una regresión intencionalmente.
- [x] `code-review/d1-casino-terminology` — match contra el propio test de prohibición (`no-casino-strings.test.ts`), no uso real.
- [x] `api-patterns/duel-id-anti` — colisión regex con `generateUlidBranded` (utilidad ULID, no generator de duel IDs).
- [x] `zod-4/treeify-error` — `error.format()` solo en comentario de `zod-errors.ts:5` que documenta lo reemplazado; el código usa `z.treeifyError()`/`z.prettifyError()`.

## NOT_IMPL (pre-implementation, sin contradicción skill↔código)

- [ ] api-patterns/server-enforced-max-page — `pagination-math.ts:38` aplica floor (`Math.max(1, pageSize)`), no techo máximo de página.
- [ ] api-patterns/siwe-nonce-route-handler — target stale: la ruta real es `apps/web/app/api/auth/nonce/route.ts` (existe y cumple el intent); corregir el path en rules.yaml en el próximo refresh.
- [ ] caching-strategies/balance-not-cache — regla dormida: sin matches del anti-patrón (OK) pero tampoco del patrón positivo.
- [ ] data-validation-patterns/looseObject — sin uso de `looseObject` en packages/shared.
- [ ] error-handling-patterns/cause-chain — `new Error(..., { cause })` con 1 solo uso (`creator.ts:190`); convención por debajo del umbral.
- [ ] error-handling-patterns/result-type — sin `neverthrow`/Result en domain worker.
- [ ] logging-best-practices/async-local-storage-context — sin `AsyncLocalStorage` en apps/worker/src.
- [ ] money-decimal-handling/usdc-formatter-es-ES — sin `Intl.NumberFormat('es-ES')` en apps/web/src.
- [ ] state-machine-patterns/xstate-v5 — XState ^5.33.2 está en package.json pero producción usa máquinas custom (`duel-state-machine.ts`); regla documenta objetivo, no realidad.
- [ ] state-machine-patterns/wallet-ui-useReducer — wallet UI usa estado plano, no `useReducer`.
- [ ] systematic-debugging/single-hypothesis y vitest-inspect — reglas de proceso sin huella de código esperable.
- [ ] typescript-expert/const-derived-types — regex multilinea no dispara; el patrón existe (`duel.ts:6-7`). Falso negativo documentado.
- [ ] verification-before-completion/aderyn-static-analysis — herramienta CI, no embedded en .sol.
- [ ] zod-4/loose-record, overwrite-normalization, interface-recursive — APIs Zod 4.6 aún no usadas en el repo.

## UNKNOWN (llm-eval, no ejecutables inline)

- [ ] clean-code: no-magic-numbers, english-identifiers, no-emoji-ui, semantic-html (4 reglas semánticas).
- [ ] code-review: d2-jscpd-dead-code, d2-jscpd-semantic-clone (requieren el gate jscpd real, no grep).
- [ ] logging-best-practices/environment-context — evidencia parcial (`bootstrap.ts:58`), no sistemática.

## Notas de entorno

- [x] Validador `scripts/skills/validate-skills.mjs`: 4 fallos introducidos por este run corregidos antes del commit (escapes YAML en clean-architecture/logging-best-practices/verification-before-completion; target clean-code/semantic-duplication). Queda 1 FAIL preexistente fuera del grupo: `next-upgrade/config-typegen` (target `apps/web/next-env.d.ts` no existe) — deuda del grupo frontend, no bloquea este PR.
- [x] skill-sync: AGENTS.md en sync (126/127 skills; 1 auto_invoke=false esperado).
