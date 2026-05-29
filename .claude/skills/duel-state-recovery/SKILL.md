---
name: duel-state-recovery
description: >-
  Worker state recovery for CryptoDuels on restart, crash, or deploy.
  Covers checkpoint persistence (Redis), on-chain event replay with viem getContractEvents
  (Ronin 200-block chunking pre-L2, 500-block post-L2, reorg handling), in-memory state
  reconstruction via DuelStateManager + EventProcessor, startup reconcile with on-chain,
  VRF/bot self-healing, startup sequence with health gates, incremental vs full
  recovery strategies, and error handling during recovery.
  Triggers on worker restart, state recovery, checkpoint, bootstrap, replay,
  reconcile, startup sequence, getLogs backfill, pending VRF, queue sync.
trigger: "cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado"
scope: backend
auto_invoke:
  - "Implementing worker startup and state recovery after crash or deploy"
  - "Replaying on-chain events from last checkpoint block"
  - "Reconciling Redis queue state with on-chain duel state"
  - "Handling VRF callbacks that arrived while worker was down"
  - "Setting up readiness gates before accepting WebSocket connections"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/recovery/**"
    - "**/startup/**"
    - "**/checkpoint/**"
    - "**/bootstrap/**"
    - "**/*recovery*"
    - "**/*checkpoint*"
    - "**/*bootstrap*"
    - "**/*startup*"
    - "**/duels/reconcile*"
    - "**/events/listener*"
    - "**/infra/checkpoint-store*"
  bashPattern:
    - "recovery"
    - "restart"
    - "checkpoint"
    - "bootstrap"
    - "replay"
    - "reconcile"
  priority: 88
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed.

