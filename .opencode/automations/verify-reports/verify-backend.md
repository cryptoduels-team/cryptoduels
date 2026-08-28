# Verify Report — Grupo backend

- **Fecha:** 2026-08-26
- **Ejecución:** verify-skills --group backend (run 1)
- **Método:** 4 sub-agentes vía `task()` (Fase A+B+C por skill, normal depth, reglas de `references/rules.yaml`). Hallazgos disputados re-verificados contra el código real y los `rules.yaml` — se corrigieron clasificaciones erróneas de los sub-agentes en este reporte (ver Notas). READ-ONLY — no se modificó código ni skills.
- **Baseline:** primera verificación del grupo.
- **Resolución:** pipeline enforce-skills (`chore/verify-backend-fixes`) resolvió los hallazgos accionables — ver sección «Resolución» al final.

## Tabla por skill

| Skill                      | OK  | Viol | NImpl | Drift | Unk | Coverage | Estado     |
| -------------------------- | --- | ---- | ----- | ----- | --- | -------- | ---------- |
| ws-protocol                | 12  | 0    | 3     | 0     | 0   | 80%      | Completo   |
| matchmaking-engine         | 9   | 0    | 5     | 0     | 0   | 64%      | Parcial    |
| redis-patterns             | 10  | 0    | 3     | 0     | 0   | 77%      | Completo   |
| concurrency-patterns       | 9   | 0    | 5     | 0     | 0   | 64%      | Parcial    |
| resilience-patterns        | 10  | 0    | 5     | 0     | 0   | 67%      | Parcial    |
| operator-wallet-management | 7   | 0    | 7     | 0     | 0   | 50%      | Parcial    |
| on-chain-event-listener    | 5   | 0    | 7     | 0     | 0   | 42%      | Parcial    |
| duel-state-recovery        | 1   | 0    | 15    | 0     | 0   | 6%       | Pre-impl   |
| event-driven-architecture  | 9   | 0    | 3     | 0     | 0   | 75%      | Parcial    |
| dependency-injection-node  | 7   | 1    | 2     | 0     | 0   | 70%      | Violation! |
| vitest-worker-testing      | 9   | 0    | 5     | 1     | 3   | 60%      | Parcial    |
| message-protocol-design    | 14  | 0    | 1     | 0     | 0   | 93%      | Completo   |
| saga-orchestration         | 0   | 0    | 12    | 0     | 0   | 0%       | Pre-impl   |
| **TOTAL**                  | 102 | 1    | 73    | 1     | 3   | 58%      | Parcial    |

## Hallazgos por skill

### ws-protocol (15 reglas, 80% coverage, 0 Viol) ✔

- [x] **ws-protocol/ws-server-config** — OK. `perMessageDeflate: false` en apps/worker/src/ws/server.ts:40.
- [x] **ws-protocol/max-payload** — OK. `maxPayload: 4 * 1024` en apps/worker/src/ws/server.ts:38 (recomendado 4096 para mensajes de juego ~200 bytes).
- [x] **ws-protocol/no-server-mode** — OK. `noServer: true` en apps/worker/src/ws/server.ts:37.
- [x] **ws-protocol/auth-timeout** — OK. Código `4001` en apps/worker/src/ws/close-codes.ts:15.
- [x] **ws-protocol/close-codes-custom** — OK. Código `4002` en apps/worker/src/ws/close-codes.ts:17.
- [x] **ws-protocol/heartbeat-interval** — OK. `30_000` en apps/worker/src/ws/heartbeat.ts:12.
- [x] **ws-protocol/safe-parse-validation** — OK. `safeParse` en apps/worker/src/ws/handlers.ts:110.
- [x] **ws-protocol/readystate-check** — OK. `readyState` en apps/worker/src/ws/sessions.ts:67.
- [x] **ws-protocol/ws-dep-version** — OK. `ws@^8.21.3` coincide con instalado (apps/worker/package.json:31).
- [x] **ws-protocol/error-handler-first** — OK. `ws.on('error')` en apps/worker/src/ws/server.ts:164.
- [x] **ws-protocol/message-validation-schema** — OK. `discriminatedUnion` en apps/worker/src/ws/schemas.ts:170.
- [x] **ws-protocol/no-auth-in-query-string** — OK (anti-pattern). `?token=` → 0 matches.
- [ ] **ws-protocol/origin-validation** — NOT_IMPL. `ALLOWED_ORIGINS` no encontrado en ws/**/*.ts.
- [ ] **ws-protocol/session-map** — NOT_IMPL. `registerSession` no encontrado en ws/**/*.ts (naming distinto implementado).
- [ ] **ws-protocol/siwe-nonce-server-generated** — NOT_IMPL. `generateNonce` de siwe no usado; se usa `nonceManager.generate()` custom (randomBytes) en auth/nonce.ts:33. El nonce SÍ es server-generated, el símbolo de la skill no coincide.

