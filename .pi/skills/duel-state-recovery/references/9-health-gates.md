# duel-state-recovery — material de referencia

## 9. Health Gates

Two distinct health states with 5 endpoints. Never conflate liveness with readiness:

| Probe | Path | During Recovery | After Ready | Action on failure |
|---|---|---|---|---|
| Liveness | `GET /healthz` | 200 `ok` (process alive) | 200 | Railway restarts pod |
| Readiness | `GET /readyz` | 503 `starting`/`draining` | 200 `ready` (+ checks) | Stop routing traffic |
| Metrics | `GET /metricsz` | 404 (METRICS_TOKEN required) | 200 (prometheus metrics) | Auth failure → 404 |
| SLO | `GET /sloz` | 404 (METRICS_TOKEN required) | 200 (error budget) | Auth failure → 404 |
| Activity | `GET /activityz` | 503 (unavailable) | 200 (recent duel feed) | Cache-Control: public, max-age=15 |

```typescript
import { HealthServer } from '../health/server.js';
import { bootstrapHealthServer } from '../health/bootstrap-health.js';

// In bootstrap.ts:
const { healthServer, pauseController } = bootstrapHealthServer({ config, publicClient, sessions, matchmaking, duelState, redis });
await healthServer.listen(config.port);

// Health state machine
type HealthState = 'starting' | 'ready' | 'draining';
healthServer.setState('ready');  // after full recovery completes
healthServer.setState('draining');  // during shutdown

// Reject WS upgrades until recovery complete
// ws/ commands check healthServer.getState() === 'ready'
```

Railway `healthcheckPath` should point to `/healthz`. Full Railway config: `resilience-patterns` skill → section 9.

**Health deps exposed by readyz**: RPC connectivity, Redis connectivity, matchmaking pause status, queue depth, active duels count, online player count.

---

## 10. Error Handling During Recovery

| Failure | Action | Rationale |
|---|---|---|
| RPC unreachable during replay | Retry 3× with exponential backoff; then `process.exit(1)` | Transient failures (timeout, rate limit) are recoverable; only fatal after retries exhausted |
| Redis unreachable at checkpoint load | `process.exit(1)` | Cannot recover without checkpoint; fatal |
| Recovery takes > 2 minutes | `process.exit(1)` via `setTimeout` | Hung replay; Railway retry is safer than unknown state |
| Partial event chunk failure | Log + retry chunk with smaller size; then exit | Adaptive chunking handles provider limit changes |

```typescript
// Retry wrapper for transient RPC failures
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelay = 1000,
): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      if (attempt === maxRetries) throw err;
      const msg = String(err);
      const retryable = msg.includes('timeout') || msg.includes('rate limit')
        || msg.includes('NETWORK_ERROR') || msg.includes('SERVER_ERROR');
      if (!retryable) throw err;
      const delay = baseDelay * Math.pow(2, attempt);
      console.warn({ action: 'recovery_retry', attempt: attempt + 1, maxRetries, delayMs: delay });
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw new Error('unreachable');
}

// Hard 2-minute timeout — exit and let Railway restart
const timer = setTimeout(() => {
  console.error({ action: 'recovery_timeout' });
  process.exit(1);
}, 120_000);

try {
  workerState = 'recovering';
  const checkpoint = await loadCheckpoint(redis).catch(() => DEPLOY_BLOCK);
  const strategy = await chooseRecoveryStrategy(client, checkpoint);
  const events = await replayEvents(client, redis, vaultAddress,
    strategy === 'full' ? DEPLOY_BLOCK : checkpoint,
    await client.getBlockNumber()
  ).catch(err => { console.error({ action: 'replay_failed', error: String(err) }); process.exit(1); });
  const activeDuels = reconstructDuelMap(events);
  await recoverVrfState(client, vaultAddress, activeDuels);
  await reconcileQueues(redis, activeDuels);
  workerState = 'ready';
  console.info({ action: 'recovery_complete', activeDuels: activeDuels.size, strategy });
} finally {
  clearTimeout(timer);
}
```

**Alert rule**: Log `recovery_timeout` and `replay_failed` with `level: 'fatal'` to your error tracking system.
---

## 11. Recovery Playbook

