# Verify-Skills Report — Grupo backend (2026-09-08)

Ejecución: verify-skills inline (--no-agents), 3 porciones paralelas, read-only.
PR asociado: chore(skills) update backend group (deep refresh 2026-09-08).
Target de verificación: código real de `apps/worker/` y `packages/shared/`.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| ws-protocol | 14 | 0 | 1 | 0 | 0 | 93% | Completo |
| message-protocol-design | 11 | 0 | 2 | 0 | 2 | 73% | Parcial |
| operator-wallet-management | 9 | 0 | 5 | 0 | 0 | 64% | Parcial |
| on-chain-event-listener | 9 | 0 | 3 | 0 | 0 | 75% | Parcial |
| duel-state-recovery | 11 | 0 | 5 | 0 | 0 | 69% | Parcial |
| resilience-patterns | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| dependency-injection-node | 9 | 0 | 0 | 0 | 0 | 100% | Completo |
| vitest-worker-testing | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| redis-patterns | 12 | 0 | 1 | 0 | 0 | 92% | Completo |
| matchmaking-engine | 12 | 0 | 2 | 0 | 0 | 86% | Completo |
| concurrency-patterns | 9 | 0 | 4 | 0 | 0 | 69% | Parcial |
| event-driven-architecture | 10 | 0 | 1 | 0 | 0 | 91% | Completo |
| saga-orchestration | 10 | 0 | 2 | 0 | 0 | 77% | Completo |

Totales: 135 OK | 0 VIOLATION reales | 27 NOT_IMPL (18 falsos positivos por naming/target, 9 gaps reales) | 0 DRIFT | 2 UNKNOWN.

## VIOLATION (0 reales)

- [x] saga-orchestration/observer-flows-no-saga-state — VERIFICADO como falso positivo: la regla anti-pattern targetea `apps/worker/src/**/*.ts` con literal `saga` y matchea la implementación del saga mismo (`ws/saga/`). Los flujos observer (withdraw/cancel en `events/balance-handlers.ts`) NO crean saga state. Acción recomendada: ajustar target de la regla a `ws/saga/` o archivos observer específicos.

## NOT_IMPL — Gaps reales (verificados contra código)

- [ ] matchmaking-engine/tick-interval: `tick.ts` hardcodea `setInterval(500)` sin constante configurable (regla esperaba `TICK_INTERVAL`).
- [ ] concurrency-patterns/vrf-double-check: no hay re-fetch del status VRF dentro del mutex (literal `awaiting_vrf` ausente en `src/**`).
- [ ] concurrency-patterns/p-limit-reject-on-clear: no hay cleanup/reject de colas p-limit en graceful shutdown.
- [ ] concurrency-patterns/in-flight-dedupe: el patrón existe (`concurrency/in-flight-dedupe.ts` con `Set`) pero bajo otro nombre del esperado por la regla — renombrar regla o constate.
- [ ] operator-wallet-management/volume-cap: no se encontró constante `MAX_CREATE_DUEL_PER_HOUR` (el volume cap existe con otra nomenclatura — `volume-cap.ts` — confirmar naming).
- [ ] operator-wallet-management/stuck-recovery-sequential + inFlight persistence: recovery de txs stuck y persistencia inFlight no localizados en `operator/` con el naming esperado.
- [ ] duel-state-recovery/siwe-require-canonical: `requireCanonical` ausente en worker (0 matches) — validar si aplica a la capa de auth del worker.
- [ ] saga-orchestration/vrf-timeout-120s: no hay timeout VRF dedicado; depende del saga timeout global (`config/saga.ts`).
- [ ] on-chain-event-listener/ws-api-key: la API key viaja como query param (`clients.ts:139`, `apiKey=...`), la regla espera header `X-API-Key` — decidir transporte y alinear regla/código.

## NOT_IMPL — Falsos positivos (descartados tras verificación)

