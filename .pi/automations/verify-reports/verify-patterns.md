# Verify-skills — Grupo patterns (2026-09-29)

Run automatizado `update-skills --deep --group patterns` (refresh semanal preventivo).
Ejecución: `verify-skills --no-agents` en 3 porciones (sub-agentes read-only), 126+ reglas
verificadas contra el código real del repo. Total grupo: 17 skills.

Leyenda: OK = regla cumplida · NImpl = no implementada · Viol = violación · Drift = regla mal
apuntada · Unk = llm-eval sin evaluar inline · Coverage = OK/(reglas evaluables).

## Tabla consolidada

- [ ] analyze-new-repo — 8 OK · 0 Viol · 0 NImpl · 0 Drift · 0 Unk · 100% · Completo
- [ ] api-patterns — 6 OK · 0 Viol · 2 NImpl · 1 Drift · 0 Unk · 75% · Parcial
- [x] caching-strategies — 10 OK · 0 Viol · 0 NImpl · 0 Drift · 0 Unk · 100% · Completo
- [ ] clean-architecture — 9 OK · 1 Viol · 0 NImpl · 0 Drift · 0 Unk · 90% · Violation (falso positivo)
- [ ] clean-code — 4 OK · 1 Viol · 0 NImpl · 0 Drift · 6 Unk · 80% · Violation
- [ ] code-review — 12 OK · 2 Viol · 0 NImpl · 0 Drift · 0 Unk · 86% · Violation (1 FP)
- [ ] data-validation-patterns — 10 OK · 1 Viol · 1 NImpl · 0 Drift · 0 Unk · 83% · Parcial
- [x] error-handling-patterns — 10 OK · 0 Viol · 0 NImpl · 0 Drift · 0 Unk · 100% · Completo
- [x] idempotency-patterns — 9 OK · 0 Viol · 0 NImpl · 0 Drift · 0 Unk · 100% · Completo
- [ ] logging-best-practices — 7 OK · 0 Viol · 3 NImpl · 0 Drift · 0 Unk · 70% · Parcial
- [ ] money-decimal-handling — 8 OK · 0 Viol · 2 NImpl · 0 Drift · 0 Unk · 80% · Parcial
- [ ] state-machine-patterns — 8 OK · 0 Viol · 2 NImpl · 0 Drift · 0 Unk · 80% · Completo
- [ ] systematic-debugging — 8 OK · 0 Viol · 2 NImpl · 0 Drift · 0 Unk · 80% · Completo
- [ ] typescript-advanced-types — 8 OK · 0 Viol · 1 NImpl · 0 Drift · 0 Unk · 89% · Completo
- [ ] typescript-expert — 8 OK · 0 Viol · 2 NImpl · 0 Drift · 0 Unk · 80% · Completo
- [ ] verification-before-completion — 7 OK · 0 Viol · 3 NImpl · 0 Drift · 0 Unk · 70% · Parcial
- [ ] zod-4 — 12 OK · 0 Viol · 4 NImpl · 0 Drift · 0 Unk · 75% · Parcial

## Violations (6)

- [ ] **clean-architecture / domain-no-framework** — severity: error —
  `apps/web/src/shared/lib/schedule-after-response.ts:1` (`import { after } from 'next/server'`),
  también `apps/web/app/api/auth/nonce/route.ts:2` y `apps/web/proxy.ts:21`.
  Análisis: el target `**/*.ts` es global y captura infraestructura (route handler, middleware,
  lib compartida), no solo la capa de dominio → falso positivo por scope. Decisión: ajustar el
  target de la regla a la capa de dominio.
- [ ] **clean-code / max-file-lines** — severity: error — archivos fuente >400 líneas:
  `apps/worker/src/duels/state.ts:449`, `apps/worker/src/duels/duel-reaper.ts:440`,
  `apps/worker/src/bootstrap.ts:425`, `apps/worker/src/events/listener.ts:412`.
  Además 50+ archivos de test >400 (el límite documentado para tests es 800):
  `contracts/test/skill-games.test.ts:1172`, `contracts/test/CryptoDuelsVault.test.ts:1013`,
  `apps/web/src/duels/hooks/useDuelOnChainResolver.test.ts:780`, `apps/web/src/ws/hooks/useWebSocket.test.ts:715`,
  `apps/worker/src/ws/commands/join-queue.test.ts:835`.
- [ ] **code-review / d1-base64-obfuscation** — severity: error —
  `apps/worker/src/infra/cursor-pagination.ts:34` (`JSON.parse(atob(cursor))`).
  Análisis: decodificación legítima de cursor paginado, no ofuscación → falso positivo;
  el regex `atob\s*\(` no distingue uso legítimo.