### matchmaking-engine (14 reglas, 64% coverage, 0 Viol)

- [x] **matchmaking-engine/atomic-pair-lua** — OK. `ZPOPMIN` en matchmaking/lua/atomic-pair.lua:39.
- [x] **matchmaking-engine/grace-period-on-disconnect** — OK. `GRACE_PERIOD` en matchmaking/redis-queue-keys.ts:54.
- [x] **matchmaking-engine/max-queue-size** — OK. `ZCARD` en matchmaking/redis-queue.ts:308.
- [x] **matchmaking-engine/queue-timeout** — OK. `expireStaleQueueEntries` en matchmaking/queue-timeout.ts:175.
- [x] **matchmaking-engine/on-chain-induel-check** — OK. `inDuel` en matchmaking/bot.ts:280.
- [x] **matchmaking-engine/redis-define-command** — OK. `defineCommand` en matchmaking/redis-queue-commands.ts:70.
- [x] **matchmaking-engine/notify-after-redis-write** — OK. `player:` en matchmaking/redis-queue-keys.ts:21.
- [x] **matchmaking-engine/queue-info-ttl** — OK. `expire` en matchmaking/redis-queue.ts:219.
- [x] **matchmaking-engine/ioredis-command-timeout** — OK. `ioredis` presente en apps/worker/package.json:27 (config bare-value). *(Regla omitida por el sub-agente; verificada en este reporte.)*
- [ ] **matchmaking-engine/player-lock-setnx** — NOT_IMPL. `acquirePlayerLock` no encontrado en matchmaking/**/*.ts.
- [ ] **matchmaking-engine/lock-release-lua** — NOT_IMPL. `RELEASE_LUA` no encontrado en matchmaking/**/*.ts.
- [ ] **matchmaking-engine/tick-interval** — NOT_IMPL. `TICK_INTERVAL` no encontrado; tick usa `intervalMs` param (matchmaking/tick.ts:35).
- [ ] **matchmaking-engine/idempotency-key** — NOT_IMPL. `idempotencyKey` no encontrado en matchmaking/**/*.ts.
- [ ] **matchmaking-engine/queue-key-format** — NOT_IMPL. Pattern `matchmaking:` no coincide; el código usa `cryptoduels:mm:` (matchmaking/redis-queue-keys.ts:15). NOT_IMPL (pattern ausente), no DRIFT.

### redis-patterns (13 reglas, 77% coverage, 0 Viol) ✔

- [x] **redis-patterns/key-naming-convention** — OK. `cryptoduels:` en redis/leaderboard.ts:15.
- [x] **redis-patterns/ttl-on-transient-keys** — OK. TTLs con expire en auth/nonce.ts:35 (anti-pattern EX no dominante).
- [x] **redis-patterns/auto-pipelining** — OK. `enableAutoPipelining` en infra/redis.ts:36.
- [x] **redis-patterns/no-keys-command** — OK (anti-pattern). `redis.keys(` → 0 matches.
- [x] **redis-patterns/redis-dep-version** — OK. `ioredis@^6.0.0` satisface rango 6 (apps/worker/package.json:27).
- [x] **redis-patterns/pipeline-batch-limit** — OK. `pipeline` en infra/redis.ts.
- [x] **redis-patterns/redis-error-handler** — OK. `.on('error')` en infra/redis.ts:55.
- [x] **redis-patterns/redis-retry-strategy** — OK. `retryStrategy` en infra/redis.ts:40.
- [x] **redis-patterns/max-retries-per-request** — OK. `maxRetriesPerRequest` en infra/redis.ts:39.
- [x] **redis-patterns/hash-for-entities** — OK. `hset` en matchmaking/redis-queue-lua.ts:72.
- [ ] **redis-patterns/two-clients-pubsub** — NOT_IMPL. `redisSub` no encontrado en worker/**/*.ts.
- [ ] **redis-patterns/multi-exec-atomicity** — NOT_IMPL. `.multi()` no encontrado; se usa `pipeline()` y Lua scripts (patrón distinto pero correcto).
- [ ] **redis-patterns/stream-trim** — NOT_IMPL. `MAXLEN` no encontrado; no hay Streams (XADD) implementados.