| Scenario | Symptom | Recovery Action |
|---|---|---|
| Normal deploy | Worker restarts, short gap | Incremental replay from checkpoint; < 30s |
| OOM kill | Process killed mid-operation | Checkpoint may be 1 chunk behind; incremental replay |
| Long outage (> 50 min) | Checkpoint stale | Full rebuild from deploy block |
| RPC down at startup | `replay_failed` in logs | Worker exits; Railway retries; RPC must recover first |
| Redis down at startup | Cannot load checkpoint | Worker exits; fatal; Redis must recover first |
| Corrupt checkpoint | Gap looks wrong | Delete `worker:lastProcessedBlock` from Redis; next boot does full rebuild |
| VRF resolved while down | Duel stuck ACTIVE in memory | `recoverVrfState` detects via `readContract`; removes from active map |
| Player in queue + in duel | Duplicate matchmaking | `reconcileQueues` removes from queue before WS opens |
| Bot stuck in on-chain duel | Bot matchmaking skips (inDuel=true) with no resolution | `bot-recovery.ts` auto-heals: scan → detect → cancelDuel; after 3 failures bot disabled |

**Emergency reset**: `redis-cli DEL worker:lastProcessedBlock` — next boot does full rebuild from `DEPLOY_BLOCK`.

---

## 12. Common Pitfalls