- [x] ws-protocol/generateNonce — funcionalidad presente (`nonceManager.generate()` en `server.ts:194`), naming distinto.
- [x] message-protocol-design/request-timeout — `CLIENT_REQUEST_TIMEOUT_MS = 10_000` en `useWebSocket.ts:25`; el patrón grep no matchea `10_000`.
- [x] message-protocol-design/checksum-addresses — gap autodocumentado en rules.yaml (normalize-address solo lowercases).
- [x] operator-wallet-management/rbf-hard-cap — cap existe como `GAS_FEE_CAP = parseGwei('200')` (`effect-operator-resilience.ts:49`).
- [x] operator-wallet-management/key-rotation — regla NO-GO autodocumentada (Vault no expone setOperator).
- [x] on-chain-event-listener/checkpoint-after-batch — checkpoint vive en `infra/checkpoint-store.ts` (target de regla demasiado estrecho).
- [x] duel-state-recovery/chunked-replay — `getChunkSize()` en `block-sweeper.ts:30` (naming distinto).
- [x] duel-state-recovery/retry-rpc-failures — reemplazado por Effect retry (`infra/effect-retry.ts`); artefacto de la migración Effect-TS.
- [x] duel-state-recovery/polling-interval — config `eventsPollIntervalMs` (naming distinto).
- [x] duel-state-recovery + on-chain-event-listener/GETLOGS_BATCH_SIZE — split de getLogs implementado con otra nomenclatura (chunking 200 bloques).
- [x] matchmaking-engine/player-lock-setnx — mutex en capa WS (`ws/commands/join-queue.ts:86`), no en `matchmaking/`.
- [x] concurrency-patterns/operator-nonce-serialize — clase `NonceQueue` (`operator/nonce-queue.ts:40`).
- [x] event-driven-architecture/event-names — eventos son PascalCase (`DuelCreated` etc.); el literal grep era innecesario.
- [x] saga-orchestration/structured-logs-funds — logging estructurado via `wideLogger.operatorTx()` (`create-duel-compensate.ts:266`).
- [x] resilience-patterns/effect-resilience-path — regla tipo `note`; `wrapWithResilience` SÍ existe y está activo (`effect-rpc-layer.ts:374`, `clients.ts:117`).
- [x] redis-patterns/stream-trim — regla tipo `note` NO-GO: no hay Redis Streams en uso (correcto por diseño).
- [x] ws-protocol heartbeat 4008 / fire-and-forget (UNKNOWN) — 4008 definido (`close-codes.ts:21`); la config temporal exacta requiere verificación manual.

## Reglas con defecto detectado (mejoras a rules.yaml)

- [ ] resilience-patterns/never-pause-withdraw-cancel: anti-pattern con `expect: "withdraw"` matchea cualquier mención de la palabra (73 matches) — regla no útil para verificación automatizada; convertir a `note` o grep más específico.
- [ ] saga-orchestration/observer-flows-no-saga-state: target demasiado amplio (matchea el propio saga) — restringir a `ws/saga/` o archivos observer.
- [ ] concurrency-patterns: reglas tipo `note` (fencing-token-funds, ioredis-mock-deprecated) no soportadas por el verificador — excluidas del coverage.

## Notas

- La migración Effect-TS (infra legacy circuit-breaker/retry/tx-limiter eliminada) explica varios NOT_IMPL por naming (`withRetry` → `infra/effect-retry.ts`).
- Versiones verificadas contra package.json: vitest ^4.1.11, ioredis ^6.0.0, Stryker ^10.0.0, biome ^2.5.10 — sin DRIFT.
- Verify-skills es read-only: no se editó código ni skills durante esta fase.

## Anotaciones de revision agnostica (2026-09-11)

Verificacion de cada claim contra el arbol actual (rama `chore/verify-reports-port`). Los hallazgos siguientes NO proceden y quedan marcados en lugar de arrastrarse.

- [x] Claim corregido (2026-09-11): `matchmaking-engine` — «tick.ts hardcodea setInterval(500) sin constante configurable». `intervalMs = 500` es el default de la interfaz `MatchmakingTickOptions` en `apps/worker/src/matchmaking/tick.ts:35`, asi que el intervalo SI es configurable por options. El gap real se reduce a la ausencia de una constante nombrada exportada; la descripcion del mecanismo era inexacta.
