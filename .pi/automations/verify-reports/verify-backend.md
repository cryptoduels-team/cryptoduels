# Verify-skills — Grupo backend (2026-09-29)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.

Ejecutado con `verify-skills --no-agents --group backend` en 2 sub-agentes de verificacion
(porcion A: 6 skills, porcion B: 6 skills). Read-only — no se edito codigo ni skills.

## Tabla resumen

- [x] concurrency-patterns — 15 reglas: 14 OK / 0 Viol / 1 NImpl / 0 Drift — coverage 93% — Parcial
- [x] dependency-injection-node — 10 reglas: 8 OK / 0 Viol / 2 NImpl / 0 Drift — coverage 80% — Parcial
- [ ] duel-state-recovery — 16 reglas: 10 OK / 0 Viol / 6 NImpl / 0 Drift — coverage 62% — Parcial
- [x] event-driven-architecture — 12 reglas: 10 OK / 0 Viol / 2 NImpl / 0 Drift — coverage 83% — Parcial
- [ ] matchmaking-engine — 14 reglas: 10 OK / 2 Viol / 2 NImpl / 0 Drift — coverage 71% — VIOLATION
- [ ] message-protocol-design — 16 reglas: 10 OK / 1 Viol / 5 NImpl / 0 Drift — coverage 62% — VIOLATION
- [x] on-chain-event-listener — 11 reglas: 9 OK / 0 Viol / 1 NImpl / 1 Drift* — coverage 90% — Completo (*drift deliberado, ver nota)
- [x] operator-wallet-management — 14 reglas: 8 OK / 0 Viol / 2 NImpl / 2 Unk — coverage 80% — Completo
- [x] redis-patterns — 14 reglas: 10 OK / 0 Viol / 1 NImpl / 3 Unk — coverage 91% — Completo
- [ ] resilience-patterns — 15 reglas: 7 OK / 0 Viol / 3 NImpl / 2 Unk — coverage 70% — Parcial
- [x] saga-orchestration — 13 reglas: 10 OK / 0 Viol / 0 NImpl / 1 Unk — coverage 100% — Completo
- [x] ws-protocol — 15 reglas: 13 OK / 0 Viol / 0 NImpl / 1 Drift — coverage 93% — Completo

Totales: 12 skills, 165 reglas, 0 fallos de sub-agentes.

## VIOLATION (3, severidad error)

- [x] `matchmaking-engine / on-chain-induel-check` — check on-chain `inDuel` previo a createDuel no encontrado en source de matchmaking; solo aparece en tests/bot-recovery-scan (`apps/worker/src/matchmaking/**`, grep `inDuel` vacio en source) **(fixed 74e9dbe4)**
- [x] `matchmaking-engine / notify-after-redis-write` — patron `player:` de notificacion WS post-Redis no encontrado en source de matchmaking (solo en `queue-reconcile.test.ts`) **(already-ok)**
- [x] `message-protocol-design / envelope-fields` — `WsEnvelopeSchema` no tiene campo `ts` ni `data`, y usa `correlationId` en lugar de `cid` (`packages/shared/src/schemas/ws-messages.ts:73-86`) **(regla actualizada)**

## NOT_IMPL (15 con evidencia)