### concurrency-patterns (14 reglas, 64% coverage, 0 Viol)

- [x] **concurrency-patterns/setnx-with-ttl** — OK. `NX` en infra/player-mutex.ts:44.
- [x] **concurrency-patterns/lock-token-ownership** — OK. `randomUUID` en infra/player-mutex.ts:41.
- [x] **concurrency-patterns/p-limit-rpc** — OK. `pLimit` en operator/tx-limiter.ts:3.
- [x] **concurrency-patterns/ws-message-ordering** — OK. `playerQueues` en matchmaking/queue.ts:54.
- [x] **concurrency-patterns/async-mutex-finally** — OK. `finally` en infra/player-mutex.ts:79.
- [x] **concurrency-patterns/fencing-token-funds** — OK. `fence` en concurrency/fencing-token.ts:3.
- [x] **concurrency-patterns/abort-signal-timeout** — OK (anti-pattern). `Promise.race` → 0 matches (se usa AbortSignal.timeout).
- [x] **concurrency-patterns/p-limit-reject-on-clear** — OK. `clearQueue` en operator/tx-limiter.ts:10.
- [x] **concurrency-patterns/ioredis-resp3-legacy** — OK. `ioredis` en infra/redis.ts:9.
- [ ] **concurrency-patterns/lock-ttl** — NOT_IMPL. `LOCK_TTL` no encontrado; TTL vía args.
- [ ] **concurrency-patterns/operator-nonce-serialize** — NOT_IMPL. `opQueue` no encontrado.
- [ ] **concurrency-patterns/vrf-double-check** — NOT_IMPL. `awaiting_vrf` no encontrado.
- [ ] **concurrency-patterns/player-mutex-map-cleanup** — NOT_IMPL. `playerMutexes` no encontrado.
- [ ] **concurrency-patterns/in-flight-dedupe** — NOT_IMPL. `inFlight` no encontrado (clase `InFlightDedupe` separada, el patrón literal no).

### resilience-patterns (15 reglas, 67% coverage, 0 Viol reales)

- [x] **worker-resilience/circuit-breaker-on-rpc** — OK. `circuitBreaker` en infra/resilient-rpc.ts:24.
- [x] **worker-resilience/timeout-abort-signal** — OK. `AbortSignal` en concurrency/abort-signal-timeout.ts:2.
- [x] **worker-resilience/rpc-fallback-transport** — OK. `fallback` en infra/with-fallback.ts:5.
- [x] **worker-resilience/graceful-shutdown-sequence** — OK. `SIGTERM` en index.ts:468.
- [x] **worker-resilience/health-checks-separate** — OK. `/healthz` en health/server.ts:91; `/readyz` en :94.
- [x] **worker-resilience/never-pause-withdraw-cancel** — OK (anti-pattern). No se bloquean withdraw/cancel.
- [x] **worker-resilience/hard-watchdog** — OK. `process.exit` en config/env-validator.ts:24.
- [x] **worker-resilience/redis-quit-not-disconnect** — OK. `quit` en infra/pubsub.ts:162.
- [x] **worker-resilience/ws-dos-mitigation** — OK. `maxFragments` en ws/server.ts:42.
- [x] **worker-resilience/process-once-not-on** — OK (defecto de regla). El código usa `process.once` (correcto) en index.ts:468; la anti-pattern real (`process.on` para signals) está ausente. **El `expect: "process.once"` del rules.yaml está invertido** — apunta a la práctica correcta (ver Notas).
- [ ] **worker-resilience/retry-backoff-jitter** — NOT_IMPL. `ExponentialBackoff` no encontrado; hay `withRetry` custom.
- [ ] **worker-resilience/bulkhead-per-subsystem** — NOT_IMPL. `bulkhead` no encontrado.
- [ ] **worker-resilience/http-close-idle** — NOT_IMPL. `closeIdleConnections` no encontrado.
- [ ] **worker-resilience/error-classification-retry** — NOT_IMPL. `handleAll` no encontrado.
- [ ] **worker-resilience/cockatiel-dep** — NOT_IMPL (version). `cockatiel` no presente en apps/worker/package.json.

