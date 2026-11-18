# Verify-skills — Grupo patterns (2026-11-18)

PR: #1725 · Branch: `cryptoduels-team/auto-a-skills-patterns-run-11-20261117T0100` · 2 verify sub-agentes (9 + 8 skills), read-only.

## Resumen

- 17 skills verificadas: 17/17 OK tras las correcciones de esta misma run.
- 0 VIOLATION · 0 DRIFT de versión · 3 NOT-IMPLEMENTED detectados por los verificadores → corregidos en `cd0df0721` (los 3 verificados de nuevo a OK).
- Coverage: 17/17 skills con verificación directa contra código (package.json, lockfile, biome.json, tsconfigs, fuentes de worker/shared/web, gates de `scripts/ci-local.mjs`).

## Tabla por skill

| Skill | OK | Viol | NImpl | Drift | Coverage | Estado |
|---|---|---|---|---|---|---|
| data-validation-patterns | ✔ | 0 | 0 | 0 | alta | OK |
| zod-4 | ✔ | 0 | 0 | 0 | alta | OK |
| typescript-advanced-types | ✔ | 0 | 0 | 0 | alta | OK |
| typescript-expert | ✔ | 0 | 0 | 0 | alta | OK |
| money-decimal-handling | ✔ | 0 | 0 | 0 | alta | OK (NImpl corregido) |
| idempotency-patterns | ✔ | 0 | 0 | 0 | alta | OK (NImpl corregido) |
| state-machine-patterns | ✔ | 0 | 0 | 0 | alta | OK |
| error-handling-patterns | ✔ | 0 | 0 | 0 | alta | OK (NImpl corregido) |
| caching-strategies | ✔ | 0 | 0 | 0 | alta | OK |
| logging-best-practices | ✔ | 0 | 0 | 0 | alta | OK |
| analyze-new-repo | ✔ | 0 | 0 | 0 | alta | OK |
| api-patterns | ✔ | 0 | 0 | 0 | alta | OK (deuda cursor-pagination documentada, no oculta) |
| clean-architecture | ✔ | 0 | 0 | 0 | alta | OK |
| clean-code | ✔ | 0 | 0 | 0 | alta | OK |
| code-review | ✔ | 0 | 0 | 0 | alta | OK |
| systematic-debugging | ✔ | 0 | 0 | 0 | alta | OK |
| verification-before-completion | ✔ | 0 | 0 | 0 | alta | OK |

## NOT-IMPLEMENTED detectados y resueltos (evidencia incluida)

- [x] **idempotency-patterns** referenciaba `apps/worker/src/events/event-dedup.ts` (patrón Redis SISMEMBER) — el archivo no existe. Real: `apps/worker/src/events/processed-events.ts` — Set en memoria acotado con `claim()/release()/has()` y eviction rolling (`MAX_PROCESSED_EVENTS = 10_000`). Corregido en `cd0df0721`; la skill documenta el mecanismo real y su trade-off multi-worker.
- [x] **money-decimal-handling** documentaba `bigintReplacer` en `apps/worker/src/ws/serializer.ts` — no existe. Real: el wire format construye payloads con primitivas usando `formatUsdc`/`formatUsdcLocale` (`packages/shared/src/lib/format.ts:62`) antes de montar el `ServerMessage`; regla `bigint-replacer` eliminada de `references/rules.yaml`. Corregido en `cd0df0721`.
- [x] **error-handling-patterns** afirmaba uso universal de `error.cause`; la verificación inicial dio 0 usos, pero el re-grep del fix encontró adopción parcial real: `apps/worker/src/duels/creator.ts:226`, `apps/worker/src/operator/effect-operator-resilience.ts:235`, `apps/worker/src/matchmaking/bot.ts:230,267`, `apps/worker/src/matchmaking/tick.ts:93`. La skill ahora declara "adopción parcial" con esos 4 paths. Corregido en `cd0df0721`.

## VIOLATION

- [x] Ninguna.

## DRIFT

- [x] Ninguno de versión. Notas no bloqueantes: Effect repo pin 4.1.2 vs latest 4.1.4 (mismo major, sin migración necesaria) y TanStack Query pin 5.107.1 vs latest 5.108.0 — documentados en las skills, no requieren acción.

## Deuda documentada (intencional, no es drift)

- [x] `api-patterns/opaque-cursors`: `apps/worker/src/infra/cursor-pagination.ts` usa `btoa(JSON.stringify(...))` (parseable, no-keyset). La regla (warn) fija el estado real como deuda documentada; la migración a HMAC/blob/servidor es trabajo de código fuera de esta run.
- [x] Stripe idempotency docs no re-fetcheables en esta run (motores rate-limited): claims conservados desde la referencia propia de la skill, marcados para re-verificación manual.

## Gates en el momento del reporte

- [x] `pnpm validate:skills` — OK (128 skills, 0 dead targets, 0 empty targets)
- [x] `pnpm test:skills` — 93/93 pass
- [x] `pnpm lint` (Biome) — OK
- [x] `check-rules` report-only — 0 stale nuevos, 0 unresolved

## Deja-verificación pendiente (para la próxima run)

- [ ] Re-verificar `references/stripe-pattern.md` de idempotency-patterns con URL viva de docs.stripe.com.
- [ ] `caching-examples.md`: módulos `balance-cache`/`config-cache` siguen marcados como plantillas no implementadas.
- [ ] `pino-timestamp-default` (warn): el logger del worker sigue dependiendo del `timestamp` del wide event en lugar de `pino.stdTimeFunctions.isoTime` — hueco real de código, no de skill.
