---
name: duel-state-recovery
description: >-
  Worker state recovery for CryptoDuels on restart, crash, or deploy.
  Covers checkpoint persistence (Redis), on-chain event replay with viem getLogs
  (Ronin 200-block chunking, reorg handling), in-memory state reconstruction
  (active duels, pending VRF, matchmaking queues), VRF callback recovery,
  queue reconciliation, startup sequence with health gates, incremental vs full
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
    - "**/*dedupe*"
  bashPattern:
    - "recovery"
    - "restart"
    - "checkpoint"
    - "bootstrap"
    - "replay"
    - "reconcile"
    - "dedupe"
  priority: 88
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed.

> Verificado: 2026-09-28. viem 2.56.9 is the last of the 2.56.x line (2026-09-24); npm dist-tag latest is 2.57.1 (2026-09-29); this repo resolves 2.56.7 via pnpm-lock.yaml. 2.56.9 — `getStorageValues` batch action (NULO — recovery no lee storage directo); `maxUsedGas` opcional en `simulateBlocks` (NULO — recovery no usa simulate). 2.56.8 — [#5100](https://github.com/wevm/viem/pull/5100): declaration inference fix for exported Tempo chains (NULO — CryptoDuels no usa Tempo). 2.56.4–2.56.7: patch releases únicamente (chain additions, linea estimateGas stateOverride fix) — sin breaking changes ni cambios relevantes para recovery. 2.56.2 — [#4913](https://github.com/wevm/viem/pull/4913): **CRÍTICO para recovery** — `hexToBigInt` / `hexToNumber` con hex firmado de longitud impar ahora convierte correctamente en vez de producir valores erróneos silenciosos. Impacto en CryptoDuels: durante replay de eventos via `getLogs`, los fields de log (blockNumber, logIndex, topics) son hex-encoded — un hex odd-length causaba decode corrupto silencioso en viem < 2.56.2, potencialmente generando args de evento con valores numericos incorrectos en `entryAmount`, `prizePool`, o `blockNumber`. [#5042](https://github.com/wevm/viem/pull/5042): `isHash` ya no retorna `true` para hex strings de 63 chars (false positive por redondeo de `size`). [#5029](https://github.com/wevm/viem/pull/5029): Tempo Multisig accounts (NULO). 2.56.0 — Breaking changes SOLO en Tempo Zone/Earn ([#5040](https://github.com/wevm/viem/pull/5040)) — CryptoDuels NO usa Tempo → sin impacto. 2.55.19 — [#5022](https://github.com/wevm/viem/pull/5022): updated multisig implementation (NULO — CryptoDuels usa UUPS, no Safe multisig); [#5018](https://github.com/wevm/viem/pull/5018): Morph Tachyon chains (NULO); [#5017](https://github.com/wevm/viem/pull/5017): YNX Testnet (NULO). 2.55.0 — `depositNonce` / `depositReceiptVersion` en OP Stack receipts; `filterChains` utility (reorg detection multi-chain). 2.55.1 — `blockHash` + `requireCanonical` params en `verifyHash`/`verifyMessage`/`verifyTypedData`/`verifySiweMessage` para signer verification at block fijo via EIP-1898. 2.55.2 — Tempo Zone helpers para encrypted deposit recipients y withdrawal requests (deposit status tracking en recovery). 2.55.4 — `getRawTransaction` action (relevante en recovery: inspeccionar raw tx data post-reorg para verificar tx integrity cuando block logs son inconsistentes). 2.55.7 — hard fixes `fromBlobs` (0x80 boundary), `bytesToBigInt` / `bytesToNumber` (size scaling); previenen decode corruption durante event log parsing en replay. 2.55.11 — `withRetry` fix CRITICAL: ya no hanging cuando shouldRetry o retry delay callback throw (impacta recovery retry logic en §10). 2.55.13 — expiring nonces ya no consumen slots sequenciales (impacto en nonce recovery en §7). 2.55.15 — `#5002`: encrypted Zone deposits limitados al parent-chain portal caller. CryptoDuels no usa Tempo Zone → impacto NULO (§16c). 2.55.16 — `#4990`: SIWE (`verifySiweMessage`) ahora exige RFC 3339 date-time strings (`time` field) y rechaza invalidos. Impacto CRITICO en §6b: SIWE session re-validation post-crash debe formatear timestamp como RFC 3339 ISO 8601 (`YYYY-MM-DDTHH:mm:ssZ`). Viem lanza error si el formato no es RFC 3339 — recovery falla silenciosamente si no se actualiza (§16b). 2.55.17 — `#4290`: Operator Fee estimation cambia a usar `getOperatorFee()` del Gas Price Oracle en lugar de computar manualmente desde L1Block params (post-Isthmus upgrade). Impacto DIRECTO en operator wallet management: post-L2 Ronin (OP Stack Isthmus) las estimaciones de gas son incorrectas usando la formula antigua → operator tx fallan o sobre-pagan gas. Funcion nueva: `getOperatorFee(account, request)` de viem (`viem/op` module). Actualizar cualquier `estimateFe... (line truncated to 2000 chars) 2.55.0 — `depositNonce` / `depositReceiptVersion` en OP Stack receipts; `filterChains` utility (reorg detection multi-chain). 2.55.1 — `blockHash` + `requireCanonical` params en `verifyHash`/`verifyMessage`/`verifyTypedData`/`verifySiweMessage` para signer verification at block fijo via EIP-1898. 2.55.2 — Tempo Zone helpers para encrypted deposit recipients y withdrawal requests (deposit status tracking en recovery). 2.55.4 — `getRawTransaction` action (relevante en recovery: inspeccionar raw tx data post-reorg para verificar tx integrity cuando block logs son inconsistentes). 2.55.7 — hard fixes `fromBlobs` (0x80 boundary), `bytesToBigInt` / `bytesToNumber` (size scaling); previenen decode corruption durante event log parsing en replay. 2.55.11 — `withRetry` fix CRITICAL: ya no hanging cuando shouldRetry o retry delay callback throw (impacta recovery retry logic en §10). 2.55.13 — expiring nonces ya no consumen slots sequenciales (impacto en nonce recovery en §7). 2.55.15 — `#5002`: encrypted Zone deposits limitados al parent-chain portal caller. CryptoDuels no usa Tempo Zone → impacto NULO (§16c). 2.55.16 — `#4990`: SIWE (`verifySiweMessage`) ahora exige RFC 3339 date-time strings (`time` field) y rechaza invalidos. Impacto CRITICO en §6b: SIWE session re-validation post-crash debe formatear timestamp como RFC 3339 ISO 8601 (`YYYY-MM-DDTHH:mm:ssZ`). Viem lanza error si el formato no es RFC 3339 — recovery falla silenciosamente si no se actualiza (§16b). 2.55.17 — `#4290`: Operator Fee estimation cambia a usar `getOperatorFee()` del Gas Price Oracle en lugar de computar manualmente desde L1Block params (post-Isthmus upgrade). Impacto DIRECTO en operator wallet management: post-L2 Ronin (OP Stack Isthmus) las estimaciones de gas son incorrectas usando la formula antigua → operator tx fallan o sobre-pagan gas. Funcion nueva: `getOperatorFee(account, request)` de viem (`viem/op` module). Actualizar cualquier `estimateFeesPerGas` o gas cost manual para operator tx en recovery flow a usar `getOperatorFee()` (§16a). 2.55.18 — `#5016`: Tempo Earn `recoveryRecipient` renombrado a `tempoRefundRecipient` — breaking en `viem/tempo`. CryptoDuels no usa Tempo → impacto NULO (§16c). ioredis 6.0.0 — Node.js 20+ obligatorio, RESP3 por defecto (set `protocol: 2` para v5 wire compat), LMOVEM/BLMOVEM, Redis 8.10 set cardinality, stream MAXCOUNT/MAXSIZE. **Ronin L2 hardfork completado 12-may-2026 (mainnet #55,577,490, Saigon #45,528,550)** — OP Stack + EigenDA activo, block time ~200ms. **Skynet RPC SUNSET** → Chainstack / dRPC / Alchemy (§8b). Backfill que cruce el fork → **split obligatorio** (§4a). `CHUNK_SIZE` post-L2: 500 (conservador). `INCREMENTAL_THRESHOLD_SECONDS`: 1800s. Aug 2026: withRetry CRITICAL fix, expiring nonces, ioredis v6 migrated, ioredis-mock replacement, SIWE RFC 3339 (#4990), Operator Fee post-Isthmus (#4290), Tempo Zone deposit bounds (#5002, no-impact), Tempo renamed (#5016, no-impact) (§16).

# Duel State Recovery — CryptoDuels Worker

## 1. Why Recovery Is Needed

The CryptoDuels worker runs on Railway and restarts on every deploy, OOM kill, or crash. State that lives only in memory is lost. At restart the worker must reconstruct:

| State | Storage | Recovery Method |
|---|---|---|
| Active duels (ACTIVE, not resolved) | On-chain + Redis | Replay `DuelCreated` / `DuelResolved` events |
| Pending VRF (requested, no callback yet) | On-chain | Read `duel.status` via `readContract` |
| Matchmaking queue (waiting players) | Redis | Reconcile against on-chain duel status |
| Last processed block | Redis checkpoint | Read before replay |
| Operator nonce | On-chain | `getTransactionCount(operator, 'pending')` |
| SIWE sessions | Redis TTL | No recovery needed — sessions expire naturally |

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

## 2. Startup Sequence (11 steps)

> **Lazy-load**: `references/startup-sequence-diagram.md` contiene el diagrama ASCII completo con cada paso. Cargar SOLO al implementar bootstrap nuevo o debugear orden de arranque.

Orden estricto: (1) validate env → (2) connect Redis → (3) connect Ronin RPC → (4) load checkpoint → (5) replay events 200-block chunks → (6) reconstruct duel map → (7) recover pending VRF → (8) sync operator nonce → (9) reconcile queues → (10) verify no reorg (block hash check) → (11) start WS server → (12) set state `ready`.

**Reglas críticas**: Nunca aceptar WS antes del paso 10. Nunca saltar sync de nonce (paso 8) — nonce stale rompe todas las operator tx. Decisión incremental vs full rebuild en paso 4 (ver §8 para threshold time-based).

---

## 3. Checkpoint Persistence

```typescript
// Redis keys
const CHECKPOINT_KEY = 'recovery:checkpoint:lastBlock';

// Read checkpoint at startup
async function loadCheckpoint(redis: Redis): Promise<bigint> {
  const stored = await redis.get(CHECKPOINT_KEY);
  return stored ? BigInt(stored) : DEPLOY_BLOCK; // fallback to contract deploy block
}

// Atomic checkpoint update — call after successfully processing each chunk
async function saveCheckpoint(redis: Redis, blockNumber: bigint): Promise<void> {
  await redis.set(CHECKPOINT_KEY, blockNumber.toString());
}
```

**Per-event-type vs single checkpoint**: Use a single global checkpoint keyed to the highest block processed across all event types. Separate checkpoints per event add complexity without benefit — all events come from the same contract on the same chain.

**DEPLOY_BLOCK** is the block where the Vault contract was deployed. Store it as a constant or env var — prevents scanning from genesis.

**AOF persistence**: The checkpoint key MUST be persisted with Redis AOF enabled (`appendonly yes`, `appendfsync everysec`). Without AOF, RDB-only snapshots risk losing the last checkpoint between snapshots (up to 15 min). During recovery, this means replaying from an older checkpoint — not data loss, but unnecessary RPC calls.

---

## 4. On-Chain Event Replay

Post-L2 activo: chunk size **500 blocks** (OP Stack reth; subir a 1000 cuando el RPC lo confirme). Pre-L2 legacy: 200 blocks (Ronin geth hard limit). Si el rango cruza el hardfork → **split obligatorio** (§4a).

```typescript
import { parseAbiItem, type PublicClient } from 'viem';

const HARDFORK_BLOCK_MAINNET = 55_577_490n; // 12-may-2026
const HARDFORK_BLOCK_SAIGON  = 45_528_550n; // 5-feb-2026 testnet
const HARDFORK_BLOCK = process.env.RONIN_NETWORK === 'mainnet'
  ? HARDFORK_BLOCK_MAINNET : HARDFORK_BLOCK_SAIGON;

const CHUNK_SIZE_PRE_L2  = 200n; // Ronin geth legacy
const CHUNK_SIZE_POST_L2 = 500n; // OP Stack reth (conservative)

const DuelCreatedEvent  = parseAbiItem('event DuelCreated(bytes32 indexed duelId, address indexed playerA, address indexed playerB, uint256 entryAmount, uint8 gameType)');
const DuelResolvedEvent = parseAbiItem('event DuelResolved(bytes32 indexed duelId, address indexed winner, uint256 prizePool)');

async function replayChunked(
  client: PublicClient, redis: Redis, vaultAddress: `0x${string}`,
  fromBlock: bigint, toBlock: bigint, chunkSize: bigint,
): Promise<DuelEvent[]> {
  const events: DuelEvent[] = [];
  for (let start = fromBlock; start <= toBlock; start += chunkSize) {
    const end = start + chunkSize - 1n < toBlock ? start + chunkSize - 1n : toBlock;
    const [created, resolved] = await Promise.all([
      client.getLogs({ address: vaultAddress, event: DuelCreatedEvent,  fromBlock: start, toBlock: end, strict: true }),
      client.getLogs({ address: vaultAddress, event: DuelResolvedEvent, fromBlock: start, toBlock: end, strict: true }),
    ]);
    events.push(...created.map(log => ({ type: 'created'  as const, log })));
    events.push(...resolved.map(log => ({ type: 'resolved' as const, log })));
    await saveCheckpoint(redis, end); // checkpoint after each chunk
  }
  return events;
}
```

### §4a. Hardfork-Split Backfill (OBLIGATORIO si el rango cruza el fork)

Si `fromBlock < HARDFORK_BLOCK && toBlock >= HARDFORK_BLOCK`: las dos mitades tienen chunk limits distintos → 2 queries separadas. Aplica en: full rebuild desde `DEPLOY_BLOCK` (siempre cruza) e incremental si checkpoint quedó pre-fork.

```typescript
async function replayEvents(
  client: PublicClient, redis: Redis, vaultAddress: `0x${string}`,
  fromBlock: bigint, toBlock: bigint,
): Promise<DuelEvent[]> {
  const spansFork = fromBlock < HARDFORK_BLOCK && toBlock >= HARDFORK_BLOCK;
  let allEvents: DuelEvent[];

  if (spansFork) {
    const pre  = await replayChunked(client, redis, vaultAddress, fromBlock, HARDFORK_BLOCK - 1n, CHUNK_SIZE_PRE_L2);
    const post = await replayChunked(client, redis, vaultAddress, HARDFORK_BLOCK, toBlock,         CHUNK_SIZE_POST_L2);
    allEvents = [...pre, ...post];
  } else {
    const chunkSize = fromBlock >= HARDFORK_BLOCK ? CHUNK_SIZE_POST_L2 : CHUNK_SIZE_PRE_L2;
    allEvents = await replayChunked(client, redis, vaultAddress, fromBlock, toBlock, chunkSize);
  }

  return allEvents.sort((a, b) =>
    Number(a.log.blockNumber - b.log.blockNumber) || Number(a.log.logIndex - b.log.logIndex));
}
```

### §4b. depositNonce — Dedupe de OP Stack Deposits (viem 2.55.0+)

`getTransactionReceipt` en OP Stack (Ronin L2) ahora retorna `depositNonce` y `depositReceiptVersion` en los receipts. Relevante en recovery: cuando se replayan eventos de depositos (Deposited), `depositNonce` proporciona un identificador unico por-layer-1 para dedupe y replay deterministico post-restart.

```typescript
import { type GetTransactionReceiptReturnType } from 'viem';

interface DepositReceiptInfo {
  depositNonce: bigint | null;
  depositReceiptVersion: bigint | null;
  txHash: `0x${string}`;
  blockNumber: bigint;
  logIndex: number;
}

function extractDepositDedupe(receipt: GetTransactionReceiptReturnType): DepositReceiptInfo[] {
  const events = receipt.logs.flatMap((log, idx) => {
    if (log.topics?.[0] === '0x...DepositedEventHash') {
      return {
        depositNonce: receipt.depositNonce ?? null,
        depositReceiptVersion: receipt.depositReceiptVersion ?? null,
        txHash: receipt.transactionHash,
        blockNumber: receipt.blockNumber,
        logIndex: idx,
      };
    }
    return [];
  });
  return events;
}

// Dedupe key: depositNonce (when present) or txHash:logIndex
function dedupeKey(info: DepositReceiptInfo): string {
  if (info.depositNonce !== null && info.depositNonce > 0n) {
    return `deposit:${info.depositNonce.toString()}`;
  }
  return `${info.txHash}:${info.logIndex}`;
}
```

**Uso en replay**: antes de procesar un evento `Deposited` o `Withdrawn`, verificar si el dedupe key ya fue procesado (persistido en Redis como `dedupe:{key}` con TTL 24h). Si existe, skip — evento ya procesado en un replay previo.

```typescript
async function isAlreadyProcessed(redis: Redis, dedupeKey: string): Promise<boolean> {
  return await redis.exists(`dedupe:${dedupeKey}`) === 1;
}

async function markProcessed(redis: Redis, dedupeKey: string): Promise<void> {
  await redis.setex(`dedupe:${dedupeKey}`, 86400, '1'); // 24h TTL
}
```

**Nota**: `depositNonce` es `null` para transacciones regulares (no deposit L1→L2). En ese caso, fallback a `txHash:logIndex` — el mismo mecanismo de dedupe que ya se usa en `on-chain-event-listener`.

---

**Reorg handling (post-L2)**: NO uses `CONFIRMATION_DEPTH` numérico (depth=5 @ 200ms/block = 1s — insuficiente). Usa `blockTag: 'safe'` (~10-30 min) como `toBlock` en replay; `'finalized'` solo para reconciliación contable.

```typescript
const safeBlock = await client.getBlock({ blockTag: 'safe' });
// pasar safeBlock.number como toBlock a replayEvents()
```

**Rate limit**: Chainstack/dRPC ~300-500 req/s. 2 `getLogs` × 500-block chunks → 24h downtime post-L2 ≈ 3456 reqs. Trivial. Skynet SUNSET — ver §8b.

### §4c. getRawTransaction — Forensic Verification (viem 2.55.4+)

`getRawTransaction(hash: `0x${string}`): Promise<string>` devuelve el RLP-encoded blob original de la transacción. Relevante en recovery cuando los logs de `getLogs` parecen inconsistentes post-reorg — los事 logs pueden estar orfanados mientras la tx sigue confirmed en another branch.

**Caso de uso**: Si un `DuelCreated` log se procesó pero el duel no existe on-chain, recuperar el raw tx para verificar `from`, `to`, `data` (nonce, calldata parsing) y determinar si el log era legítimo o de un bloque orfanado.

```typescript
import { type PublicClient } from 'viem';

async function verifyTxIntegrity(
  client: PublicClient, txHash: `0x${string}`,
): Promise<{ from: `0x${string}`; to: `0x${string}`; data: `0x${string}` } | null> {
  try {
    const raw = await client.getRawTransaction({ hash: txHash });
    // Parse RLP — viem encode/decode utilities or third-party lib
    // At minimum: verify 'to' matches VAULT_ADDRESS
    return null; // Implementar parsing según necesidad forense
  } catch (err) {
    // Tx no encontrada — orfanada por reorg, ignorar
    console.warn({ action: 'tx_not_found_likely_reorg', txHash });
    return null;
  }
}
```

**Fuente**: Added `getRawTransaction` action — viem 2.55.4: https://github.com/wevm/viem/releases/tag/v2.55.4

### §4d. fromBlobs / bytesToBigInt — Hard Fixes (viem 2.55.7+)

viem 2.55.7 incluyo hard fixes criticos que previenen decode corruption durante event log parsing en replay:

- **`fromBlobs`**: corregido boundary `0x80` — blobs con byte `0x80` o mayor ahora se codifican correctamente. En recovery: si un log de evento contiene datos blob con valores >= 0x80, versiones anteriores de viem los decodificaban mal, generando args de evento corruptos.
- **`bytesToBigInt` / `bytesToNumber`**: corregido size scaling — bytes arrays de longitud variable ahora se escalan correctamente a BigInt/Number. En recovery: previene que `entryAmount`, `prizePool`, o otros campos numericos de eventos se interpreten erroneamente post-replay.

**Impacto en CryptoDuels**: estos fixes son transparentes (no requieren cambios de codigo) — solo asegurar que se use viem >= 2.55.7 en el worker. Si se esta en 2.55.4 o anterior, los campos numericos de eventos podrian tener valores incorrectos tras el replay de logs.

**Fuente**: viem 2.55.7 release: https://github.com/wevm/viem/releases/tag/viem%402.55.7

### §4e. hexToBigInt / hexToNumber Odd-Length Fix (viem 2.56.2+)

viem < 2.56.2 tiene un bug donde `hexToBigInt` y `hexToNumber` con hex strings de longitud impar producian valores numericos incorrectos silenciosos (sin error). El bug afecta hex firmado — un byte de padding implicito se pierde, desplazando el valor.

**Impacto en CryptoDuels**: Durante replay de eventos via `getLogs`, los fields del log (blockNumber, logIndex, topics[]) vienen como hex-encoded strings. Un hex odd-length en cualquiera de estos campos causaria:
- `blockNumber` o `logIndex` con valor incorrecto → sort de eventos (§4) se rompe → estado reconstructurado corrupto
- `entryAmount` o `prizePool` de evento con valor incorrecto → duelo con monto equivocado en memoria
- `duelId` o `playerAddress` con hash parcial → matching imposible

**Mitigacion**: Actualizar a viem >= 2.56.2. El fix es transparente (no requiere cambios de codigo). Verificar que `package.json` tenga `"viem": "^2.56.2"` o superior.

**Nota adicional**: viem < 2.56.2 tambien tenia un false positive en `isHash` para hex de 63 chars (PR [#5042](https://github.com/wevm/viem/pull/5042)) — `size` redondeaba 63 chars a 32 bytes, pasando el check. Impacto NULO en recovery (no usamos `isHash` en el replay path), pero relevante si se valida `duelId` o `txHash` con longitud inusual.

**Fuente**: viem 2.56.2 release: https://github.com/wevm/viem/releases/tag/viem%402.56.2

---

## 5. State Reconstruction

```typescript
interface ActiveDuel {
  duelId: `0x${string}`;
  playerA: `0x${string}`;
  playerB: `0x${string}`;
  entryAmount: bigint;
  gameType: number;
  createdAtBlock: bigint;
  vrfPending: boolean;
}

function reconstructDuelMap(events: DuelEvent[]): Map<string, ActiveDuel> {
  const duels = new Map<string, ActiveDuel>();

  for (const { type, log } of events) {
    if (type === 'created') {
      const { duelId, playerA, playerB, entryAmount, gameType } = log.args;
      duels.set(duelId, {
        duelId,
        playerA,
        playerB,
        entryAmount,
        gameType,
        createdAtBlock: log.blockNumber,
        vrfPending: false,
      });
    } else if (type === 'resolved') {
      duels.delete(log.args.duelId); // resolved → not active
    }
  }

  return duels; // remaining entries are active (created but not resolved)
}
```

---

## 6. VRF Callback Recovery

VRF callbacks are handled on-chain by the Vault contract. The worker only needs to detect it happened and update in-memory state. Batch in groups of 20 to respect RPC concurrency limits.

```typescript
// VAULT_ABI must include getDuel(bytes32): { status: uint8, winner: address, vrfRequestId: bytes32 }
// viem ≥ 2.55.7 — fromBlobs / bytesToBigInt hard fixes previenen decode corruption de args
// viem ≥ 2.55.11 — withRetry fix: no hanging cuando shouldRetry/retry delay throw (CRITICAL recovery)
// viem ≥ 2.55.13 — expiring nonces no consumen slots sequenciales
enum DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED }

async function recoverVrfState(
  client: PublicClient, vaultAddress: `0x${string}`, activeDuels: Map<string, ActiveDuel>
): Promise<void> {
  const entries = Array.from(activeDuels.values());
  for (let i = 0; i < entries.length; i += 20) {
    await Promise.all(entries.slice(i, i + 20).map(async (duel) => {
      const result = await client.readContract({
        address: vaultAddress, abi: VAULT_ABI, functionName: 'getDuel', args: [duel.duelId],
      });
      if (result.status === DuelStatus.RESOLVED) {
        activeDuels.delete(duel.duelId);             // resolved while down → remove
      } else if (result.vrfRequestId !== `0x${'0'.repeat(64)}`) {
        duel.vrfPending = true;                       // VRF in-flight → mark pending
      }
    }));
  }
}
```

**Late VRF**: duel ACTIVE with `vrfRequestId` set → VRF callback still incoming. Subscribe to `DuelResolved` (via `on-chain-event-listener` skill) to catch it on arrival.

### §6b. requireCanonical — VRF at Canonical Block (viem 2.55.1+)

Cuando el worker necesita verificar la identidad de un signer (SIWE nonce validation, signature replay check) durante recovery, usar `requireCanonical: true` para garantizar que la verificacion se hace contra la canonical chain y no un reorg orphan:

```typescript
import { verifySiweMessage } from 'viem';

const verification = await verifySiweMessage({
  message: siweMessage,
  signature: signature,
  domain: process.env.WEBSITE_URL || '',
  clientId: playerId,
  requireCanonical: true,    // viem 2.55.1+ — no verifica contra reorg
  blockNumber: safeBlock.number, // opcional: pin a block fijo via EIP-1898
});
```

**Relevante en recovery**: si un SIWE session no expiró en Redis (TTL activo) tras crash, el worker debe re-validar signature contra canonical chain antes de reconstituir la connection. Sin `requireCanonical`, se podría aceptar un signature que fue valida en un bloque que luego fue orfanado por reorg. Sin efecto en VRF readContract (solo en funciones de verification de firma).

**Fuente**: added `blockHash` and `requireCanonical` params to `verifyHash`, `verifyMessage`, `verifyTypedData`, and `verifySiweMessage` — viem 2.55.1: https://github.com/wevm/viem/pull/4823 (still valid in 2.55.10)

---

**ioredis auto-pipelining + RESP3 config (v6):** Habilitar auto-pipelining reduce round-trips TCP durante replay (multiples `saveCheckpoint` en mismo event loop tick). Con ioredis v6, RESP3 es default — set `protocol: "2"` para mantener shapes v5 compatibles con todo el codigo existente:

```typescript
import { Redis } from 'ioredis';

const redis = new Redis(process.env.REDIS_URL, {
  enableAutoPipelining: true,
  autoPipeliningIgnoredCommands: ['xautoclaim'],
  protocol: '2' as const,           // resp3 default en v6, '2' = v5 wire compat
  replyMapping: 'legacy' as const,  // fallback: asegura v5 shapes even si RESP3
  blockingTimeout: 30000,           // previene XAUTOCLAIM BLOCK hang (§12)
});

// ioredis v6: subscribe handlers van a 'ready', no 'connect'
redis.on('ready', () => {
  // subscribe a canales WebSocket aquí (no en 'connect' como en v5)
});
```

**Por qué `protocol: "2"`**: ioredis v6 cambia RESP3 como wire protocol default. RESP3 cambia la estructura de respuestas (maps, sets, arrays nested). Set `protocol: "2"` fuerza wire format RESP2 v5 — seguro y compatible. `replyMapping: "legacy"` se aplica como fallback. Si se quiere usar RESP3 nativo, hay que actualizar todos los parseos de respuesta (checkpoint values, event logs parsing, etc).

---

## 7. Queue Reconciliation

```typescript
async function reconcileQueues(
  redis: Redis,
  activeDuels: Map<string, ActiveDuel>
): Promise<void> {
  const playersInDuel = new Set<string>(
    Array.from(activeDuels.values()).flatMap(d => [d.playerA.toLowerCase(), d.playerB.toLowerCase()])
  );

  const queueKeys = await redis.keys('queue:*'); // e.g. queue:coinflip:1, queue:dice:2
  for (const key of queueKeys) {
    const members = await redis.lrange(key, 0, -1);
    for (const member of members) {
      const { playerId } = JSON.parse(member) as { playerId: string };
      if (playersInDuel.has(playerId.toLowerCase())) {
        await redis.lrem(key, 0, member); // remove all occurrences
        console.info({ action: 'queue_reconcile_remove', playerId, queue: key });
      }
    }
  }

  // Remove stale queue entries older than MAX_QUEUE_AGE_MS
  const MAX_QUEUE_AGE_MS = 5 * 60 * 1000; // 5 minutes
  const now = Date.now();
  for (const key of queueKeys) {
    const members = await redis.lrange(key, 0, -1);
    for (const member of members) {
      const entry = JSON.parse(member) as { playerId: string; enqueuedAt: number };
      if (now - entry.enqueuedAt > MAX_QUEUE_AGE_MS) {
        await redis.lrem(key, 0, member);
        console.info({ action: 'queue_reconcile_stale', playerId: entry.playerId, queue: key });
      }
    }
  }
}
```

---

## 8. Incremental vs Full Recovery

Threshold en **tiempo wall-clock** (no bloques fijos — post-L2 hay 15-30× más bloques/min). Post-L2 activo: **1800s (30 min)** — el `safe` block lag ya es 10-30 min, un gap mayor implica checkpoint potencialmente pre-`safe`.

```typescript
const INCREMENTAL_THRESHOLD_SECONDS = 1800; // 30 min post-L2

async function chooseRecoveryStrategy(client: PublicClient, checkpoint: bigint) {
  const safeBlock      = await client.getBlock({ blockTag: 'safe' }); // NOT 'latest'
  const checkpointBlock = await client.getBlock({ blockNumber: checkpoint });
  const gapSeconds = Number(safeBlock.timestamp - checkpointBlock.timestamp);
  return gapSeconds < INCREMENTAL_THRESHOLD_SECONDS ? 'incremental' : 'full';
}
```

Usar `safe` (no `latest`) evita que bloques del sequencer sin confirmar inflen el gap artificialmente. `DEPLOY_BLOCK` sigue válido post-hardfork — el contrato persiste en L2.

---

## 8b. RPC Providers — Skynet SUNSET

**Skynet (Sky Mavis hosted RPC) está dado de baja** tras el hardfork L2. Migrar a uno de los proveedores oficiales listados en [docs.roninchain.com/developers/tools/node-providers](https://docs.roninchain.com/developers/tools/node-providers):

| Proveedor | Tier gratuito | Soporte WS | Notas |
|---|---|---|---|
| **Chainstack** | 3M req/mes | Sí | Nodos compartidos y dedicados; archive desde tier pago |
| **dRPC** | Sí (CU) | Sí | Red decentralizada, load balancer automático; $49-$499/mes |
| **Alchemy** | 300M CU/mes | Sí | Soporta Ronin L2 desde launch; debug APIs |
| **Moralis** | Sí | Sí | Enterprise-grade, archive nodes, extended RPCs |
| **Tenderly** | Sí | Sí | RPC + debugging integrado |

**Para recovery**: Chainstack o dRPC son los más adecuados — ofrecen nodos archive (necesarios para backfill desde `DEPLOY_BLOCK`) y WS estable para live subscription post-recovery.

**Configuración dual RPC** (HTTP para getLogs backfill, WS para live watch):
```typescript
const httpClient = createPublicClient({ chain: ronin, transport: http(process.env.RONIN_RPC_HTTP) });
const wsClient  = createPublicClient({ chain: ronin, transport: webSocket(process.env.RONIN_RPC_WS) });
// Usar httpClient para replayEvents(); wsClient para watchContractEvent() post-recovery
```

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/9-health-gates.md`](references/9-health-gates.md): 9. Health Gates, 10. Error Handling During Recovery, 11. Recovery Playbook, 12. Common Pitfalls, 13. Exactly-Once Effects + Outbox (Recovery-Safe), 14. Ronin L2 Hardfork — Estado Post-Migración (completado 12-may-2026), 15a. ioredis v6 — Producción Activa + Ioredis-Mock Replacement, 16a. Operator Fee Estimation — Post-Isthmus upgrade (viem 2.55.17+), 16b. SIWE RFC 3339 Date-Time Required (viem 2.55.16+), 16c. Tempo Zone Deposit Bounds — No-Impact for CryptoDuels (viem 2.55.15+), 15. Reference Map.