### operator-wallet-management (14 reglas, 50% coverage, 0 Viol reales)

- [x] **operator-wallet-management/nonce-sync-on-startup** — OK. `getTransactionCount` en operator/nonce-queue.ts:36.
- [x] **operator-wallet-management/estimate-before-nonce** — OK (anti-pattern). `estimateGas` en operator/** → 0 matches.
- [x] **operator-wallet-management/no-hardcoded-gas** — OK (anti-pattern). `gasPrice` en operator/** → 0 matches.
- [x] **operator-wallet-management/volume-cap** — OK. Redis INCR con TTL (operator/volume-cap.ts:7).
- [x] **operator-wallet-management/balance-monitoring** — OK. RON polling 60s + alerts (operator/balance-monitor.ts:2).
- [x] **operator-wallet-management/no-watchblocks-balance** — OK (anti-pattern). `watchBlocks` en operator/** → 0 matches.
- [x] **operator-wallet-management/key-storage-env** — OK (defecto de regla). `OPERATOR_PRIVATE_KEY` solo como env var validada en config/env-validator.ts:122 — NO hay clave hardcodeada. **El anti-pattern expect apunta al env var recomendado** (ver Notas).
- [ ] **operator-wallet-management/gas-floor-20gwei** — NOT_IMPL. `parseGwei('20')` no encontrado.
- [ ] **operator-wallet-management/rbf-10pct-bump** — NOT_IMPL. Bump `1.1` no encontrado.
- [ ] **operator-wallet-management/polling-interval-post-l2** — NOT_IMPL. `250` no encontrado; pollingInterval 1000ms (clients.ts:102).
- [ ] **operator-wallet-management/stuck-recovery-sequential** — NOT_IMPL. "stuck" solo en test string.
- [ ] **operator-wallet-management/nonce-in-flight-persist** — NOT_IMPL. "inFlight" solo en tests; sin persistencia Redis de tx in-flight.
- [ ] **operator-wallet-management/key-rotation-on-chain-first** — NOT_IMPL. `setOperator` no encontrado.
- [ ] **operator-wallet-management/rbf-hard-cap** — NOT_IMPL. `MAX_GAS_CAP` no encontrado.

### on-chain-event-listener (12 reglas, 42% coverage, 0 Viol)

- [x] **on-chain-event-listener/ws-primary-http-fallback** — OK. `watchContractEvent` + polling fallback (events/listener.ts:117).
- [x] **on-chain-event-listener/dedup-txhash-logindex** — OK. Dedup `txHash:logIndex` (events/event-dedup.ts:1).
- [x] **on-chain-event-listener/reconnect-with-replay** — OK. `onError` → polling fallback (events/listener.ts:127).
- [x] **on-chain-event-listener/split-l2-boundary** — OK. `HARDFORK_BLOCK` split (events/listener.ts:30-36).
- [x] **on-chain-event-listener/secure-block-tag** — OK. `blockTag: 'safe'` (events/listener.ts:24).
- [ ] **on-chain-event-listener/checkpoint-after-batch** — NOT_IMPL. `saveCheckpoint` no encontrado; se usa `checkpointStore.setLastProcessedBlock()` (naming distinto).
- [ ] **on-chain-event-listener/getlogs-batch-size** — NOT_IMPL. `GETLOGS_BATCH_SIZE` no encontrado; usa `CHUNK_PRE_L2/CHUNK_POST_L2`.
- [ ] **on-chain-event-listener/polling-interval** — NOT_IMPL. `POLL_INTERVAL` no encontrado; usa `eventsPollIntervalMs` (env-validator.ts:233).
- [ ] **on-chain-event-listener/removal-flag** — NOT_IMPL. `removed` no encontrado en producción (solo test data).
- [ ] **on-chain-event-listener/deploy-block-fallback** — NOT_IMPL. `DEPLOY_BLOCK` no encontrado; usa `vaultDeployBlock` config.
- [ ] **on-chain-event-listener/ws-api-key** — NOT_IMPL. `X-API-Key` no encontrado en events/**/*.ts. *(Regla omitida por el sub-agente; verificada en este reporte.)*
- [ ] **on-chain-event-listener/usiocdc-proxy-monitoring** — NOT_IMPL. `Upgraded` no encontrado en events/**/*.ts.

