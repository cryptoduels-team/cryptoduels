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

> Verificado: 2026-09-08. viem 2.56.3 (latest). 2.56.3 — [#5059](https://github.com/wevm/viem/pull/5059): Tempo Zone portable return types (NULO — CryptoDuels no usa Tempo); [#5061](https://github.com/wevm/viem/pull/5061): Tempo Multisig chain inference (NULO). 2.56.2 — [#4913](https://github.com/wevm/viem/pull/4913): **CRÍTICO para recovery** — `hexToBigInt` / `hexToNumber` con hex firmado de longitud impar ahora convierte correctamente en vez de producir valores erróneos silenciosos. Impacto en CryptoDuels: durante replay de eventos via `getLogs`, los fields de log (blockNumber, logIndex, topics) son hex-encoded — un hex odd-length causaba decode corrupto silencioso en viem < 2.56.2, potencialmente generando args de evento con valores numericos incorrectos en `entryAmount`, `prizePool`, o `blockNumber`. [#5042](https://github.com/wevm/viem/pull/5042): `isHash` ya no retorna `true` para hex strings de 63 chars (false positive por redondeo de `size`). [#5029](https://github.com/wevm/viem/pull/5029): Tempo Multisig accounts (NULO). 2.56.0 — Breaking changes SOLO en Tempo Zone/Earn ([#5040](https://github.com/wevm/viem/pull/5040)) — CryptoDuels NO usa Tempo → sin impacto. 2.55.19 — [#5022](https://github.com/wevm/viem/pull/5022): updated multisig implementation (NULO — CryptoDuels usa UUPS, no Safe multisig); [#5018](https://github.com/wevm/viem/pull/5018): Morph Tachyon chains (NULO); [#5017](https://github.com/wevm/viem/pull/5017): YNX Testnet (NULO). 2.55.0 — `depositNonce` / `depositReceiptVersion` en OP Stack receipts; `filterChains` utility (reorg detection multi-chain). 2.55.1 — `blockHash` + `requireCanonical` params en `verifyHash`/`verifyMessage`/`verifyTypedData`/`verifySiweMessage` para signer verification at block fijo via EIP-1898. 2.55.2 — Tempo Zone helpers para encrypted deposit recipients y withdrawal requests (deposit status tracking en recovery). 2.55.4 — `getRawTransaction` action (relevante en recovery: inspeccionar raw tx data post-reorg para verificar tx integrity cuando block logs son inconsistentes). 2.55.7 — hard fixes `fromBlobs` (0x80 boundary), `bytesToBigInt` / `bytesToNumber` (size scaling); previenen decode corruption durante event log parsing en replay. 2.55.11 — `withRetry` fix CRITICAL: ya no hanging cuando shouldRetry o retry delay callback throw (impacta recovery retry logic en §10). 2.55.13 — expiring nonces ya no consumen slots sequenciales (impacto en nonce recovery en §7). 2.55.15 — `#5002`: encrypted Zone deposits limitados al parent-chain portal caller. CryptoDuels no usa Tempo Zone → impacto NULO (§16c). 2.55.16 — `#4990`: SIWE (`verifySiweMessage`) ahora exige RFC 3339 date-time strings (`time` field) y rechaza invalidos. Impacto CRITICO en §6b: SIWE session re-validation post-crash debe formatear timestamp como RFC 3339 ISO 8601 (`YYYY-MM-DDTHH:mm:ssZ`). Viem lanza error si el formato no es RFC 3339 — recovery falla silenciosamente si no se actualiza (§16b). 2.55.17 — `#4290`: Operator Fee estimation cambia a usar `getOperatorFee()` del Gas Price Oracle en lugar de computar manualmente desde L1Block params (post-Isthmus upgrade). Impacto DIRECTO en operator wallet management: post-L2 Ronin (OP Stack Isthmus) las estimaciones de gas son incorrectas usando la formula antigua → operator tx fallan o sobre-pagan gas. Funcion nueva: `getOperatorFee(account, request)` de viem (`viem/op` module). Actualizar cualquier `estimateFe... (line truncated to 2000 chars) 2.55.0 — `depositNonce` / `depositReceiptVersion` en OP Stack receipts; `filterChains` utility (reorg detection multi-chain). 2.55.1 — `blockHash` + `requireCanonical` params en `verifyHash`/`verifyMessage`/`verifyTypedData`/`verifySiweMessage` para signer verification at block fijo via EIP-1898. 2.55.2 — Tempo Zone helpers para encrypted deposit recipients y withdrawal requests (deposit status tracking en recovery). 2.55.4 — `getRawTransaction` action (relevante en recovery: inspeccionar raw tx data post-reorg para verificar tx integrity cuando block logs son inconsistentes). 2.55.7 — hard fixes `fromBlobs` (0x80 boundary), `bytesToBigInt` / `bytesToNumber` (size scaling); previenen decode corruption durante event log parsing en replay. 2.55.11 — `withRetry` fix CRITICAL: ya no hanging cuando shouldRetry o retry delay callback throw (impacta recovery retry logic en §10). 2.55.13 — expiring nonces ya no consumen slots sequenciales (impacto en nonce recovery en §7). 2.55.15 — `#5002`: encrypted Zone deposits limitados al parent-chain portal caller. CryptoDuels no usa Tempo Zone → impacto NULO (§16c). 2.55.16 — `#4990`: SIWE (`verifySiweMessage`) ahora exige RFC 3339 date-time strings (`time` field) y rechaza invalidos. Impacto CRITICO en §6b: SIWE session re-validation post-crash debe formatear timestamp como RFC 3339 ISO 8601 (`YYYY-MM-DDTHH:mm:ssZ`). Viem lanza error si el formato no es RFC 3339 — recovery falla silenciosamente si no se actualiza (§16b). 2.55.17 — `#4290`: Operator Fee estimation cambia a usar `getOperatorFee()` del Gas Price Oracle en lugar de computar manualmente desde L1Block params (post-Isthmus upgrade). Impacto DIRECTO en operator wallet management: post-L2 Ronin (OP Stack Isthmus) las estimaciones de gas son incorrectas usando la formula antigua → operator tx fallan o sobre-pagan gas. Funcion nueva: `getOperatorFee(account, request)` de viem (`viem/op` module). Actualizar cualquier `estimateFeesPerGas` o gas cost manual para operator tx en recovery flow a usar `getOperatorFee()` (§16a). 2.55.18 — `#5016`: Tempo Earn `recoveryRecipient` renombrado a `tempoRefundRecipient` — breaking en `viem/tempo`. CryptoDuels no usa Tempo → impacto NULO (§16c). ioredis 6.0.0 — Node.js 20+ obligatorio, RESP3 por defecto (set `protocol: 2` para v5 wire compat), LMOVEM/BLMOVEM, Redis 8.10 set cardinality, stream MAXCOUNT/MAXSIZE. **Ronin L2 hardfork completado 12-may-2026 (mainnet #55,577,490, Saigon #45,528,550)** — OP Stack + EigenDA activo, block time ~200ms. **Skynet RPC SUNSET** → Chainstack / dRPC / Alchemy (§8b). Backfill que cruce el fork → **split obligatorio** (§4a). `CHUNK_SIZE` post-L2: 500 (conservador). `INCREMENTAL_THRESHOLD_SECONDS`: 1800s. Aug 2026: withRetry CRITICAL fix, expiring nonces, ioredis v6 migrated, ioredis-mock replacement, SIWE RFC 3339 (#4990), Operator Fee post-Isthmus (#4290), Tempo Zone deposit bounds (#5002, no-impact), Tempo renamed (#5016, no-impact) (§16).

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

## 9. Health Gates

Two distinct endpoints. Never conflate them:

| Probe | Path | During Recovery | After Ready | Action on failure |
|---|---|---|---|---|
| Liveness | `GET /health/live` | 200 (process alive) | 200 | Railway restarts pod |
| Readiness | `GET /health/ready` | 503 `recovering` | 200 `ready` | Stop routing traffic |

```typescript
type WorkerState = 'starting' | 'recovering' | 'ready' | 'draining';
let workerState: WorkerState = 'starting';

app.get('/health/live', (_req, res) => res.json({ status: 'ok', state: workerState }));

app.get('/health/ready', (_req, res) => {
  if (workerState !== 'ready') return res.status(503).json({ status: workerState });
  res.json({ status: 'ready' });
});

// Reject WS upgrades until recovery complete
wsServer.on('headers', () => {
  if (workerState !== 'ready') throw new Error('Worker not ready');
});
```

Railway `healthcheckPath` should point to `/health/live`. Full Railway config: `resilience-patterns` skill → section 9.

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

**Alert rule**: Log `recovery_timeout` and `replay_failed` to Sentry with `level: 'fatal'`.
---

## 11. Recovery Playbook

| Scenario | Symptom | Recovery Action |
|---|---|---|
| Normal deploy | Worker restarts, short gap | Incremental replay from checkpoint; < 30s |
| OOM kill | Process killed mid-operation | Checkpoint may be 1 chunk behind; incremental replay |
| Long outage (> 50 min) | Checkpoint stale | Full rebuild from deploy block |
| RPC down at startup | `replay_failed` in logs | Worker exits; Railway retries; RPC must recover first |
| Redis down at startup | Cannot load checkpoint | Worker exits; fatal; Redis must recover first |
| Corrupt checkpoint | Gap looks wrong | Delete `recovery:checkpoint:lastBlock` from Redis; next boot does full rebuild |
| VRF resolved while down | Duel stuck ACTIVE in memory | `recoverVrfState` detects via `readContract`; removes from active map |
| Player in queue + in duel | Duplicate matchmaking | `reconcileQueues` removes from queue before WS opens |

**Emergency reset**: `redis-cli DEL recovery:checkpoint:lastBlock` — next boot does full rebuild from `DEPLOY_BLOCK`.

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
| Concurrency: too many parallel readContract calls | RPC rate limit exceeded (100 req/s HTTP) | Batch VRF checks in groups of 20 |
| No recovery timeout | RPC hangs forever; worker never becomes ready | Set a hard 2-minute timeout; exit and let Railway retry |
| Nonce not synced after recovery | First operator tx uses stale nonce; fails | Always sync nonce (see `operator-wallet-management`) after event replay |
| Full rebuild every restart | Slow startup even for short downtime | Use incremental/full threshold based on **wall-clock time**, no bloques fijos |
| Threshold en bloques fijos | Falla post-L2 (15-30× más bloques/min) | Usar `INCREMENTAL_THRESHOLD_SECONDS` por timestamp |
| `CONFIRMATION_DEPTH = 5` post-L2 | Solo 0.5-1s de buffer a 200ms/block — insuficiente | Usar block tag `safe` (post-L2) en lugar de offset numérico |
| Backfill sin split en hardfork | Un rango que cruza block #55,577,490 (mainnet) / #45,528,550 (Saigon) lanza error del nodo o devuelve logs incompletos | Usar `replayEvents()` con split automático en §4a |
| CHUNK_SIZE 200 post-L2 | Innecesariamente lento (puede usar 500+); no causa error pero multiplica las llamadas RPC | Usar `CHUNK_SIZE_POST_L2 = 500n` y aumentar a 1000 cuando el RPC lo confirme |
| `chooseRecoveryStrategy` con `latest` | Bloques del sequencer no confirmados inflan el gap → full rebuild innecesario | Usar `safe` block como referencia en el cálculo del gap |
| Usar Skynet RPC post-hardfork | Servicio dado de baja — 100% de las llamadas fallan | Migrar a Chainstack / dRPC / Alchemy (ver §8b) |
| Replay sin dedupe inbox | Mismo `txHash:logIndex` procesado N veces tras crash mid-chunk | Persistir `Set<string>` de processed log keys en Redis (TTL 24h) |
| Confiar en delivery exactly-once | Imposible (Two Generals); duplicados garantizados | Diseñar **consumers idempotentes** keyed en `txHash:logIndex` — exactly-once **effects**, no delivery |
| Stream consumer crash sin XAUTOCLAIM | Mensajes en PEL nunca se reclaiman | Otro worker corre `XAUTOCLAIM stream group consumer min-idle-time 0` |
| ioredis v6: RESP3 por defecto | Node.js 20+ obligatorio, RESP3 wire protocol cambia respuesta shapes. Si no se setea `protocol: 2`, los clientes existentes que esperan v5 shapes fallan. | Si `protocol: 2` o usar `replyMapping: "legacy"` para mantener v5 shapes. ioredis v6.0.0: https://github.com/redis/ioredis/releases/tag/v6.0.0 |
| ioredis v6: `subscribe` desde `ready` | En v6, los handlers de `subscribe` se firman al evento `ready` (no `connect`). Si se escucha `connect` para subscribe, el handler se dispara antes de que redis este listo. | Escuchar `ready` en vez de `connect`, o check `client.isOpen && client.status === 'ready'` antes de subscribirse. wiki upgrade: https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6 |
| ioredis: `replyMapping: "legacy"` lost in v6 | ioredis 6.0.0-6.1.0 tenian un bug donde `replyMapping: "legacy"` no se aplicaba correctamente en algunos comandos. | Actualizar a ioredis 6.1.2+ o set `enableAutoPipelining: true` para fallback. | ioredis wiki upgrade: https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6 |
| ioredis en maintenance mode | README dice "maintenance on best-effort basis"; recomienda node-redis para proyectos nuevos | Riesgo a largo plazo: sin nuevas features, posibles bugs sin patch | Trackear ioredis GitHub issues por signal de deprecación |
| XAUTOCLAIM BLOCK sin `blockingTimeout` | Conexión zombie TCP cuelga `XAUTOCLAIM BLOCK` indefinidamente | Configurar `blockingTimeout: 30000` en el cliente ioredis |
| SIWE verification sin `requireCanonical` post-reorg | Signature aceptada en bloque orfanado → session invalida | viem 2.55.1+ — usar `requireCanonical: true` en `verifySiweMessage` (§6b) |
| viem < 2.55.7: `fromBlobs` / `bytesToBigInt` corruptos | Blobs con byte >= 0x80 o bytes de longitud variable se decodifican mal → args de evento con valores incorrectos tras replay | Actualizar a viem ≥ 2.55.7 (§4d) |
| depositNonce post-L2 no usado para dedupe | Mismo deposito replayado N veces (L1→L2) tras crash mid-chunk | viem 2.55.0+ — usar `depositNonce` como dedupe key cuando presente, fallback a `txHash:logIndex` (§4b) |
| viem 2.55.13: expiring nonces consumen slots | Nonces que expiran por `nonceTracker` se consumian como slots sequenciales → podian saltar nonces válidos | viem 2.55.13 fix: expiring nonces no consumen slots (§15a). Actualizar a viem ≥ 2.55.13. |
| viem < 2.56.2: `hexToBigInt`/`hexToNumber` hex odd-length | Hex strings de longitud impar en log fields (blockNumber, logIndex, topics) producen valores numericos incorrectos silenciosos → sort corrupto, montos equivocados, matching imposible | Actualizar a viem ≥ 2.56.2 (§4e). Fix transparente, no requiere cambios de codigo. PR [#4913](https://github.com/wevm/viem/pull/4913). |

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
| Block time / finality | ~200ms / `blockTag: 'safe'` (~10-30 min) |
| `INCREMENTAL_THRESHOLD_SECONDS` | 1800 (30 min) |
| `CHUNK_SIZE` | 500 (conservador); subir a 1000 cuando el RPC lo confirme |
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
| Event subscription (running state) | `.opencode/skills/on-chain-event-listener` |
| Startup sequence + health state machine | `.opencode/skills/resilience-patterns` |
| Queue state structure | `.opencode/skills/matchmaking-engine` |
| Operator nonce recovery | `.opencode/skills/operator-wallet-management` |
| Domain events during recovery | `.opencode/skills/event-driven-architecture` |
| Idempotency + outbox + dedupe inbox | `.opencode/skills/idempotency-patterns` |
| Redis Streams (XAUTOCLAIM, PEL, persistence) | `.opencode/skills/redis-patterns` |
| Railway worker recovery as mitigación | `.opencode/skills/railway-general-knowledge` |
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
