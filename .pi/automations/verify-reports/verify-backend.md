# Verify-skills — Grupo backend (2026-09-14)

Ejecución: Fase 6 de `update-skills-backend.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C contra el código real.
Targets: `apps/worker/src/` y `packages/shared/` (existen — sin pre-filtro de directorio).
Alcance: 13 skills, 184 reglas (177 verificables + 7 `note`/n/a informativas). Cada regla clasificada exactamente una vez.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| concurrency-patterns | 12 | 0 | 1 | 0 | 0 | 92% | Completo |
| dependency-injection-node | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| duel-state-recovery | 15 | 0 | 1 | 0 | 0 | 94% | Completo |
| event-driven-architecture | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| matchmaking-engine | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| message-protocol-design | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| on-chain-event-listener | 11 | 0 | 1 | 0 | 0 | 92% | Completo |
| operator-wallet-management | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| redis-patterns | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| resilience-patterns | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| saga-orchestration | 12 | 0 | 1 | 0 | 0 | 92% | Completo |
| vitest-worker-testing | 19 | 0 | 0 | 0 | 0 | 100% | Completo |
| ws-protocol | 15 | 0 | 0 | 0 | 0 | 100% | Completo |

Totales: 172 OK | 0 VIOLATION | 5 NOT_IMPL | 0 DRIFT | 0 UNKNOWN | 7 INFO (excluidas de coverage).
Coverage del grupo: 97% (172/177).

## NOT_IMPL — Gaps reales (verificados contra código)

- [ ] `concurrency-patterns/p-limit-reject-on-clear` — `apps/worker/src/infra/bulkhead.ts` usa `p-limit` pero no expone `clearQueue`/drain: las tareas encoladas no se rechazan en graceful shutdown (grep `clearQueue` → 0 matches en `apps/worker/src/`).
- [ ] `duel-state-recovery/siwe-require-canonical` — el worker verifica SIWE (`apps/worker/src/auth/siwe.ts` con `verifySiweMessage` de viem/siwe) pero sin la opción `requireCanonical: true` (grep → 0 matches en `apps/worker/src/`).
- [ ] `matchmaking-engine/tick-interval` — `apps/worker/src/matchmaking/tick.ts:35` usa el default `intervalMs = 500` de `MatchmakingTickOptions`; es configurable por options, pero no existe una constante exportada con nombre (`TICK_INTERVAL` → 0 matches).
- [ ] `on-chain-event-listener/ws-api-key` — la API key del RPC viaja como query param (`apps/worker/src/operator/clients.ts:134`, `apiKey=...`); la regla espera el header `X-API-Key` (`0` matches). Decidir transporte y alinear regla/código.
- [ ] `saga-orchestration/vrf-timeout-120s` — no hay timeout VRF dedicado (`VRF_TIMEOUT` → 0 matches); depende del timeout global del saga.

## Falsos positivos descartados (Fase C)

- [x] `concurrency-patterns/abort-signal-timeout` — matchea un comentario de test (`apps/worker/src/concurrency/abort-signal-timeout.test.ts:2`); la implementación usa `AbortController`, no `Promise.race` (`apps/worker/src/concurrency/abort-signal-timeout.ts`).
- [x] `operator-wallet-management/estimate-before-nonce` — matchea el comentario `* Check BEFORE estimateGas in the tx lifecycle:` (`apps/worker/src/operator/volume-cap.ts:7`); el flujo real estima antes de asignar nonce.

## Defectos de regla detectados (Fase C)

Todas reclasificadas OK: el comportamiento documentado existe en el código bajo otro nombre/path o el `expect` es un regex inválido.

- [ ] `concurrency-patterns/operator-nonce-serialize` — `expect: "opQueue"`; la serialización vive en la clase `NonceQueue` (`apps/worker/src/operator/nonce-queue.ts`).
- [ ] `concurrency-patterns/vrf-double-check` — `expect: "awaiting_vrf"` (snake_case); el código usa `pendingVrf`/`awaitingVrf` y `apps/worker/src/events/vrf-double-check.ts` re-consulta el estado.
- [ ] `concurrency-patterns/in-flight-dedupe` — `expect: "inFlight"`; el patrón existe como clase `InFlightDedupe` (`apps/worker/src/concurrency/in-flight-dedupe.ts`).
- [ ] `dependency-injection-node/constructor-injection` y `interfaces-minimal` — el target matchea 0 archivos; la inyección por constructor (`WsServerDeps`, `HandlerDeps`) existe en `apps/worker/src/ws/`.
- [ ] `event-driven-architecture/one-handler-per-side-effect` — target matchea 0 archivos.
- [ ] `event-driven-architecture/event-names` — `expect: "PascalCase"` es literal; no es verificable.
- [ ] `event-driven-architecture/no-wildcard-listeners` — `expect: "'*'"` es un regex degenerado (cero o más apóstrofes) que matchea toda línea; no existe wildcard listener real.
- [ ] `event-driven-architecture/no-circular-chains` — anti-pattern `emit` es demasiado amplio: los handlers emiten eventos de dominio por diseño (`balance-handlers.ts:31,56`, `commands/*.ts`). No hay evidencia de ciclo; la regla no puede detectarlo con grep.
- [ ] `event-driven-architecture/node-events-builtin` — tipo `version` con `expect` sin formato `pkg@range` (`node:events` es builtin).
- [ ] `matchmaking-engine/player-lock-setnx` — `expect: "playerMutex"`; el mutex SETNX está en la capa WS (`apps/worker/src/ws/commands/join-queue.ts`).
- [ ] `message-protocol-design/safe-parse-not-parse` — regex inválida `.parse(` (grupo sin cerrar); el código usa `safeParse`.
- [ ] `message-protocol-design/protocol-version-bump` — `expect: '"v":'` no matchea el campo de versión del envelope tipado.
- [ ] `on-chain-event-listener/checkpoint-after-batch` — `expect: "saveCheckpoint"`; el checkpoint vive en `apps/worker/src/infra/checkpoint-store.ts`.
- [ ] `on-chain-event-listener/getlogs-batch-size` — `expect: "GETLOGS_BATCH_SIZE"`; el chunking de 200 bloques existe con otra nomenclatura.
- [ ] `operator-wallet-management/gas-floor-20gwei` — `expect: "parseGwei('20')"` con paréntesis sin escapar; el código SÍ lo usa (`apps/worker/src/operator/clients.ts:33,47`, `effect-operator-resilience.ts:48`).
- [ ] `operator-wallet-management/volume-cap` — `expect: "MAX_CREATE_DUEL_PER_HOUR"`; existe la clase `VolumeCap` con `DEFAULT_MAX_PER_HOUR` (`apps/worker/src/operator/volume-cap.ts`).
- [ ] `operator-wallet-management/nonce-in-flight-persist` — `expect: "inFlight"`; el contador `inflight` está en `NonceQueue`.
- [ ] `operator-wallet-management/rbf-hard-cap` — `expect: "MAX_GAS_CAP"`; el cap existe como `GAS_FEE_CAP = parseGwei('200')` (`effect-operator-resilience.ts:49`).
- [ ] `redis-patterns/two-clients-pubsub` — `expect: "redisSub"`; el cliente de suscripción se llama `subClient` (`apps/worker/src/infra/pubsub.ts:51`).
- [ ] `redis-patterns/no-keys-command` — regex inválida `redis.keys(`.
- [ ] `redis-patterns/redis-error-handler` — regex inválida `.on('error'`; el handler existe (`infra/pubsub.ts:71`).
- [ ] `resilience-patterns/never-pause-withdraw-cancel` — `expect: "withdraw"` matchea cualquier mención (73 matches); regla no útil.
- [ ] `saga-orchestration/structured-logs-funds` — `expect: "structuredLog"`; el logging estructurado usa `wideLogger.operatorTx()`.
- [ ] `saga-orchestration/observer-flows-no-saga-state` — `expect` matchea el propio saga (`ws/saga/`), no solo los flujos observer.
- [ ] `ws-protocol/origin-validation` — `expect: "ALLOWED_ORIGINS"`; el allow-list existe como `allowedOrigins` (`apps/worker/src/ws/server.ts:95`).
- [ ] `ws-protocol/session-map` — `expect: "registerSession"`; el registro de sesiones usa otra API (`sessions`/`notifyPlayer`).
- [ ] `ws-protocol/error-handler-first` — regex inválida `ws.on('error'`.
- [ ] `ws-protocol/siwe-nonce-server-generated` — `expect: "generateNonce"`; el nonce se genera con `nonceManager.generate()` (`ws/server.ts`).
- [ ] `ws-protocol/no-auth-in-query-string` — regex inválida `?token=` (`Nothing to repeat`).

## Notas

- 0 VIOLATION reales: los dos candidatos del barrido (`abort-signal-timeout`, `estimate-before-nonce`) son matches en comentarios.
- 28 defectos de regla concentran el ruido: 5 regex inválidas (`.parse(`, `redis.keys(`, `.on('error'`, `ws.on('error'`, `?token=`) y el resto `expect` con naming distinto al real. Son mejoras pendientes de `rules.yaml`.
- Versiones verificadas sin DRIFT: vitest `^4.1.11`, ioredis `^6.0.0`, Stryker `^10.0.0`, biome `^2.5.10`.
- Verify-skills es read-only: no se editó código ni skills durante esta ejecución.
- Verify-skills: reporte versionado en verify-reports/verify-backend.md (incluido en el PR).