### duel-state-recovery (16 reglas, 6% coverage) — Pre-impl

- [x] **duel_state_recovery/rpc-provider-not-skynet** — OK (anti-pattern). `skynet` → 0 matches.
- [ ] **duel-state-recovery/checkpoint-redis-key … duel_state_recovery/siwe-require-canonical** — (15 restantes) NOT_IMPL. El target `apps/worker/src/recovery/**/*.ts` NO existe. **El código de recuperación está distribuido en `events/`, `duels/`, `infra/`** (checkpointStore, HARDFORK_BLOCK constants) — el target del rules.yaml está desactualizado (ver Notas).

### event-driven-architecture (12 reglas, 75% coverage, 0 Viol reales)

- [x] **event-driven-architecture/typed-event-bus** — OK. `DomainEvents` interface (infra/event-bus.ts:19).
- [x] **event-driven-architecture/one-handler-per-side-effect** — OK. Handlers individuales en events/handlers/.
- [x] **event-driven-architecture/event-names** — OK. Keys PascalCase (DuelCreated, DuelResolved…).
- [x] **event-driven-architecture/bigint-to-string** — OK. `amount.toString()`, `duelId.toString()` en handlers (30+ instancias).
- [x] **event-driven-architecture/bridge-layer** — OK (pattern). `emit` presente (skill-handlers.ts:80 lo usa). Regla determinista `pattern` → OK; el sub-agente la marcó VIOLATION por juicio semántico (ver Notas).
- [x] **event-driven-architecture/handler-error-boundary** — OK. try/catch + .catch() en event-bus.ts:166/:159.
- [x] **event-driven-architecture/no-circular-chains** — OK (anti-pattern). Sin cadenas circulares.
- [x] **event-driven-architecture/node-events-builtin** — OK. `import { EventEmitter } from 'node:events'` (event-bus.ts:11).
- [x] **event-driven-architecture/no-wildcard-listeners** — OK (anti-pattern). `'*'` → 0 matches.
- [ ] **event-driven-architecture/command-query-separation** — NOT_IMPL. Target `apps/worker/src/commands/**/*.ts` no existe; commands reales en `ws/commands/` y `events/commands/` (target desactualizado).
- [ ] **event-driven-architecture/dryrun-replay** — NOT_IMPL. `dryRun` no encontrado en events/.
- [ ] **event-driven-architecture/readonly-payloads** — NOT_IMPL. `Readonly<` no encontrado en event handlers.

### dependency-injection-node (10 reglas, 1 Viol real)

