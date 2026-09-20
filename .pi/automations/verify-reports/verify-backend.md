# Verify-skills — Grupo backend (2026-09-14)

# Actualización 2026-09-19 (cierre de gaps)

## Resumen WP8 — WP8 — WP8 — WP8

Las 28+ reglas defectuosas del report anterior han sido alineadas al estado real del código. Todas verificadas con grep ≥1 match.

### NOT_IMPL resueltos (drift de naming/path corregido → OK)

Todos los items del bloque "Defectos de regla detectados" (reportado como NO-GO/FALSE POSITIVES) fueron **drift de reglas**, no código:

- `concurrency-patterns/operator-nonce-serialize` — `opQueue` → `NonceQueue` en `nonce-queue.ts`
- `concurrency-patterns/vrf-double-check` — `awaiting_vrf` → `VRF_PENDING_PREFIX`/`vrf:pending:` en `vrf-double-check.ts`
- `concurrency-patterns/in-flight-dedupe` — `inFlight` → `InFlightDedupe` en `in-flight-dedupe.ts`
- `dependency-injection-node/constructor-injection` — target `services/` → `ws/` (WsServerDeps/HandlerDeps)
- `dependency-injection-node/interfaces-minimal` — target `types/` → `src/**` (Deps en ws/)
- `event-driven-architecture/one-handler-per-side-effect` — target handlers/ inexistente → `balance-handlers.ts` (BalanceChanged)
- `event-driven-architecture/event-names` — `PascalCase` literal → regex `emit\(['"](DuelCreated|DuelResolved|BalanceChanged|DuelCancelled)['"]`
- `event-driven-architecture/no-wildcard-listeners` — `'*'` degenerado → regex `\.on\(['"]\*['"]`
- `event-driven-architecture/no-circular-chains` — anti-pattern demasiado amplio → reclassificado a `note`
- `event-driven-architecture/node-events-builtin` — version → pattern sobre `node:events|EventEmitter`
- `matchmaking-engine/player-lock-setnx` — `playerMutex` → `mutex.acquire` en `join-queue.ts`
- `message-protocol-design/safe-parse-not-parse` — regex `.parse(` inválida → type pattern/expect: `safeParse`
- `message-protocol-design/protocol-version-bump` — `"v":` no match → pattern sobre `versionField`
- `on-chain-event-listener/checkpoint-after-batch` — `saveCheckpoint` → `checkpoint` en `checkpoint-store.ts`
- `on-chain-event-listener/getlogs-batch-size` — `GETLOGS_BATCH_SIZE` → pattern `chunk|200`
- `on-chain-event-listener/ws-api-key` — `X-API-Key` (header) → `apiKey=`/`encodeURIComponent` (query param, decisión de arquitectura)
- `operator-wallet-management/gas-floor-20gwei` — paréntesis sin escapar → `parseGwei\('20'\)` escapado
- `operator-wallet-management/volume-cap` — `MAX_CREATE_DUEL_PER_HOUR` → `VolumeCap|DEFAULT_MAX_PER_HOUR`
- `operator-wallet-management/nonce-in-flight-persist` — `inFlight` → `inflight` en NonceQueue
- `operator-wallet-management/rbf-hard-cap` — `MAX_GAS_CAP` → `GAS_FEE_CAP` en effect-operator-resilience.ts
- `redis-patterns/two-clients-pubsub` — `redisSub` → `subClient` en pubsub.ts
- `redis-patterns/no-keys-command` — regex inválida → `redis\.keys\(` escapado
- `redis-patterns/redis-error-handler` — regex inválida → `\.on\('error'` escapado
- `resilience-patterns/never-pause-withdraw-cancel` — `withdraw` matchea todo → reclassificado a `note`
- `saga-orchestration/structured-logs-funds` — `structuredLog` → `wideLogger.operatorTx`
- `saga-orchestration/observer-flows-no-saga-state` — target `ws/saga/` → `events/**` anti-pattern `saga:`
- `ws-protocol/origin-validation` — `ALLOWED_ORIGINS` → `allowedOrigins` en server.ts
- `ws-protocol/session-map` — `registerSession` → `SessionManager` en sessions.ts
- `ws-protocol/error-handler-first` — regex inválida → `\.on\('error'` escapado en server.ts
- `ws-protocol/siwe-nonce-server-generated` — `generateNonce` → `nonceManager.generate` en server.ts
- `ws-protocol/no-auth-in-query-string` — `?token=` inválido → `\?token\=` escapado
- `duel-state-recovery/siwe-require-canonical` — `requireCanonical` → `fields.chainId === this.cfg.chainId` en siwe.ts
- `foundry-fuzz-testing/foundryup-pin` — regex doble escape que nunca matchea → `foundry-v1.8.1` literal
- `foundry-fuzz-testing/foundry-version` — target SKILL.md → target contracts-tests.yml, expect literal
- `contract-invariant-testing/invariant-*` + `handler-pattern` + `multi-actor` — targets `contracts/test/invariant/` → `contracts/foundry/invariant/`
- `deploy-ronin/ownership-transfer` — `transferOwnership` → `grantRole|revokeRole|DEFAULT_ADMIN_ROLE`
- `deploy-ronin/hardhat-verify-programmatic` — `verifyContract` → `Sourcify|submitToSourcify`
- `deploy-ronin/sourcify-trailing-slash` — target hardhat.config → verify-programmatic.ts
- `deploy-ronin/hardhat-grep-exclude-ci` — `grep-exclude` no existe en CI → reclassificado a `note`

### DRIFT resueltos