| Pitfall | Problem | Fix |
|---|---|---|
| Not sorting events by blockNumber+logIndex | Duel appears resolved before created | Always sort before reconstructing state |
| getLogs without block chunking | Ronin returns error for > 200 block range | Always chunk with `CHUNK_SIZE = 200n` |
| Saving checkpoint before processing chunk | Crash mid-chunk skips events | Save checkpoint only after processing each chunk |
| Accepting WS before recovery complete | Players join with stale matchmaking state | Gate WS upgrade on `workerState === 'ready'` |
| Reading `DuelCreated` only (not `DuelResolved`) | Active duel map includes resolved duels | Always replay both event types; subtract resolved |
| Not confirming blocks (CONFIRMATION_DEPTH = 0) | Shallow reorg can corrupt state | Use `CONFIRMATION_DEPTH = 5` minimum |
| Concurrency: too many parallel readContract calls | El RPC empieza a rechazar o a limitar | Batch VRF checks in groups of 20 |
| No recovery timeout | RPC hangs forever; worker never becomes ready | Set a hard 2-minute timeout; exit and let Railway retry |
| Nonce not synced after recovery | First operator tx uses stale nonce; fails | Always sync nonce (see `operator-wallet-management`) after event replay |
| Full rebuild every restart | Slow startup even for short downtime | Use incremental/full threshold based on **wall-clock time**, no bloques fijos |
| Threshold en bloques fijos | Falla post-L2 (15-30× más bloques/min) | Usar `INCREMENTAL_THRESHOLD_SECONDS` por timestamp |
| `CONFIRMATION_DEPTH = 5` post-L2 | A 2s/bloque son 10s de buffer; la finality real es ~12 min en L1 ([network](https://docs.roninchain.com/developers/network/)) | Usar `latest - 2` margin + sweep idempotente (la decisión del repo, SKILL §8) |
| Backfill sin split en hardfork | Un rango que cruza block #55,577,490 (mainnet) / #45,528,550 (Saigon) mezcla dos regímenes de nodo en una sola query | `sweepBlocks` corta el chunk en `HARDFORK_BLOCK - 1n` (§4a) |
| Asumir `CHUNK_SIZE = 500/1000` post-L2 | No es lo que corre: el default es 200 en ambos lados del fork y solo se cambia por env | No “optimizar” cambiando el código; medir con `RONIN_MAX_BLOCK_RANGE` |
| `chooseRecoveryStrategy` con `latest` | Bloques del sequencer no confirmados inflan el gap → full rebuild innecesario | Usar `safe` block como referencia en el cálculo del gap |
| Usar Skynet RPC post-hardfork | Servicio dado de baja — 100% de las llamadas fallan | Migrar a Chainstack / dRPC / Alchemy (ver §8b) |
| Replay sin dedupe inbox | Mismo `txHash:logIndex` procesado N veces tras crash mid-chunk | Persistir `Set<string>` de processed log keys en Redis (TTL 24h) |
| Confiar en delivery exactly-once | Imposible (Two Generals); duplicados garantizados | Diseñar **consumers idempotentes** keyed en `txHash:logIndex` — exactly-once **effects**, no delivery |
| Stream consumer crash sin XAUTOCLAIM | Mensajes en PEL nunca se reclaiman | Otro worker corre `XAUTOCLAIM stream group consumer min-idle-time 0` |
| ioredis v6: RESP3 por defecto | Node.js 20+ obligatorio, RESP3 wire protocol cambia respuesta shapes. Si no se setea `protocol: 2`, los clientes existentes que esperan v5 shapes fallan. | Si `protocol: 2` o usar `replyMapping: "legacy"` para mantener v5 shapes. ioredis v6.0.0: https://github.com/redis/ioredis/releases/tag/v6.0.0 |
| ioredis v6: `subscribe` desde `ready` | En v6, los handlers de `subscribe` se firman al evento `ready` (no `connect`). Si se escucha `connect` para subscribe, el handler se dispara antes de que redis este listo. | Escuchar `ready` en vez de `connect`, o check `client.isOpen && client.status === 'ready'` antes de subscribirse. wiki upgrade: https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6 |
| ioredis: `replyMapping: "legacy"` lost in v6 | ioredis 6.0.0-6.1.0 tenian un bug donde `replyMapping: "legacy"` no se aplicaba correctamente en algunos comandos. | Fijarse en ioredis 6.1.0 (latest estable en el registry — **6.1.2 no existe**) y verificar el shape de la respuesta; si el bug persiste, `enableAutoPipelining: true` como fallback. | ioredis latest: https://registry.npmjs.org/ioredis · wiki upgrade: https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6 |
| ioredis en maintenance mode | README dice "maintenance on best-effort basis"; recomienda node-redis para proyectos nuevos | Riesgo a largo plazo: sin nuevas features, posibles bugs sin patch | Trackear ioredis GitHub issues por signal de deprecación |
| XAUTOCLAIM BLOCK sin `blockingTimeout` | Conexión zombie TCP cuelga `XAUTOCLAIM BLOCK` indefinidamente | Configurar `blockingTimeout: 30000` en el cliente ioredis |
| SIWE verification sin validar chainId | Signature válida para otra chain aceptada en recovery | Validar `fields.chainId === cfg.chainId` en `auth/siwe.ts` (§6b). `requireCanonical` de viem es otra cosa (verificación contra canonical chain post-reorg) y NO se usa en prod |
| viem < 2.55.7: `fromBlobs` / `bytesToBigInt` corruptos | Blobs con byte >= 0x80 o bytes de longitud variable se decodifican mal → args de evento con valores incorrectos tras replay | Actualizar a viem ≥ 2.55.7 (§4d) |
| depositNonce post-L2 no usado para dedupe | Mismo deposito replayado N veces (L1→L2) tras crash mid-chunk | viem 2.55.0+ — usar `depositNonce` como dedupe key cuando presente, fallback a `txHash:logIndex` (§4b) |
| viem 2.55.13: expiring nonces consumen slots | Nonces que expiran por `nonceTracker` se consumian como slots sequenciales → podian saltar nonces válidos | viem 2.55.13 fix: expiring nonces no consumen slots (§15a). Actualizar a viem ≥ 2.55.13. |
| viem < 2.56.2: `hexToBigInt`/`hexToNumber` hex odd-length | Hex strings de longitud impar en log fields (blockNumber, logIndex, topics) producen valores numericos incorrectos silenciosos → sort corrupto, montos equivocados, matching imposible | Actualizar a viem ≥ 2.56.2 (§4e). Fix transparente, no requiere cambios de codigo. PR [#4913](https://github.com/wevm/viem/pull/4913). |
| Bot recovery: usar read-modify-write para failure counter | Múltiples worker instances pierden counts → maxFailures nunca alcanzado → bot no disabled | Usar Lua EVAL `atomic-failure-incr.lua` (INCR+EXPIRE en un round-trip) — matchmaking/bot-recovery-shared-state.ts |
| Bot recovery: no verificar isBotDisabledByRecovery() | Bot deshabilitado por 3 failures sigue intentando matchmaking → wasting RPC calls | matchmaking/bot.ts: check isBotDisabledByRecovery() antes de scheduleBotMatch |
| VRF XState: asumir que está wireado en producción | El maquina VRF XState (vrf-request-machine.ts) NO está en producción — flag VRF_USE_XSTATE = false | El cutover se track en un PR separado; la implementación actual usa readContract legacy (§6) |
| Health endpoint: usar /health/live o /health/ready | Estos endpoints ya no existen — el health server usa /healthz (liveness) y /readyz (readiness) | infra/health/server.ts: switch(url) case '/healthz' | '/readyz' | '/metricsz' | '/sloz' | '/activityz' |
| Checkpoint: usar redis.set() plano | Concurrency entre worker instances puede corromper checkpoint (overwrite con valor menor) | Usar SET-if-greater Lua script en infra/checkpoint-store.ts:27-39 |
| Recovery block tag: usar 'safe' como toBlock | 'safe' en Ronin retrasa 5-6 min → sweep pierde eventos entre ticks | Usar latest - 2 margin (listener-recovery-strategy.ts:36). 'safe' solo se consulta para lag observability. |
| Bootstrap: aceptar WS antes de ready | Players pueden unirse a matchmaking antes de que recovery complete | healthServer.setState('ready') es el último paso antes de WS (bootstrap.ts:331) |

---

## 13. Exactly-Once Effects + Outbox (Recovery-Safe)

> **Lazy-load**: `references/exactly-once-outbox-recovery.md` contiene el patrón completo (dedupe inbox con `SET NX EX`, atomic checkpoint+state via Redis `MULTI/EXEC`, outbox vía Redis Streams + `XAUTOCLAIM`). Cargar SOLO al implementar dedup o atomic checkpoints.

Resumen one-liner: exactly-once *delivery* es imposible (Two Generals); CryptoDuels logra exactly-once **effects** vía 3 capas — dedupe inbox keyed en `txHash:logIndex` (TTL 24h), state updates idempotentes (`Map.set`, Redis `SET`), outbox via Redis Streams para notificaciones recovery-safe. Combinado con `MULTI/EXEC` para checkpoint+state atómico (patrón Envio).

Cross-refs: `idempotency-patterns` (patrón completo), `redis-patterns` §Streams (XAUTOCLAIM/PEL).

---

## 14. Ronin L2 Hardfork — Estado Post-Migración (completado 12-may-2026)

> **Lazy-load**: `references/ronin-l2-hardfork-migration.md` contiene el plan de cutover completo, dual-mode code, math de chunking pre/post-L2 y semántica de block tags OP Stack. Cargar SOLO si necesitas referencia histórica o debugear problemas del cutover.

**Estado actual**: migración completada. Todos los workers operan en modo L2.

| Aspecto | Valor post-migración |
|---|---|
| Split point mainnet / Saigon | #55,577,490 / #45,528,550 |
| Block time / finality | ~2s / finality ~12 min en L1 (`safe` como techo retrasa el sweep 5-6 min, por eso el repo usa `latest - 2`) |
| `INCREMENTAL_THRESHOLD_SECONDS` | 1800 (30 min) |
| `CHUNK_SIZE` | 200 (default en ambos lados del fork); override por env `RONIN_MAX_BLOCK_RANGE*` |
| Skynet RPC | SUNSET — Chainstack / dRPC / Alchemy (§8b) |
| `DEPLOY_BLOCK` / dual-mode flag | Sigue válido / ya no necesario |

Ver §4a para split de backfill y §8b para RPCs.
---

## 15a. ioredis v6 — Producción Activa + Ioredis-Mock Replacement

ioredis **6.0.0** está activo en package.json (`^6.0.0`). Los breaks principales se documentan en el §12, pero aqui van los puntos operativos concretos para el worker:

| Cambio v6 | Impacto en CryptoDuels | Estado |
|---|---|---|
| `protocol: "3"` (RESP3) default | Cambia shapes de respuesta — checkpoint parsing, log data parsing esperan v5 shapes | **Fix**: `protocol: "2"` + `replyMapping: "legacy"` en config de Redis |
| Node.js 20+ obligatorio | Railway usa 20.x por defecto — no hay break | **OK** |
| `subscribe` handler en `ready` | Los subscripciones a canales WS no van en `connect` sino `ready` | **Fix**: escuchar `redis.on('ready', ...)` |
| LMOVEM / BLMOVEM | Nuevos comandos Redis 8.10+ — no usados en CryptoDuels yet | **N/A** — future upgrade a Redis 8 |
| Stream `MAXCOUNT`/`MAXSIZE` | Nuevas opciones en XADD — no usadas actualmente | **N/A** |
| Redis 8.10.1 — CVEs críticos | 10+ CVEs including RCE via RDB payload, TLS cert bypass, use-after-free. Railway actualiza provisioned instances automaticamente pero verificar version con `INFO server` post-deploy. | **Nota**: en Railway, verificar `INFO server` y version de Redis tras cualquier deploy o maintenance window |

### ioredis-mock replacement

`ioredis-mock` ha estado sin mantenimiento desde 2023. Fue removido del worker en el commit 9e571bfc. El patrón actual de testing para Redis en el worker:

| Anterior | Actual | Notas |
|---|---|---|
| `ioredis-mock` | `testcontainers` (Redis container real) | Redis real en tests de integracion |
| `ioredis-mock` (unit tests con Redis falso) | `vi.mock('ioredis')` con spies/mocks manuales | Mock solo los metodos que necesitas |

**Test pattern**: `vi.mock('ioredis')` con spies manuales para unit tests; `testcontainers` (Redis 7.x real) para integracion. Ver `vitest-worker-testing` skill para el patron completo.

**Fuentes**:
- ioredis-mock unmaintained: https://github.com/SamVerschueren/ioredis-mock (ultimo commit 2023)
- ioredis v6 upgrade guide: https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6
- ioredis v6 release: https://github.com/redis/ioredis/releases/tag/v6.0.0

---

## 16a. Operator Fee Estimation — Post-Isthmus upgrade (viem 2.55.17+)

viem 2.55.17 cambiao la forma de estimar gas para transactions L2 OP Stack (ronin es OP Stack Isthmus). La formula manual que usaba `estimateFeesPerGas` con L1Block params ya no es precisa — se usa la funcion `getOperatorFee()` del Gas Price Oracle.

**Impacto en CryptoDuels**: El operator wallet manager usa gas estimation para todas las operator tx (deposit withdraw, cancelDuel, etc.). Post-upgrade, con la formula antigua las tx pueden fallar (gas insuficiente) o overpay (gas sobrante).

```typescript
import { getOperatorFee, toCoin } from 'viem/op';   // viem > 2.55.17
import { createPublicClient, http, toHex } from 'viem';

// Nueva forma (viem > 2.55.17):
const operatorFee = await getOperatorFee(httpClient, {
  account: fromHex(process.env.OPERATOR_ADDRESS!, 'hex'),  // 20 bytes, 0x-prefixed
  request: {
    account: vaultAddress,
    value: entryAmount,
    data: '0x...' as `0x${string}`,
  },
});

// La forma nueva: getOperatorFee(account, request)
// Retorna { baseFee: bigint, gasLimit: bigint, l1Fee: bigint }
// Convertir a RON: `toCoin(operatorFee.l1Fee)`
```

**Si se usa viem < 2.55.17**: La forma de estimar sigue funcionando con la formula manual (L1Block + baseFee + gasPrice), pero puede ser inexacta (±20%). Recomendacion: actualizar a viem >= 2.55.17 y usar `getOperatorFee()`.

**Fuente**: Fixed `getOperatorFee` to use the gas price oracle after Isthmus — viem 2.55.17: https://github.com/wevm/viem/pull/4290

---

## 16b. SIWE RFC 3339 Date-Time Required (viem 2.55.16+)

viem 2.55.16 (`#4990`: https://github.com/wevm/viem/pull/4990) hizo `verifySiweMessage` mas estricto: el campo `time` del mensaje SIWE ahora DEBE ser un string RFC 3339 date-time (ISO 8601). viem rechaza mensajes con timestamp invalido — lo que puede hacer que el worker falle al re-validar SIWE sessions post-crash durante recovery.

**Impacto en CryptoDuels**: Durante el startup recovery (§2, paso 6b, §6b), si el worker re-valida SIWE signatures de sessions que sobreviven al crash, y el mensaje SIWE original no tiene `time` en formato RFC 3339, la verificacion falla silenciosamente.

**Formato RFC 3339 correcto** (UTC, con T separador, Z suffix):
```
"Mon, 11 Aug 2025 20:31:00 GMT"   // ✅ RFC 2822 (también valido)
"2025-08-11T20:31:00Z"            // ✅ RFC 3339 (recomendado)
"2025-08-11T20:31:00"             // ❌ Sin timezone — RECHAZADO por viem 2.55.16+
```

**Si generas el SIWE `time` manualmente** (raro, pero posible en tests o mocks), asegurar formato:
```typescript
function nowRFC3339(): string {
  return new Date().toUTCString();  // RFC 2822 (SIME valido en RFC 5322)
  // O para ISO 8601:  new Date().toISOString()  // "2025-08-11T20:31:00.000Z"
}
```

**No impacta la verificacion del lado del worker** (donde el mensaje SIWE viene del cliente). Solo afecta si se genera el tiempo del mensaje manualmente — lo cual no se hace en produccion.

**Fuente**: Required EIP-4361 / RFC 3339 date-time strings and rejected invalid `time` — viem 2.55.16: https://github.com/wevm/viem/pull/4990

---

## 16c. Tempo Zone Deposit Bounds — No-Impact for CryptoDuels (viem 2.55.15+)

viem 2.55.15 (`#5002`: https://github.com/wevm/viem/pull/5002) bounded encrypted Zone deposits a el parent-chain portal caller. Tambien, viem 2.55.18 (`#5016`: https://github.com/wevm/viem/pull/5016) renameo Tempo Earn `recoveryRecipient` → `tempoRefundRecipient`.

**Impacto CryptoDuels: NULO** — CryptoDuels no usa Tempo Earn, Tempo Zone, ni funciones de deposit/withdraw a Tempo. Vault contract solo usa USDC ERC-20 en Ronin L2.

**Fuente Tempo Zone bounds**: Bound encrypted Zone deposits to the parent-chain portal caller — viem 2.55.15: https://github.com/wevm/viem/pull/5002
**Fuente Tempo rename**: Renamed Tempo Earn private entry recovery parameter — viem 2.55.18: https://github.com/wevm/viem/pull/5016

---

## 15. Reference Map

| Topic | Location |
|---|---|
| Event subscription (running state) | `.pi/skills/on-chain-event-listener` |
| Startup sequence + health state machine | `.pi/skills/resilience-patterns` |
| Queue state structure | `.pi/skills/matchmaking-engine` |
| Operator nonce recovery | `.pi/skills/operator-wallet-management` |
| Domain events during recovery | `.pi/skills/event-driven-architecture` |
| Idempotency + outbox + dedupe inbox | `.pi/skills/idempotency-patterns` |
| Redis Streams (XAUTOCLAIM, PEL, persistence) | `.pi/skills/redis-patterns` |
| Railway worker recovery as mitigación | `.pi/skills/railway-general-knowledge` |
| Bot recovery system (self-healing stuck duels) | `apps/worker/src/matchmaking/bot-recovery.ts` (+ 8 sibling files) |
| VRF XState machine (not production yet) | `apps/worker/src/vrf/vrf-request-machine.ts` |
| Checkpoint store (atomic SET-if-greater) | `apps/worker/src/infra/checkpoint-store.ts` |
| Health server (healthz/readyz/metricsz/sloz/activityz) | `apps/worker/src/health/server.ts` |
| Recovery strategy wiring (latest - margin) | `apps/worker/src/events/listener-recovery-strategy.ts` |
| viem getLogs docs | https://viem.sh/docs/actions/public/getLogs.html |
| Ronin L2 hardfork blog | https://blog.roninchain.com/p/ronin-is-coming-home-to-ethereum |
| Ronin RPC limits + L2 cutover | AGENTS.md → Gotchas de Ronin section + RONIN.md |
| OP Stack block tags (safe/finalized) | https://docs.optimism.io/ |
| Ronin node providers (post-Skynet) | https://docs.roninchain.com/developers/tools/node-providers |
| Chainstack Ronin docs | https://docs.chainstack.com/docs/ronin-tooling |
| ioredis auto pipelining | https://github.com/redis/ioredis#auto-pipelining |
| viem getLogs strict mode | https://viem.sh/docs/actions/public/getLogs#strict |
| ioredis blockingTimeout | https://github.com/redis/ioredis#blocking-command-timeout |
| BoltRPC production getLogs pipeline | https://boltrpc.io/blog/eth-getlogs-production-pipeline |
| viem 2.55.11 withRetry fix | https://github.com/wevm/viem/pull/4949 |
| viem 2.55.13 expiring nonces | https://github.com/wevm/viem/pull/4967 |
| ioredis v6 upgrade guide | https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6 |
| viem 2.55.13 Zone withdrawal sender tags | https://github.com/wevm/viem/pull/4980 |
| viem 2.55.16 SIWE RFC 3339 | https://github.com/wevm/viem/pull/4990 |
| viem 2.55.17 Operator Fee post-Isthmus | https://github.com/wevm/viem/pull/4290 |
| viem 2.56.2 hexToBigInt/hexToNumber odd-length fix | https://github.com/wevm/viem/pull/4913 |
| viem 2.56.2 isHash false positive fix | https://github.com/wevm/viem/pull/5042 |
| Redis 8.10.1 — CVEs críticos (RCE, TLS bypass) | https://github.com/redis/redis/releases/tag/8.10.1 |
| XState v5 docs | https://xstate.js.org/docs/ |