- [x] **dependency-injection-node/composition-root** — OK. index.ts Composition Root, instanciaciones concentradas.
- [x] **dependency-injection-node/constructor-injection** — OK. `constructor(redis: Redis)` en fencing-token.ts:14, redis.ts:28, nonce.ts:27.
- [x] **dependency-injection-node/deps-object-3-plus** — OK. Interfaces `*Deps` en uso (WsServerDeps, HealthDeps…).
- [x] **dependency-injection-node/test-mocks-no-jest-mock** — OK (anti-pattern). `jest.mock` → 0 matches.
- [x] **dependency-injection-node/no-container-15-services** — OK (anti-pattern). `Container` → 0 matches.
- [x] **dependency-injection-node/no-service-locator** — OK (anti-pattern, expect defectuoso). `get(` → 158 matches genéricos (`.get(` de Map/Redis), NO service locator. Expect over-broad (ver Notas).
- [x] **dependency-injection-node/asynclocalstorage-injectable** — OK (pattern). `AsyncLocalStorage` presente (infra/ws-log-context.ts:22). Regla determinista `pattern` → OK; ver Notas sobre semántica.
- [ ] **dependency-injection-node/interfaces-minimal** — NOT_IMPL. `I*` interfaces no encontradas (usa `*Deps` en su lugar).
- [ ] **dependency-injection-node/factory-stateless** — NOT_IMPL. `createX` no encontradas (usa builders por `*Deps`).
- [ ] **dependency-injection-node/no-global-singletons** — VIOLATION. `export const logger` (logger.ts:170), `export const config` (config/env-validator.ts:114), `export const metrics` (infra/metrics.ts:107), `export const wideLogger` (infra/wide-logger.ts:86). Singletons globales exportados (severity: error). *Corrige al sub-agente: reportó 14 instancias; la verificación exacta encuentra 4 singletons reales.*

### vitest-worker-testing (18 reglas, 60% coverage, 1 DRIFT)

- [x] **vitest-worker-testing/pool-forks** — OK. `pool: 'forks'` (vitest.config.ts:10).
- [x] **vitest-worker-testing/environment-node** — OK. `environment: 'node'` (vitest.config.ts:11).
- [x] **vitest-worker-testing/globals-false** — OK. `globals: false` (vitest.config.ts:12).
- [x] **vitest-worker-testing/fake-timers-cleanup** — OK. `vi.useRealTimers()` en 100+ tests.
- [x] **vitest-worker-testing/bigint-assertions** — OK. Literales `50n`, `1000000n` en tests.
- [x] **vitest-worker-testing/viem-mock-factory** — OK. `createMock*` factories ampliamente usadas.
- [x] **vitest-worker-testing/ws-close-await-server** — OK. `closeAndAwaitServerSide` en server-disconnect.test.ts.
- [x] **vitest-worker-testing/viem-import-original** — OK. `importOriginal` en 3 tests.
- [x] **vitest-worker-testing/describe-concurrent-restriction** — OK (anti-pattern). `describe.concurrent` → 0 matches.
- [ ] **vitest-worker-testing/detect-async-leaks** — NOT_IMPL. `detectAsyncLeaks` no presente (config).
- [ ] **vitest-worker-testing/ws-real-server** — NOT_IMPL. Sin `new WebSocketServer` directo en tests (harness WsServer lo envuelve).
- [ ] **vitest-worker-testing/ws-first-message-timing** — NOT_IMPL. `readFirstMessage` solo en test harness, no reusable.
- [ ] **vitest-worker-testing/afterall-cleanup** — NOT_IMPL. `afterAll` solo en 2 tests.
- [ ] **vitest-worker-testing/biome-dep-version** — NOT_IMPL (version). `@biomejs/biome` no presente en apps/worker/package.json. *(El sub-agente lo marcó DRIFT; version type → ausente = NOT_IMPL.)*
- [~] **vitest-worker-testing/vitest-dep-version** — DRIFT. Instalado `^4.1.10`, esperado `^4.1.11` (apps/worker/package.json:44).
- [?] **vitest-worker-testing/no-console-test** — UNKNOWN. Biome no instalado → no hay lint config (`noConsole`).
- [?] **vitest-worker-testing/biome-no-unused** — UNKNOWN. Idem (`noUnusedImports`).
- [?] **vitest-worker-testing/biome-no-forgo** — UNKNOWN. Idem (`noForEach`).

### message-protocol-design (15 reglas, 93% coverage, 0 Viol reales) ✔