> Verificado: 2026-05-29 contra `apps/worker/src/index.ts` (commit debb65a) y `apps/worker/src/duels/reconcile.ts`. viem 2.x. ioredis v5 — `enableAutoPipelining: true` seguro en single-node; evitar en Redis Cluster con resharding dinámico (issue #2075). **Ronin L2 completado 12-may-2026** — OP Stack + EigenDA activo, block time ~2s. **Skynet RPC SUNSET** → Chainstack / dRPC / Conduit (§9b). Backfill post-fork: chunk 500 (límite impuesto por RPC provider, no por viem; verificar con provider). Real code usa `getContractEvents` (no `getLogs` raw), key checkpoint `worker:lastProcessedBlock`, Redis queue keys `mm:queue:*` / `mm:induel` / `mm:duel:*`. **VrfTimeoutMonitor reemplazado por DuelReaper** — ver §7b.

# Duel State Recovery — CryptoDuels Worker

## 1. Why Recovery Is Needed

The CryptoDuels worker runs on Railway and restarts on every deploy, OOM kill, or crash. State that lives only in memory is lost. At restart the worker must reconstruct:

| State | Storage | Recovery Method |
|---|---|---|
| Active duels (ACTIVE, not resolved) | On-chain + EventProcessor replay | Replay `DuelCreated` / `DuelResolved` via `EventListener.start()` |
| Stale duels (resolved while down) | On-chain | `reconcileDuelState()` checks each tracked duel via `readContract` |
| Zombie duels (timed out, stuck ACTIVE) | On-chain | `DuelReaper.tick()` — periodic self-heal + `emergencyCancel()` on-chain |
| Matchmaking queue (waiting players) | In-memory / Redis | Lost on restart — players re-join; Redis-backed queue survives |
| Last processed block | Redis checkpoint (`worker:lastProcessedBlock`) | `RedisCheckpointStore.getLastProcessedBlock()` |
| Operator nonce | On-chain | `NonceQueue.sync()` → `getTransactionCount(operator, 'pending')` |
| SIWE sessions | Redis TTL | No recovery needed — sessions expire naturally |
| Bot stuck duel | On-chain (`duelCounter` scan) | `attemptBotRecovery()` — independent self-healing loop |

**Cross-references:**
- `operator-wallet-management` — nonce recovery on restart
- `resilience-patterns` — startup sequence, health gates
- `on-chain-event-listener` — event subscription after recovery completes (WS + HTTP fallback, dedup `txHash:logIndex`)
- `matchmaking-engine` — queue state structure being reconciled
- `event-driven-architecture` — domain events emitted during recovery
- `idempotency-patterns` — outbox + dedupe inbox, exactly-once effects, Redis Streams
- `redis-patterns` — Streams (XADD/XREADGROUP/XAUTOCLAIM), persistence (AOF/RDB)
- `railway-general-knowledge` — worker idempotente + on-chain state recovery como mitigación oficial

---

## 2. Startup Sequence (7 steps — real `index.ts`)

> **Lazy-load**: `references/startup-sequence-diagram.md` contiene diagrama ASCII completo. Cargar SOLO al implementar bootstrap nuevo o debugear orden de arranque.

Orden estricto en `apps/worker/src/index.ts`:

1. **Create RPC clients** — `createClients(config)`: HTTP + WS `PublicClient`, `WalletClient`, `OperatorAccount`
2. **Verify RPC connectivity** — `getBlockNumber()`. Fatal si falla → `process.exit(1)`
3. **Sync operator nonce** — `NonceQueue.sync()`. Fatal si falla → `process.exit(1)`
   - **3b.** Connect Redis (optional) — si `REDIS_URL` presente: `redis.connect()`. Sin Redis → `InMemoryCheckpointStore` + `MatchmakingQueue` (in-memory). **Redis NO es fatal** si falla — worker continúa en modo degradado.
4. **Start HTTP server** — health endpoints en `config.port` ANTES del WS
5. **Start WS server** — acepta upgrades pero `healthServer.state !== 'ready'` rechaza conexiones hasta step 7
6. **Start EventListener** — `eventListener.start()` → replay desde checkpoint → subscribe vía WS/HTTP.
   - **6a.** Start chess/pong resolvers DESPUÉS del replay (evita desync de NonceQueue durante replay de eventos históricos)
   - **6b.** `reconcileDuelState()` — verifica cada ACTIVE duel contra on-chain, limpia los stale
   - **6c.** Start `DuelReaper` — loop periódico de auto-reparación y emergency cancel (reemplaza VrfTimeoutMonitor)
7. **Set state → ready** — `healthServer.setState('ready')`. `/health/ready` devuelve 200. WS acepta nuevas conexiones.

**Reglas críticas**: nunca skippear nonce sync (paso 3). Redis es opcional — el worker funciona en modo degradado (in-memory) sin él. El `reconcileDuelState()` ocurre DESPUÉS de `eventListener.start()` — el replay llena `DuelStateManager`, luego reconcile verifica cada duel activo contra on-chain. Los resolvers de chess/pong arrancan DESPUÉS del replay para evitar que desync el NonceQueue con txs fantasma.

---

## 3. Checkpoint Persistence

**Redis key real**: `worker:lastProcessedBlock` (en `RedisCheckpointStore`).

```typescript
// apps/worker/src/infra/checkpoint-store.ts
const CHECKPOINT_KEY = 'worker:lastProcessedBlock';

export class RedisCheckpointStore implements ICheckpointStore {
  async getLastProcessedBlock(): Promise<bigint> {
    const value = await this.redis.get(CHECKPOINT_KEY);
    return value ? BigInt(value) : 0n;
  }

  async setLastProcessedBlock(block: bigint): Promise<void> {
    // SET-if-greater atómico via Lua — solo avanza, nunca retrocede
    await this.redis.eval(
      `local current = redis.call('GET', KEYS[1])
       if current == false or tonumber(ARGV[1]) > tonumber(current) then
         redis.call('SET', KEYS[1], ARGV[1])
         return 1
       end
       return 0`,
      1, CHECKPOINT_KEY, block.toString(),
    );
  }
}
```

**InMemoryCheckpointStore**: usado en dev/test sin Redis — estado perdido al reiniciar, EventListener hace full replay desde `vaultDeployBlock`.

**Checkpoint-first-write**: `processLogs()` persiste el checkpoint DESPUÉS de que `onLogs()` resuelve con éxito. Si el handler lanza, el checkpoint no avanza → no skipping de eventos.

**DEPLOY_BLOCK**: si `lastProcessedBlock === 0n` y `vaultDeployBlock > 0` en config → inicia replay desde deploy block (no desde genesis). Configurable como `vaultDeployBlock` en `config.ts`.

---

## 4. On-Chain Event Replay

El `EventListener` usa `getContractEvents` (no `getLogs` raw). Chunk hardcoded: `RONIN_MAX_BLOCK_RANGE = 200n` — valor verificado en el código real. Post-L2 puede subir a 500n cuando el RPC provider lo confirme.

```typescript
// apps/worker/src/events/listener.ts — patrón real
const RONIN_MAX_BLOCK_RANGE = 200n;

// En replayMissedEvents():
let from = this.lastProcessedBlock + 1n;
while (from <= latestBlock) {
  const to = from + RONIN_MAX_BLOCK_RANGE - 1n > latestBlock
    ? latestBlock
    : from + RONIN_MAX_BLOCK_RANGE - 1n;

  const logs = await this.httpClient.getContractEvents({
    address: this.cfg.vaultAddress,
    abi: vaultAbi,   // full ABI — no parseAbiItem individual
    fromBlock: from,
    toBlock: to,
  });

  await this.processLogs(logs as unknown as Log[], to);
  from = to + 1n;
}
```

### §4a. Hardfork-Split Backfill

Si el rango cruza el hardfork (mainnet #55,577,490 / Saigon #45,528,550): split obligatorio porque pre-fork usa chunk 200, post-fork puede usar 500. Ver `references/ronin-l2-hardfork-migration.md`.

**Reorg handling (post-L2)**: NO uses `CONFIRMATION_DEPTH` numérico. Usa `blockTag: 'safe'` como `toBlock` techo en replay — soportado por viem `getLogs` / `getContractEvents` en fromBlock/toBlock. `'finalized'` solo para reconciliación contable.

**Nota viem**: `getLogs` y `getContractEvents` aceptan `fromBlock`/`toBlock` como `bigint | 'latest' | 'safe' | 'finalized'`. Pasar `safeBlock.number` (bigint) es más explícito y portable.

---

## 5. State Reconstruction — DuelStateManager + EventProcessor

No hay una función `reconstructDuelMap()` standalone. El estado se reconstruye via el pipeline normal de eventos:

```
EventListener.start()
  → replayMissedEvents()
    → getContractEvents() por chunks
    → processLogs()
      → EventProcessor.processLogs(logs)
        → DuelStateManager.addDuel()   ← DuelCreated
        → DuelStateManager.resolveDuel() ← DuelResolved
        → matchmaking.clearDuel()     ← DuelResolved
```

`DuelStateManager` mantiene `Map<string, WorkerDuel>`. `WorkerDuel` incluye `duelId`, `player1`, `player2`, `gameType`, `tierId`, `entryAmount`, `status`, `seed`, `winner`, `createdAt`.

**Post-replay**: `reconcileDuelState()` verifica cada duel con `status === ACTIVE` via `readContract(duels, [duelId])` y limpia los que ya están RESOLVED/CANCELLED on-chain pero cuyo evento se perdió.

---

## 6. Startup Reconcile (post-replay)

```typescript
// apps/worker/src/duels/reconcile.ts — patrón real
export async function reconcileDuelState(
  duelState: DuelStateManager,
  matchmaking: IMatchmakingQueue,
  publicClient: PublicClient,
  config: Config,
): Promise<void> {
  const activeDuels = duelState.getActiveDuels();
  if (activeDuels.length === 0) return;

  for (const duel of activeDuels) {
    const onChainDuel = await publicClient.readContract({
      address: config.vaultAddress, abi: vaultAbi,
      functionName: 'duels', args: [duel.duelId],
    });
    const tuple = onChainDuel as readonly unknown[];
    const onChainStatus = Number(tuple[DUEL_FIELD.STATUS]);

    if (onChainStatus === ON_CHAIN_STATUS.RESOLVED) {
      duelState.resolveDuel(duelId, zeroAddress, 0n); // winner unknown; log the gap
      await matchmaking.clearDuel(duel.player1);
      await matchmaking.clearDuel(duel.player2);
    } else if (onChainStatus === ON_CHAIN_STATUS.CANCELLED) {
      duelState.cancelDuel(duelId);
      await matchmaking.clearDuel(duel.player1);
      await matchmaking.clearDuel(duel.player2);
    }
  }
}
```

Reconcile itera secuencialmente (un `readContract` por duel). Esto es correcto con volúmenes pequeños. Si el número de duelos activos crece, usar bounded concurrency: `Promise.all` sobre los reads (safe porque son pure reads) con un semáforo (`p-limit`) para no superar el budget de RPC HTTP (100 req/s según `.claude/rules/worker.md`). No implementar hoy — medir primero. Loguear siempre `reconcile:stale_duel` con `onChainStatus` para auditoría.

---

## 7. Bot Self-Healing (bot-recovery.ts)

El `bot-recovery.ts` es distinto del startup recovery: es un loop de auto-reparación para el bot cuando queda en un duelo stuck on-chain. NO es parte del startup sequence normal de jugadores.

Flujo: `attemptBotRecovery()` → `scanForStuckDuel()` → walk `duelCounter` backward (ventana 20 duelos) → `readContract(duels, [duelId])` → si ACTIVE + bot es participante + `currentBlock > createdBlock + CANCEL_DELAY_BLOCKS` → `simulateContract(cancelDuel)` → `writeContract` → `waitForTransactionReceipt`.

Rate-limited: 1 intento/min. Deshabilita bot tras 3 fallos consecutivos. Errores de revert `NotDuelParticipant` deshabilitan inmediatamente (config mismatch irrecuperable).

**No confundir con DuelReaper (§7b)** — el bot-recovery es específico del bot player; DuelReaper cubre todos los duelos de jugadores reales.

---

## 7b. DuelReaper (duel-reaper.ts) — Zombie Duel Cleanup

`DuelReaper` reemplaza `VrfTimeoutMonitor`. Arranca en **step 6c** (después de reconcile) y corre como loop periódico con intervalo configurable (`reaperIntervalMs`).

**Dos umbrales de timeout** configurables en `config.ts`:
- `reaperInstantTimeoutMs` — duelos de juegos instantáneos (sin juego de habilidad)
- `reaperSkillTimeoutMs` — duelos con juego de habilidad (chess, pong, etc.)

**Flujo por duel candidato** (filter: `now - createdAt >= timeout`):
1. `readContract(duels, [duelId])` — verificar estado on-chain (source of truth)
2. Si on-chain RESOLVED/CANCELLED pero en memoria ACTIVE → **self-heal**: `duelState.resolveDuel/cancelDuel()` + `matchmaking.clearDuel()` (sin tx)
3. Si on-chain ACTIVE + `blocksElapsed >= reaperEmergencyTimeoutBlocks` → `creator.emergencyCancel(duelId)` on-chain (OPERATOR_ROLE)
4. Si on-chain ACTIVE + bloques insuficientes → skip, reintentar en el siguiente tick (`reaper:soft_timeout_pending`)
5. Tras `emergencyCancel` confirmado (receipt OK) → limpiar in-memory + notificar players con `duel:force_cancelled`

**Invariante de seguridad**: el estado in-memory NUNCA se muta antes de confirmar el receipt de la tx on-chain. `Promise.allSettled` para limpiar matchmaking (no bloquea si uno falla).

Logs clave: `reaper:self_heal_resolved`, `reaper:soft_timeout_pending`, `reaper:emergency_cancel`, `reaper:emergency_cancel_too_early`.

---

## 8. Queue Reconciliation

**IMPORTANTE: redis-queue keys reales** (distintas de lo que podría esperarse):

```
mm:queue:{tierId}:{gameType}  → Sorted Set (score = joinedAt, member = address)
mm:player:{address}           → Hash { tierId, gameType, joinedAt }
mm:induel                     → Set of addresses in a duel
mm:duel:{address}             → Hash { partner, tierId, gameType }
mm:grace:{address}            → String JSON con TTL (15s grace period)
```

Al reiniciar con `RedisMatchmakingQueue` (Redis presente): el estado de cola **persiste** en Redis — no se pierde como con `MatchmakingQueue` (in-memory). La reconciliación necesaria es verificar que los players en `mm:induel` siguen en duelo activo on-chain.

Con `MatchmakingQueue` (in-memory, sin Redis): la cola es nueva en cada restart. No hay reconciliación — los players reciben disconnect WS y deben re-join.

Stale entries en Redis queue: remover players cuyo duelo ya se resolvió on-chain durante el downtime. Esto lo hace `reconcileDuelState()` al llamar `matchmaking.clearDuel()` — que en `RedisMatchmakingQueue` limpia `mm:induel` + `mm:duel:{address}` via Lua atómico (pair invariant).

---

## 9. Incremental vs Full Recovery

Threshold en **tiempo wall-clock** (no bloques fijos — post-L2 hay ~1.5× más bloques/min: ~30/min @ 2s vs ~20/min @ 3s pre-L2).

```typescript
const INCREMENTAL_THRESHOLD_SECONDS = 1800; // 30 min post-L2

async function chooseRecoveryStrategy(client: PublicClient, checkpoint: bigint) {
  const safeBlock      = await client.getBlock({ blockTag: 'safe' }); // NOT 'latest'
  const checkpointBlock = await client.getBlock({ blockNumber: checkpoint });
  const gapSeconds = Number(safeBlock.timestamp - checkpointBlock.timestamp);
  return gapSeconds < INCREMENTAL_THRESHOLD_SECONDS ? 'incremental' : 'full';
}
```

Si `checkpoint === 0n` (InMemoryCheckpointStore o primera vez) → usar `vaultDeployBlock` como from → full rebuild implícito.

Usar `safe` (no `latest`) evita que bloques del sequencer sin confirmar inflen el gap artificialmente.

---

## 9b. RPC Providers — Skynet SUNSET

> **Lazy-load**: §8b en versión anterior. Ver `references/ronin-l2-hardfork-migration.md` para tabla completa de providers.

Proveedores recomendados post-hardfork: **Conduit** (proveedor oficial preferido), **Chainstack** (archive nodes desde tier pago), **dRPC** (red decentralizada). Configurar dual RPC:

```typescript
const httpClient = createPublicClient({ chain: ronin, transport: http(process.env.RONIN_RPC_HTTP) });
const wsClient   = createPublicClient({ chain: ronin, transport: webSocket(process.env.RONIN_RPC_WS) });
// httpClient → replayEvents() (backfill)
// wsClient  → watchContractEvent() (live, post-recovery)
```

---

## 10. Health Gates

| Probe | Path | Durante Recovery | Tras Ready | Acción si falla |
|---|---|---|---|---|
| Liveness | `GET /health/live` | 200 (proceso vivo) | 200 | Railway reinicia pod |
| Readiness | `GET /health/ready` | 503 `recovering` | 200 `ready` | Para routing de tráfico |

```typescript
type WorkerState = 'starting' | 'recovering' | 'ready' | 'draining';
// healthServer.setState('ready') se llama en index.ts TRAS eventListener.start() + reconcileDuelState()
```

Railway `healthcheckPath` → `/health/live`. Full Railway config: `resilience-patterns` skill.

---

## 11. Error Handling During Recovery

| Fallo | Acción | Razonamiento |
|---|---|---|
| RPC unreachable en `getBlockNumber()` | `process.exit(1)` | Fatal en startup step 2 |
| NonceQueue.sync() falla | `process.exit(1)` | Fatal en startup step 3 |
| Redis unreachable | Worker continúa en modo in-memory | Redis es opcional; loguear `redis:disabled` |
| Chunk RPC error durante replay | `EventListener` loguea `events:polling_error`; reintenta en el tick siguiente | No sale — el polling continúa |
| `reconcileDuelState` RPC error | Loguea `reconcile:rpc_error`; sigue con el resto de duelos | Soft failure — no bloquea ready |

```typescript
// Hard 2-minute watchdog en shutdown (no en startup en el código real)
const watchdog = setTimeout(() => {
  logger.error('worker:shutdown_watchdog');
  process.exit(1);
}, (config.drainingSeconds - 2) * 1000);
```

**Alert rule**: Log `replay_failed` y `reconcile:rpc_error` a Sentry con `level: 'fatal'` si el conteo de errores supera un threshold.

---

## 12. Recovery Playbook

| Scenario | Síntoma | Acción |
|---|---|---|
| Normal deploy | Worker reinicia, gap corto | Incremental replay desde checkpoint; < 30s |
| OOM kill | Proceso matado a mitad | Checkpoint puede estar 1 chunk atrás; incremental replay |
| Long outage (> 30 min) | Checkpoint stale | Full rebuild desde `vaultDeployBlock` |
| RPC down en startup | `rpc:connection_failed` → exit | Railway reinicia; RPC debe recuperarse primero |
| Redis down en startup | Worker continúa in-memory | Loguea `redis:disabled`; checkpoint se pierde al reiniciar |
| Checkpoint corrompido | Gap parece incorrecto | `redis-cli DEL worker:lastProcessedBlock`; próximo boot hace full rebuild |
| Duel bot stuck | `bot:recovery:stuck_duel_found` en logs | `attemptBotRecovery()` cancela on-chain; si falla 3×: `bot:recovery:disabled_permanently` |
| VRF/game resuelto mientras caído | Duel se muestra ACTIVE en memory | `reconcileDuelState()` lo detecta via `readContract` al arrancar; lo limpia. `DuelReaper` lo detecta en runtime si el evento se pierde post-arrange. |
| Duel zombie (stuck ACTIVE, sin resolver) | Duel ACTIVE on-chain + timeout superado | `DuelReaper` llama `emergencyCancel()` on-chain tras confirmar `blocksElapsed >= reaperEmergencyTimeoutBlocks` |
| Player en queue + en duel | Doble estado (Redis queue) | `reconcileDuelState()` llama `matchmaking.clearDuel()` que limpia `mm:induel` |

**Emergency reset**: `redis-cli DEL worker:lastProcessedBlock` → próximo boot hace full rebuild desde `vaultDeployBlock`.

---

## 13. Common Pitfalls

| Pitfall | Problema | Fix |
|---|---|---|
| Usar `getLogs` con `parseAbiItem` en lugar de `getContractEvents` con ABI completo | ABI drift silencioso; eventos perdidos | Usar `getContractEvents({ abi: vaultAbi })` como en el código real |
| Checkpoint key equivocada (`recovery:checkpoint:lastBlock`) | No lee el checkpoint real | Key real: `worker:lastProcessedBlock` |
| Queue keys inventadas (`queue:coinflip:1`) | Reconciliación no encuentra nada | Keys reales: `mm:queue:{tierId}:{gameType}`, `mm:induel` |
| Checkpoint guardado ANTES de procesar el chunk | Crash mid-chunk skippea eventos | Guardar checkpoint DESPUÉS de que `onLogs()` resuelve |
| Aceptar WS antes de que `healthServer.setState('ready')` se llame | Jugadores joinean con estado incompleto | La lógica de readiness gate debe estar ANTES del `setState('ready')` |
| `CONFIRMATION_DEPTH` numérico post-L2 | 5 blocks @ 200ms/block = 1s — insuficiente | Usar `blockTag: 'safe'` como techo del replay |
| `enableAutoPipelining` en Redis Cluster dinámico | MOVED errors en pipeline — batch commands fallan | Seguro en single-node; desactivar si hay resharding/failover dinámico |
| Full rebuild en cada restart | Startup lento incluso para gap corto | Usar `INCREMENTAL_THRESHOLD_SECONDS` basado en wall-clock timestamp |
| `reconcileDuelState` sin shape validation del tuple | `Number(undefined)` silencioso → status incorrecto | Validar `Array.isArray(tuple) && tuple.length >= DUEL_FIELD.STATUS + 1` primero |
| Bot recovery confundido con startup recovery | Patrones mezclados | `bot-recovery.ts` es auto-healing loop; startup recovery es `EventListener + reconcile` |
| Backfill sin split en hardfork | Rango que cruza #55,577,490 (mainnet) / #45,528,550 (Saigon) → error o logs incompletos | Ver §4a y `references/ronin-l2-hardfork-migration.md` |
| Usar Skynet RPC post-hardfork | 100% fallos | Migrar a Conduit / Chainstack / dRPC |
| `reconcileDuelState` sin bounded concurrency con muchos duelos activos | N requests en serie ≫ startup lento; en paralelo sin límite → burst > 100 req/s (RPC rate limit) | Usar `p-limit` con concurrency = 10–20 cuando el número de duelos activos supere ~50 (medir primero) |
| Mutar estado in-memory antes del receipt de emergencyCancel | DuelReaper cancela en memoria antes de que la tx se confirme → inconsistencia si la tx revierte | El código real espera `waitForTransactionReceipt` antes de cualquier mutación in-memory |

---

## 14. Exactly-Once Effects + Outbox (Recovery-Safe)

> **Lazy-load**: `references/exactly-once-outbox-recovery.md` contiene el patrón completo (dedupe inbox con `SET NX EX`, atomic checkpoint+state via Redis `MULTI/EXEC`, outbox vía Redis Streams + `XAUTOCLAIM`). Cargar SOLO al implementar dedup o atomic checkpoints.

Resumen: exactly-once *delivery* es imposible (Two Generals). CryptoDuels logra exactly-once **effects** vía 3 capas — dedupe inbox keyed en `txHash:logIndex` (TTL 24h), state updates idempotentes (`Map.set`, Redis `SET`), outbox via Redis Streams para notificaciones recovery-safe. `MULTI/EXEC` para checkpoint+state atómico.

---

## 15. Ronin L2 Hardfork — Estado Post-Migración (completado 12-may-2026)

> **Lazy-load**: `references/ronin-l2-hardfork-migration.md` contiene plan de cutover completo, dual-mode code, math de chunking pre/post-L2 y semántica de block tags OP Stack.

| Aspecto | Valor post-migración |
|---|---|
| Split point mainnet / Saigon | #55,577,490 / #45,528,550 |
| Block time / finality | ~200ms / `blockTag: 'safe'` (~10-30 min) |
| `INCREMENTAL_THRESHOLD_SECONDS` | 1800 (30 min) |
| `CHUNK_SIZE` en código real | 200n (pendiente actualizar a 500n tras confirmar con RPC provider) |
| Skynet RPC | SUNSET — Conduit / Chainstack / dRPC |
| RPC block range limit post-L2 | ~10.000 bloques (reth default); verificar con provider |

---

## 16. Reference Map

| Topic | Location |
|---|---|
| Event subscription (running state) | `apps/worker/src/events/listener.ts` |
| Checkpoint store real | `apps/worker/src/infra/checkpoint-store.ts` |
| Startup sequence real | `apps/worker/src/index.ts` |
| Duel state manager | `apps/worker/src/duels/state.ts` |
| Startup reconcile | `apps/worker/src/duels/reconcile.ts` |
| Bot self-healing | `apps/worker/src/matchmaking/bot-recovery.ts` |
| Zombie duel cleanup (DuelReaper) | `apps/worker/src/duels/duel-reaper.ts` |
| Redis queue keys reales | `apps/worker/src/matchmaking/redis-queue.ts` |
| Queue state structure | `.claude/skills/matchmaking-engine` |
| Operator nonce recovery | `.claude/skills/operator-wallet-management` |
| Idempotency + outbox + dedupe | `.claude/skills/idempotency-patterns` |
| Redis Streams (XAUTOCLAIM, PEL) | `.claude/skills/redis-patterns` |
| Startup sequence diagram | `references/startup-sequence-diagram.md` |
| Exactly-once outbox pattern | `references/exactly-once-outbox-recovery.md` |
| Ronin L2 hardfork migration | `references/ronin-l2-hardfork-migration.md` |
| viem getLogs docs | https://viem.sh/docs/actions/public/getLogs.html |
| viem getContractEvents | https://viem.sh/docs/contract/getContractEvents |
| OP Stack block tags (safe/finalized) | https://docs.optimism.io/ |
| Ronin L2 hardfork blog | https://blog.roninchain.com/p/ronin-is-coming-home-to-ethereum |
| Ronin node providers (post-Skynet) | https://docs.roninchain.com/developers/tools/node-providers |
| ioredis auto pipelining | https://github.com/redis/ioredis#auto-pipelining |
| ioredis autopipeline cluster issue | https://github.com/redis/ioredis/issues/2075 |
| Redis persistence docs | https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/ |