- [ ] **code-review / d2-dead-code** — severity: warn —
  `packages/shared/src/types/brands.test-d.ts:16` ("Kept as a TODO to move game-result types...").
  Es un TODO real en un type-level test (los otros 2 matches son `0xXXXX...` y "que TODO archivo").
- [ ] **data-validation-patterns / zod-v4-top-level-formats** — severity: warn —
  `packages/shared/src/env/env-schema.ts:127-129` usa `z.string().url()` en vez del top-level `z.url()`.
- [ ] **logging-best-practices / heartbeat-no-log** — severity: warn —
  `apps/worker/src/ws/heartbeat.ts:66` loguea `heartbeat:terminated`; los matches de
  `logger.*pong` provienen de `apps/worker/src/ws/pong-handlers.ts:187,252,283,358` (juego Pong,
  no heartbeat WS) → falso positivo; la regla necesita scope más preciso.

## NOT_IMPL (20)

Evidencia verificada contra código real; falsos positivos ya descartados por los verificadores.

- [ ] api-patterns / cursor-pagination — sin `cursor|nextCursor|hasMore` en `apps/web/src/**` (la paginación usa page-number en `apps/web/src/history/lib/pagination-math.ts:38`)
- [ ] api-patterns / opaque-cursors — sin Base64/opaque en la capa UI
- [ ] data-validation-patterns / env-validation — `apps/worker/src/config/env-validator.ts` usa regex + `required()`/`optional()`, no `z.object()`
- [ ] logging-best-practices / wide-event — `WideEvent` definido en `apps/worker/src/logger.ts:193` pero sin uso en producción (case mismatch `wideEvent`)
- [ ] logging-best-practices / redact-signatures — sin `redact.*signature` en `apps/worker/src/`
- [ ] logging-best-practices / pino-v10 — ningún `package.json` declara `pino` (logger wrapper propio + console)
- [ ] money-decimal-handling / remainder-last — sin patrón `total - a - b` explícito en producción
- [ ] money-decimal-handling / bigint-replacer — `bigIntReplacer` es interno de `apps/worker/src/logger.ts:29`, no export reutilizable
- [ ] state-machine-patterns / exhaustive-switch — se usa `exhaustive(state: never)` en `apps/web/src/wallet/types.ts:51`, no `const _exhaustive: never`
- [ ] state-machine-patterns / wallet-ui-useReducer — `apps/web/src/wallet/` no usa `useReducer` (Wagmi + React Query)
- [ ] systematic-debugging / vitest-inspect — sin `--inspect` en ningún test
- [ ] systematic-debugging / git-bisect — sin `git bisect` en ningún `.sh`
- [ ] typescript-advanced-types / abi-const — ABIs desde artifacts JSON o `parseAbi()`, sin `as const`
- [ ] typescript-expert / const-derived-types — `type Config = typeof config` sin `as const` en la misma línea (`apps/worker/src/config/env-validator.ts:1`)
- [ ] verification-before-completion / stryker-mutation-score — `apps/worker/stryker.config.json` tiene `thresholds.break: 100` pero no `mutation.score` >= 80
- [ ] verification-before-completion / aderyn-static-analysis — sin referencias a `aderyn` en `contracts/**/*.sol` (es tool de CI externa)
- [ ] zod-4 / loose-record — sin `looseRecord|partialRecord` en el repo
- [ ] zod-4 / stringbool-env — sin `z.stringbool()` en `packages/shared/src/env.ts`
- [ ] zod-4 / interface-recursive — sin `z.interface(` en el repo
- [ ] zod-4 / validate-hot-path — sin `z.validate(` en `apps/worker/src/**` (hay `z.compile` en `apps/worker/src/index.ts:1`)

## Drift (1)

- [ ] api-patterns / siwe-nonce-route-handler — target `apps/web/src/app/api/auth/nonce/**/*.ts` no existe; la ruta real App Router es `apps/web/app/api/auth/nonce/route.ts` (sin `src`). El comportamiento esperado (GET route handler) sí se cumple en el archivo correcto → corregir el target en `references/rules.yaml`.

## Unknowns (llm-eval no evaluados inline)

- [ ] clean-code — `no-magic-numbers`, `english-identifiers`, `no-emoji-ui`, `semantic-html`, `bug-fix-first-test`, `test-title-meaningful` (6 reglas llm-eval requieren evaluación por agente; `--no-agents` las deja UNKNOWN)

## Checks de la automatización

- [x] skill-sync ejecutado (`sync.mjs`) — AGENTS.md en sincronía (`--check` OK)
- [x] `pnpm run validate:skills` — 127 skills · 114 rules.yaml · 1564 reglas · OK
- [x] Artefactos de research descartados del worktree antes del commit
- [ ] Fallo ambiental: `validate:skills` falló por `yaml` ausente en `node_modules`; resuelto con `pnpm install --ignore-scripts --prefer-offline`