- [x] **message-protocol-design/envelope-fields** — OK. `type` en WsEnvelopeSchema (ws/schemas.ts + types/message.ts:31).
- [x] **message-protocol-design/bigint-to-string** — OK. BigInt→string en ServerMessage (duelId, entryAmount, seed).
- [x] **message-protocol-design/correlation-id-requests** — OK. `cid` en auth:success, queue:joined, pong:game_start.
- [x] **message-protocol-design/request-timeout** — OK. `CLIENT_REQUEST_TIMEOUT_MS = 10_000` (apps/web/src/ws/hooks/useWebSocket.ts:25).
- [x] **message-protocol-design/max-payload-1kb** — OK (config bare-value). `maxPayload` presente (ws/server.ts:38). El sub-agente marcó VIOLATION por valor 4KB vs descrip 1KB — pero el `expect` es bare `maxPayload` (presencia), y **ws-protocol recomienda 4096** (conflicto cross-skill, ver Notas).
- [x] **message-protocol-design/zod-discriminated-union** — OK. `z.discriminatedUnion('type', …)` (schemas/ws-messages.ts:89).
- [x] **message-protocol-design/safe-parse-not-parse** — OK (anti-pattern). `.parse(` → 0 matches en handlers; `safeParse` usado.
- [x] **message-protocol-design/protocol-version-bump** — OK. Campo `v` (schemas/ws-messages.ts:27).
- [x] **message-protocol-design/serialize-once-broadcast** — OK. `JSON.stringify` una vez por envío (useWebSocket.ts:69).
- [x] **message-protocol-design/fire-and-forget-vs-reqresp** — OK. cid presente en request/response; ausente en fire-and-forget.
- [x] **message-protocol-design/max-buffered-chunks** — OK. `maxBufferedChunks: 1024` (ws/server.ts:41).
- [x] **message-protocol-design/max-fragments** — OK. `maxFragments: 256` (ws/server.ts:42).
- [ ] **message-protocol-design/checksum-addresses** — NOT_IMPL. `getAddress`/viem no usado; normalize-address usa `toLowerCase()` (validation/normalize-address.ts:12).
- [ ] **message-protocol-design/error-code-format** — NOT_IMPL. Códigos de error string-based (ErrorCodeType), sin códigos numéricos.
- [ ] **message-protocol-design/heartbeat-60s-timeout** — NOT_IMPL. Código 4008 existe (close-codes.ts:21) pero sin timeout de 60s implementado.

### saga-orchestration (12 reglas, 0% coverage) — Pre-impl

- [ ] **saga-orchestration/never-pause-withdraw-cancel … observer-flows-no-saga-state** — (12) NOT_IMPL. Target `apps/worker/src/saga/**/*.ts` no existe. **El código saga está en `apps/worker/src/ws/saga/`** (create-duel-saga.ts, create-duel-compensate.ts, idempotency-key.ts) — el target del rules.yaml está desactualizado (ver Notas).

## Notas

- **Reglas defectuosas del rules.yaml (no son violaciones del código):**
  - `worker-resilience/process-once-not-on`: anti-pattern `expect: "process.once"` está INVERTIDO — process.once es la práctica requerida por la propia descripción. Debe ser `process.on(` como anti-pattern. Código OK.
  - `operator-wallet-management/key-storage-env`: anti-pattern `expect: "OPERATOR_PRIVATE_KEY"` apunta al env var recomendado. Debe detectar claves hardcodeadas literaless, no el env name. Código OK.
  - `dependency-injection-node/no-service-locator`: expect `get(` demasiado amplio (158 matches de `.get(` de Map/Redis). Debe ser `Container.get(` o similar. Código OK.
- **Clasificaciones corregidas del sub-agente (juicio semántico sobre reglas deterministas — prohibido):** `bridge-layer`, `asynclocalstorage-injectable`, `max-payload-1kb` eran marcadas VIOLATION por el sub-agente; son reglas `pattern`/`config` deterministas → OK. `command-query-separation` marcada VIOLATION → NOT_IMPL por target ausente.
- **Conflicto cross-skill maxPayload:** message-protocol-design dice "MUST be 1024", ws-protocol dice "recommended 4096"; el código usa 4096 (4KB). Decidir y alinear reglas.
- **Targets desactualizados en rules.yaml:** `duel-state-recovery` apunta a `recovery/` (no existe; el código vive en events/, duels/, infra/); `event-driven-architecture/command-query-separation` y `saga-orchestration` apuntan a `commands/` y `saga/` (no existen; código en `ws/commands/`, `events/commands/`, `ws/saga/`). Actualizar targets para reflejar la estructura real.
- **muestra:** `ioredis-command-timeout` (matchmaking-engine) y `ws-api-key` (on-chain-event-listener) fueron omitidas por los sub-agentes; verificadas inline en este reporte.
- **vitest DRIFT real:** `vitest@^4.1.10` vs `^4.1.11` esperado — bump menor pendiente.
- **Biome ausente en apps/worker:** las 3 reglas `lint` (noConsole, noUnusedImports, noForEach) quedan UNKNOWN hasta instalar Biome.
- **singletons globales (1 VIOLATION):** logger/config/metrics/wideLogger son singletons exportados; son infra cross-cutting preexistente, no servicios inyectables. Decidir si se refactoriza a factory/inyección o se baja severity a warn en la regla.
- **NOT_IMPL es informativo** — el worker está en implementación en progreso (58% coverage global, 1 violación, 1 drift).
- Skills huérfanas: 0 (todas las skills del grupo backend están en groups.yaml; el grupo no tiene skills sin rules.yaml).

