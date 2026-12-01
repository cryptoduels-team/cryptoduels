# Verify-skills — Grupo backend (2026-12-01)

Ejecución verify-skills sobre las 13 skills del grupo backend, en 2 porciones (7+6), inline `--no-agents`, read-only.
Base: PR #1781 (refresh deep update-skills --deep --group backend, commit e35a3e55d).
Mecánico: `pnpm check:rules` → 959 reglas evaluadas, 0 stale, 0 unresolved.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| concurrency-patterns | 13 | 1 | 0 | 0 | 0 | 93% (13/14) | Violation |
| dependency-injection-node | 14 | 0 | 0 | 0 | 0 | 100% (14/14) | Completo |
| duel-state-recovery | 19 | 0 | 0 | 0 | 0 | 100% (19/19) | Completo |
| event-driven-architecture | 14 | 0 | 0 | 0 | 0 | 100% (14/14) | Completo |
| latency-critical-systems | 9 | 0 | 0 | 0 | 0 | 100% (9/9) | Completo |
| matchmaking-engine | 19 | 0 | 0 | 0 | 0 | 100% (19/19) | Completo |
| message-protocol-design | 18 | 0 | 0 | 0 | 0 | 100% (18/18) | Completo |
| on-chain-event-listener | 18 | 0 | 0 | 0 | 0 | 100% (18/18) | Completo |
| operator-wallet-management | 24 | 0 | 0 | 0 | 0 | 100% (24/24) | Completo |
| redis-patterns | 20 | 0 | 0 | 0 | 0 | 100% (20/20) | Completo |
| resilience-patterns | 17 | 0 | 0 | 0 | 0 | 100% (17/17) | Completo |
| saga-orchestration | 18 | 1 | 0 | 0 | 0 | 95% (18/19) | Violation (warn) |
| ws-protocol | 20 | 1 | 0 | 0 | 0 | 95% (20/21) | Violation |

Totales: 13/13 skills verificadas; 223 OK / 3 violations (2 error preexistentes + 1 warn semántica nueva) / 0 NOT_IMPL / 0 drift de versiones (todas las reglas `version` y `config` de pins contra `apps/worker/package.json` pasan). Ninguna violation es regresión de este PR.

## Hallazgos abiertos

- [ ] `concurrency-patterns/abort-signal-timeout` (error) — `apps/worker/src/infra/otel.ts:170` — `Promise.race` en el flush OTLP de shutdown; reemplazar por Effect.timeout/AbortSignal (preexistente, atenuado: no fund-adjacent, clearTimeout en finally)
- [ ] `ws-protocol/no-client-json-ping` (error) — `apps/worker/src/ws/schemas.ts:122-125,251` + `handlers.ts:356` — ping JSON app-layer existe; decidir: quitarlo del protocolo o actualizar la regla (preexistente; posible funcionalidad intencional no documentada)
- [ ] `dependency-injection-node/asynclocalstorage-injectable` (warn) — `apps/worker/src/infra/async-context.ts:35` — AsyncLocalStorage como singleton de módulo, no inyectado; inyectarlo o rescalar la regla (nuevo, semántico)
- [ ] `saga-orchestration/effect-floor` (warn) — `rules.yaml` espera `4.1.2` vs pin real `4.1.4` — sync del rules.yaml (SKILL.md ya corregido el 30-nov)
- [ ] `duel-state-recovery/retry-rpc-failures` — `expect: "withRetry"` solo aparece en comentarios (`infra/effect-retry.ts:2`); el retry real es Effect-based — actualizar expect (nuevo)
- [ ] `event-driven-architecture/typed-event-bus` — target/expect mal acoplados (emits de dominio no viven en `event-bus.ts`); riesgo de NOT_IMPL espuria en cada corrida — apuntar a `DomainEvents`/`TypedEventBus` o `target: events/**` (nuevo)
- [ ] `concurrency-patterns/fencing-token-funds` (note) — nota dice NO-GO pero `apps/worker/src/concurrency/fencing-token.ts` existe y está wired (`fencing-token-wired.test.ts:85`) — actualizar a GO (traspasada)

## Traspasado desde el run anterior (2026-11-24)

- [x] `saga-orchestration/compensation-guarded-by-receipt` (error) — RESUELTO: skill actualizada en el refresh 2026-11-30; ya no aparece en este run
- [x] `saga-orchestration/create-duel-tx-timeout` (NOT_IMPL, warn) — RESUELTO: 0 NOT_IMPL en este run
- [x] `redis-patterns/rate-limit-ttl` (note, deuda HSET sin PEXPIRE) — RESUELTO: `PEXPIRE` en `apps/worker/src/infra/gcra-lua.ts:64`, test `rate-limit-gateway.test.ts:328`
- [x] Falsos positivos descartados el 24-11 (no-hardcoded-gas, ws-dep-version, retry mecanismo) — siguen descartados
- [ ] `concurrency-patterns/abort-signal-timeout` — SIGUE ABIERTO desde 2026-11-24: tensión skill↔código en otel.ts:170
- [ ] `ws-protocol/no-client-json-ping` — SIGUE ABIERTO desde 2026-11-24: decisión de producto pendiente (app-layer ping vs skill)
- [ ] `saga-orchestration/effect-floor` — SIGUE ABIERTO desde 2026-11-24: rules.yaml quedó en 4.1.2
- [ ] `redis-patterns/stream-trim` (note) — PARCIAL desde 2026-11-24: `XADD ... MAXLEN ~ 1000` en `Notifications/outbox.ts:22,97`, sigue sin consumer group
- [ ] `operator-wallet-management/inflight-persist-unwired` (note) — SIGUE ABIERTA: gap reservado en `nonce-queue.ts:182` (documentado como API reservada)

## Reglas STALE nuevas

0 — ninguna (mecánico: `pnpm check:rules` 959 evaluadas, 0 stale, 962 no-grep skipped). Drift semántico nuevo detectado por verify (no mecánico): `duel-state-recovery/retry-rpc-failures`, `event-driven-architecture/typed-event-bus`, y la violación semántica `dependency-injection-node/asynclocalstorage-injectable` — listados en Hallazgos abiertos.