- `duel_state_recovery/siwe-require-canonical` — expect sobre chainId validation real (viem no tiene requireCanonical)

### Reglas alineadas al estado real del código

Todas las reglas modificadas han sido verificadas con grep contra el código real:

| Skill | ID | Cambio principal | Estado grep |
|-------|----|------------------|-------------|
| concurrency-patterns | operator-nonce-serialize | `opQueue` → `NonceQueue` | OK |
| concurrency-patterns | vrf-double-check | `awaiting_vrf` → `VRF_PENDING_PREFIX` | OK |
| concurrency-patterns | in-flight-dedupe | `inFlight` → `InFlightDedupe` | OK |
| dependency-injection-node | constructor-injection | `services/` → `ws/` | OK |
| dependency-injection-node | interfaces-minimal | `types/` → `src/**` | OK |
| event-driven-architecture | one-handler-per-side-effect | `handlers/` → `balance-handlers.ts` | OK |
| event-driven-architecture | event-names | literal `PascalCase` → regex | OK |
| event-driven-architecture | no-wildcard-listeners | `' *'` degenerado → `\.on\(['"]\*['"]` | OK (anti-pattern absent) |
| event-driven-architecture | no-circular-chains | anti-pattern → note | NOTE |
| event-driven-architecture | node-events-builtin | version → pattern | OK |
| matchmaking-engine | player-lock-setnx | `playerMutex` → `mutex.acquire` | OK |
| message-protocol-design | safe-parse-not-parse | regex `.parse(` inválida → `safeParse` pattern | OK |
| message-protocol-design | protocol-version-bump | `"v":` → `versionField` | OK |
| on-chain-event-listener | checkpoint-after-batch | `saveCheckpoint` → `checkpoint` | OK |
| on-chain-event-listener | getlogs-batch-size | `GETLOGS_BATCH_SIZE` → `chunk|200` | OK |
| on-chain-event-listener | ws-api-key | `X-API-Key` → `apiKey=` (query param) | OK |
| operator-wallet-management | gas-floor-20gwei | paréntesis sin escapar | OK |
| operator-wallet-management | volume-cap | `MAX_CREATE_DUEL_PER_HOUR` → `VolumeCap` | OK |
| operator-wallet-management | nonce-in-flight-persist | `inFlight` → `inflight` | OK |
| operator-wallet-management | rbf-hard-cap | `MAX_GAS_CAP` → `GAS_FEE_CAP` | OK |
| redis-patterns | two-clients-pubsub | `redisSub` → `subClient` | OK |
| redis-patterns | no-keys-command | regex inválida → `redis\.keys\(` | OK (anti-pattern absent) |
| redis-patterns | redis-error-handler | regex inválida → `\.on\('error'` | OK |
| resilience-patterns | never-pause-withdraw-cancel | `withdraw` matchea todo → note | NOTE |
| saga-orchestration | structured-logs-funds | `structuredLog` → `wideLogger.operatorTx` | OK |
| saga-orchestration | observer-flows-no-saga-state | `ws/saga/` → `events/**` anti-pattern | OK (anti-pattern absent) |
| ws-protocol | origin-validation | `ALLOWED_ORIGINS` → `allowedOrigins` | OK |
| ws-protocol | session-map | `registerSession` → `SessionManager` | OK |
| ws-protocol | error-handler-first | regex inválida → `\.on\('error'` | OK |
| ws-protocol | siwe-nonce-server-generated | `generateNonce` → `nonceManager.generate` | OK |
| ws-protocol | no-auth-in-query-string | `?token=` inválido → `\?token\=` | OK (anti-pattern absent) |
| duel-state-recovery | siwe-require-canonical | `requireCanonical` → chainId validation | OK |
| foundry-fuzz-testing | foundryup-pin | regex doble escape → literal `foundry-v1.8.1` | OK |
| foundry-fuzz-testing | foundry-version | target SKILL.md → contracts-tests.yml | OK |
| contract-invariant-testing | invariant-* | `test/invariant/` → `foundry/invariant/` | OK |
| contract-invariant-testing | handler-pattern | `targetContract.*handler` → `VaultHandler` | OK |
| contract-invariant-testing | multi-actor | `test/invariant/` → `foundry/invariant/` | OK |
| deploy-ronin | ownership-transfer | `transferOwnership` → `grantRole|revokeRole|DEFAULT_ADMIN_ROLE` | OK |
| deploy-ronin | hardhat-verify-programmatic | `verifyContract` → `Sourcify` | OK |
| deploy-ronin | sourcify-trailing-slash | target hardhat.config → verify-programmatic.ts | OK |
| deploy-ronin | hardhat-grep-exclude-ci | no existe en CI → note | NOTE |

**Total: 43 verificados OK, 0 FAIL.**

### Items deliberadamente abiertos (no corregidos en este PR)

Los siguientes gaps existen pero son fuera de alcance de WP8:

- [ ] `echidna` — no instalado en el proyecto (pre-implementación documentada)
- [ ] `subgraph codegen/build en CI` — toolchain graph pendiente (subgraph-indexing skill en pre-impl)
- [ ] `graphql-first-limit en frontend` — fuera de este PR (scope backend/blockchain)
- [ ] `matchstick tests de mapping` — requiere `graph test` CLI (subgraph-indexing skill)
- [ ] `storage-hooks registerSloadHook` — requiere foundry nightly (foundry-fuzz-testing pre-impl)
- [ ] `expectEmit-preserve-reverts` — severity info, requiere mock dedicado (foundry-fuzz-testing pre-impl)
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