- [x] `concurrency-patterns / p-limit-reject-on-clear` — `clearQueue` no se usa; decision explicita documentada en comentario: `apps/worker/src/infra/bulkhead.ts:113` (`// Do NOT call limiter.clearQueue()`) **(decisión en regla)**
- [x] `dependency-injection-node / deps-object-3-plus` — objetos `Deps` tipados 3+ deps solo existen en `ws/*`; resto del worker usa positional/destructured args (grep `Deps` solo matchea `apps/worker/src/ws/**`) **(regla actualizada)**
- [x] `dependency-injection-node / interfaces-minimal` — no existen interfaces `WsServerDeps`/`HandlerDeps` nombradas exportadas **(regla actualizada)**
- [x] `duel-state-recovery / chunked-replay` — constante `CHUNK_SIZE` no existe en source; solo en `apps/worker/src/events/listener-strict.test.ts:235` **(fixed ef89f13a)**
- [x] `duel-state-recovery / sort-by-block-index` — `getLogs` en `listener.ts` sin sort explicito por blockNumber+logIndex (asume orden RPC) **(fixed ef89f13a)**
- [x] `duel-state-recovery / vrf-recovery-readcontract` — `readContract` para VRF recovery solo en mocks de test, no en source **(fixed ef89f13a)**
- [x] `duel-state-recovery / recovery-timeout` — `120_000` solo en tests (`duel-reaper-test-helpers.ts:17`, `duel-reaper.bdd.test.ts`), no en source **(fixed ef89f13a)**
- [x] `duel-state-recovery / safe-block-tag` — el codigo usa `latest - margin`, no `safe`; test lo hace explicito: `listener-recovery-strategy.test.ts:41` "Must request 'latest', not 'safe'" **(decisión en regla)**
- [x] `event-driven-architecture / event-names` — regex de emit en `event-bus.ts` no matchea; los emits reales estan en handlers (`events/commands/created.ts:103`, `commands/resolved.ts:62`, `skill-handlers.ts:84,176`) — posible target de regla mal apuntada **(regla actualizada)**
- [x] `event-driven-architecture / readonly-payloads` — `Readonly<T>` no usado en firmas de handlers reales (solo en tests) **(fixed 74e9dbe4)**
- [x] `matchmaking-engine / idempotency-key` — `idempotencyKey` no encontrado en `apps/worker/src/matchmaking/**` **(regla actualizada)**
- [x] `message-protocol-design / correlation-id-requests` — campo real es `correlationId` (`ws-messages.ts:86`), la regla espera `cid` — mismatch de nombre **(regla actualizada)**
- [x] `message-protocol-design / error-code-format` — no hay codigos de error estandarizados (4001/4010) en `packages/shared/**`; solo `code?: string` generico (`types/result.ts:34`) **(fixed 74e9dbe4)**
- [x] `message-protocol-design / serialize-once-broadcast` — `JSON.stringify` se llama por destino, sin reutilizar (6 call sites: `handlers.ts:147,239`, `saga/dlq.ts:79`, `server.ts:195`, `sessions.ts:73,86`) **(already-ok)**
- [x] `resilience-patterns / rpc-fallback-transport` — transporte RPC single-endpoint sin fallback multi-provider (`operator/clients.ts:107,122,140`) **(fixed ef89f13a)**
- [x] `resilience-patterns / hard-watchdog` — `process.exit` solo en env-validator (`config/env-validator.ts:24,55,67`), no como watchdog de shutdown drainingSeconds-2s **(fixed ef89f13a)**
- [x] `on-chain-event-listener / secure-block-tag` — uso deliberado de `latest - margin` en vez de `safe` (Ronin OP Stack `safe` lags 5-6 min): `listener-safe-block-tag.test.ts:49`, `listener-recovery-strategy.ts:43`. **Decision documentada — candidata a actualizar la regla, no el codigo** **(decisión en regla)**
- [x] `operator-wallet-management / stuck-recovery-sequential` — patron `stuck` solo en test (`nonce-queue-mutation-coverage.test.ts:288`), no en source **(fixed ef89f13a)**
- [x] `operator-wallet-management / polling-interval-post-l2` — `250ms` de polling no configurado explicitamente en source de operator **(fixed ef89f13a)**
- [x] `redis-patterns / multi-exec-atomicity` — `.multi()`/MULTI/EXEC no usado en source; se usan pipelines (atomicidad via Lua) **(decisión en regla)**

## Drift de versiones detectado

- [x] `ws-protocol` — rules.yaml espera `ws@^8.22.0` pero `apps/worker/package.json:34` pinnea `ws@^8.21.3` (0.0.7 bajo el minimo de la regla actualizada). **Requiere decision: bump de dependencia o relax de la regla** **(regla actualizada)**
- [x] `redis-patterns` — `ioredis@^6.0.0` cumple `ioredis@6` (falso positivo descartado)

## Falsos positivos descartados

- [x] `operator-wallet-management / estimate-before-nonce` — anti-pattern NO se cumple (el flujo correcto volume-cap → estimateGas → nonce → send esta implementado en `volume-cap.ts:7-8`)
- [x] `operator-wallet-management / key-storage-env` — no hay hardcode en source; los matches son setup de tests
- [x] `redis-patterns / redis-dep-version` — `^6.0.0` satisface semver `6.x`

## Notas de verificacion

- Sin fallos de sub-agentes: ambas porciones completaron (2/2).
- Las VIOLATION y NOT_IMPL son preexistentes al codigo (no introducidas por este refresh de skills).
- Requieren decision humana: bump `ws` a 8.22.0, y actualizar o mantener la regla `secure-block-tag` (deliberada).