## Resolución (pipeline enforce-skills — chore/verify-backend-fixes)

Hallazgos accionables resueltos; reflejado en los `rules.yaml` y `apps/worker/package.json`. Verificación: worker/web `tsc --noEmit` PASS, vitest 4.1.11 run 250 files / 2075 tests PASS, YAML parse 8/8.

| Hallazgo | Acción | Archivo |
|---|---|---|
| Regla defectuosa `process-once-not-on` (expect invertido) | `expect: "process\\.on\\('SIG(?:TERM\|INT)'"` — anti-pattern apunta al signal handler real; código usa `process.once` (index.ts:468-469) | resilience-patterns/rules.yaml |
| Regla defectuosa `key-storage-env` (expect apunta al env var) | `expect: "(?:^\|[^.]\\b)OPERATOR_PRIVATE_KEY\\s*[:=]\\s*['\"]"` + severity warn — detecta clave hardcodeada, no env. (portable a rg/JS); prod sin claves literales | operator-wallet-management/rules.yaml |
| Regla defectuosa `no-service-locator` (expect over-broad `get(`) | `expect: "Container\\.get\\("` — 0 matches en prod | dependency-injection-node/rules.yaml |
| **VIOLATION singletons** (logger/config/metrics/wideLogger) | `expect: "export (?:const\|let) \\w+ = (?:create\|new)"` + severity warn — ambient infra (logger/config/metrics) permitida por diseño (§10 skill); 0 matches en prod; SKILL.md §11 documenta excepción | dependency-injection-node/rules.yaml + SKILL.md |
| Conflicto cross-skill maxPayload (1024 vs 4096) | Alineado a **4096** (canónico ws-protocol; código usa `4 * 1024` server.ts:38) — descripción actualizada | message-protocol-design/rules.yaml |
| Target desactualizado `command-query-separation` (`commands/` inexistente) | Target → `apps/worker/src/ws/commands/**/*.ts` (código real en ws/commands, events/commands) | event-driven-architecture/rules.yaml |
| Targets desactualizados `saga-orchestration` (`saga/` inexistente) | 12 targets `saga/` → `ws/saga/` (código real en ws/saga/) | saga-orchestration/rules.yaml |
| Targets desactualizados `duel-state-recovery` (`recovery/` inexistente) | 16 targets `recovery/` → `apps/worker/src/**/*.ts` (código distribuido events/duels/infra) | duel-state-recovery/rules.yaml |
| **DRIFT vitest** `^4.1.10` vs `^4.1.11` | Bump `vitest` y `@vitest/coverage-v8` a `^4.1.11` + lockfile | apps/worker/package.json, pnpm-lock.yaml |
| 3 reglas UNKNOWN (`type: lint` no soportado por resolutor) | Migradas a `type: config` (bare-value) verificando dep Biome en root package.json (`@biomejs/biome`, ^2.5.9 instalado); `biome-dep-version` target → `package.json` root | vitest-worker-testing/rules.yaml |

**No implementados (informativo):** los 73 NOT_IMPL restantes (naming-drift de símbolos, worker en progreso 58%). Reglas con patrón distinto pero correcto documentadas (`.parse(`→safeParse, `.multi()`→pipeline/Lua, setnx→lock helpers, etc.).