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

> **Refresh 2026-11-17 (frontera cadena + resiliencia)** — Pins reales del worker: `viem 2.57.16`, `ws ^8.23.0`, `effect 4.1.4` (`apps/worker/package.json`). Latest estable de viem: **2.58.8** (2026-11-26, [releases](https://github.com/wevm/viem/releases)), con la línea 2.57 parcheada hasta **2.57.20** (2026-11-15, [registry](https://registry.npmjs.org/viem)). El pin `2.57.16` sigue deliberado: el fix del bug de `unsubscribe` que lo motivó es **#5584** (2.58.1), **candidato sin confirmación 1:1** — mover el pin exige re-test del unsubscribe path antes (§20d). Los fixes de transporte de 2.58.1 (socket cerrado al descartar client, `unsubscribe` sin cuelgue, `HttpRequestError` en respuesta HTTP vacía) son relevantes para el path de recovery — ver §20e. Lo que sí toca este skill: **2.57.18** añade el parámetro `blockRange` a `getLogs` y exporta `iterateLogs`, que lee el rango en páginas y divide las que el proveedor rechaza ([#5447](https://github.com/wevm/viem/pull/5447)); la [doc oficial de `getLogs`](https://viem.sh/docs/actions/public/getLogs) todavía no lo documenta, así que el sweep manual de §4 sigue siendo el camino del repo. El mismo release añade `signal` a `waitForTransactionReceipt` ([#5443](https://github.com/wevm/viem/pull/5443), aborta la espera con el motivo del signal) y limita `decodeAbiParameters` a 32× el tamaño de entrada lanzando `AbiDecodingSizeLimitExceededError` ([#5483](https://github.com/wevm/viem/pull/5483)) — anti-DoS al decodificar logs de origen no confiable. **2.58.0** ([#5543](https://github.com/wevm/viem/pull/5543)) acota las caches `withCache` y EIP-1559 de `prepareTransactionRequest` (antes crecían una entrada por client: fuga de memoria en procesos de larga vida), deja de pollear en `waitForTransactionReceipt` cuando el timeout disparó en la primera lectura, pide nonce del `nonceManager` y fees en paralelo, y mantiene la reconexión de clientes WS/IPC descartando el que agota sus intentos. viem no publica security advisories ([advisories](https://github.com/wevm/viem/security/advisories)).
>
> **Riesgos de la familia**: el DoS de agotamiento de memoria por flood de Ping con el peer pausado afecta a `ws >=8.0.0 <8.23.0`; `8.23.0` lo corrige con la opción `maxPendingAutoPongs` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)) — **el repo ya usa `^8.23.0`** (`apps/worker/package.json`), así que el vector está cerrado en el worker. Importa en el peor momento del recovery: cada deploy suelta todos los sockets y el frontend reconecta en masa mientras el worker reconstruye estado (§19b). Effect: pin `4.1.4`, latest `4.1.7` (2026-11-27, [releases](https://github.com/Effect-TS/effect/releases)), patch-only desde `4.1.3` — el floor del fix de terminación del race-loser es `4.1.3` ([#10796](https://github.com/Effect-TS/effect/pull/10796)), ya cubierto por el pin; `4.1.x` corrige que `Effect.race`/`raceFirst`/`raceAll` terminen el loser y no pierdan su resultado tardío ([#10367](https://github.com/Effect-TS/effect/pull/10367)) — es el primitivo que acota el arranque con timeout.
>
> **Block time**: la página oficial de red publica **~2s** para mainnet (chainId 2020) y Saigon (202601), con finality de ~12 min en L1 ([docs.roninchain.com/developers/network](https://docs.roninchain.com/developers/network/)). `RON_SECONDS_PER_BLOCK = 2` (`listener-recovery-strategy.ts:69`) coincide con esa fuente: **no lo bajes a 0.25**. Las cifras de 100-250 ms/bloque que arrastraban versiones anteriores de este archivo no tienen fuente primaria y quedan corregidas aquí, en §8 y en `references/`. **Retirado por falta de fuente primaria**: los rate limits de RPC de Ronin (10 req/s HTTP, 100 subs/día WS, 300-500 req/s por proveedor) — `docs.roninchain.com` no expone esa página hoy, así que no se afirman como dato.
>
> Verificado: 2026-12-01 (delta de versiones: viem 2.58.8 / effect 4.1.7 / ioredis 6.1.0; el contenido del 2026-11-24 sigue vigente). El histórico 2.55.x–2.57.20 sigue vigente y vive resumido en §4b–§4e, §12 y §20.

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

## 2. Startup Sequence (12 steps)

> **Lazy-load**: `references/startup-sequence-diagram.md` contiene el diagrama ASCII completo con cada paso. Cargar SOLO al implementar bootstrap nuevo o debugear orden de arranque.

Orden estricto: (1) validate env → (2) connect Redis → (3) connect Ronin RPC → (4) load checkpoint → (5) sweep/replay de eventos en chunks de 200 bloques (§4) → (6) reconstruct duel map → (7) recover pending VRF → (8) sync operator nonce → (9) reconcile queues → (10) verify no reorg (block hash check) → (11) start WS server → (12) set state `ready`.

**Reglas críticas**: Nunca aceptar WS antes del paso 10. Nunca saltar sync de nonce (paso 8) — nonce stale rompe todas las operator tx. Decisión incremental vs full rebuild en paso 4 (ver §8 para threshold time-based).

---

## 3. Checkpoint Persistence

```typescript
// Redis key (actual: 'worker:lastProcessedBlock' — infra/checkpoint-store.ts:15)
const CHECKPOINT_KEY = 'worker:lastProcessedBlock';

// Read checkpoint at startup
async function loadCheckpoint(redis: Redis): Promise<bigint> {
  const value = await redis.get(CHECKPOINT_KEY);
  if (!value) return 0n; // 0n = DEPLOY_BLOCK equivalent; infra:checkpoint-store.ts:23
  const block = BigInt(value);
  return block;
}

// Atomic SET-if-greater: only update if new block > stored block
// Uses a Lua script for atomicity — infra/checkpoint-store.ts:27-39
// Never use plain redis.set() — a concurrent worker could overwrite a higher value
async function saveCheckpoint(redis: Redis, block: bigint): Promise<void> {
  await redis.eval(
    `
    local current = redis.call('GET', KEYS[1])
    if current == false or tonumber(ARGV[1]) > tonumber(current) then
      redis.call('SET', KEYS[1], ARGV[1])
      return 1
    end
    return 0
    `,
    1,
    CHECKPOINT_KEY,
    block.toString(),
  );
}
```

**Per-event-type vs single checkpoint**: Use a single global checkpoint keyed to the highest block processed across all event types. Separate checkpoints per event add complexity without benefit — all events come from the same contract on the same chain.

**DEPLOY_BLOCK** is the block where the Vault contract was deployed. Store it as a constant or env var — prevents scanning from genesis.

**AOF persistence**: The checkpoint key MUST be persisted with Redis AOF enabled (`appendonly yes`, `appendfsync everysec`). Without AOF, RDB-only snapshots risk losing the last checkpoint between snapshots (up to 15 min). During recovery, this means replaying from an older checkpoint — not data loss, but unnecessary RPC calls.

**Checkpoint corrupto**: `getLastProcessedBlock()` hace `BigInt(value)` sin try/catch (`infra/checkpoint-store.ts:24`) — un valor no numérico (RDB truncado, restauración a medias, escritura manual) lanza durante el arranque y el proceso muere antes de servir `/healthz`, así que Railway lo reintenta en bucle sin recuperarse jamás. No hay auto-cura: es un `DEL worker:lastProcessedBlock` manual (§11 del playbook) seguido de full rebuild desde `DEPLOY_BLOCK`. Si se quiere cerrar el caso sin intervención, el arreglo es tratar el parse fallido como `0n` + log `checkpoint:corrupt_reset` — pendiente en el código, no en este skill.

---

## 4. On-Chain Event Replay

Chunk activo: **200 bloques**, igual antes y después del fork. `CHUNK_SIZE = Number(process.env.RONIN_MAX_BLOCK_RANGE ?? '200')` en `events/constants.ts`, con overrides `RONIN_MAX_BLOCK_RANGE_PRE_L2` / `RONIN_MAX_BLOCK_RANGE_POST_L2`. El repo no usa 500 ni 1000 hoy: 200 funciona contra cualquier proveedor y subirlo es una env var, no un cambio de código. El split pre/post del nodo (`ronin-geth` → `reth`) ya está resuelto dentro de `sweepBlocks` (§4a) — no hay que escribirlo a mano.

El replay real hace **un solo `getContractEvents` por chunk** (ABI completo del vault, no una query por evento) y ordena antes de procesar:

```typescript
// events/block-sweeper.ts + events/listener.ts — camino actual del worker
await sweepBlocks(this.lastProcessedBlock + 1n, latestBlock, (from, to) => {
  return this.fetchAndProcess(from, to, false);
});

const logs = await this.httpClient.getContractEvents({
  address: this.cfg.vaultAddress, abi: vaultAbi, fromBlock, toBlock, strict: true,
});
sortLogs(logs); // blockNumber asc, logIndex asc — viem no garantiza orden
await this.processLogs(logs, toBlock); // avanza el checkpoint atómico al final del chunk
```

`DuelCreated`, `DuelResolved`, `Deposited`, `Withdrawn` y los de VRF llegan en la misma pasada: **1 request por chunk, no 2**. Coste de un downtime de 24h a ~2s/bloque ([block time oficial](https://docs.roninchain.com/developers/network/)): 86 400 / 2 = 43 200 bloques ÷ 200 = **216 chunks = 216 requests**, ~0.6 req/s sostenido — irrelevante para el proveedor.

**Alternativa disponible, no adoptada — viem ≥ 2.57.18**: `iterateLogs` con `blockRange` pagina el rango y divide por su cuenta las páginas que el RPC rechaza ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.18), [#5447](https://github.com/wevm/viem/pull/5447)). Quita el loop manual, pero mueve la política de checkpoint a un iterador opaco y convierte el tamaño de página en detalle del proveedor en vez de una env var; adoptarlo exige conservar el checkpoint por página que hoy da `sweepBlocks`. Mientras la [doc oficial de `getLogs`](https://viem.sh/docs/actions/public/getLogs) no lo documente, el sweep manual es el camino.

**Checkpoint por chunk**: se persiste al final de cada chunk (§3). Por eso un crash pierde como mucho 200 bloques de replay, no el rango entero — con reinicios frecuentes es la diferencia entre arrancar en segundos y en minutos.

### §4a. Hardfork-Split Backfill (ya implementado en `sweepBlocks`)

El corte lo hace `sweepBlocks`: elige el chunk según el bloque y, si un chunk iba a cruzar el fork, lo termina en `HARDFORK_BLOCK - 1n` antes de invocar la callback. No hay dos queries que coordinar ni dos checkpoints que mantener.

```typescript
// events/block-sweeper.ts:23-33
while (current <= toBlock) {
  const chunkSize = getChunkSize(current);      // CHUNK_PRE_L2 | CHUNK_POST_L2
  let end = current + BigInt(chunkSize) - 1n;
  if (end > toBlock) end = toBlock;
  const hf = resolveHardforkBlock();
  if (current < hf && end >= hf) end = hf - 1n; // nunca cruza el fork
  await cb(current, end);
  current = end + 1n;
}
```

Bloques del fork: `55_577_490n` mainnet y `45_528_550n` Saigon (`resolveHardforkBlock()` los elige por `CHAIN_ID`, default 202601). Aplica a full rebuild desde `DEPLOY_BLOCK` (siempre cruza) y a incremental con checkpoint pre-fork. El split no es cosmético: cada mitad corre sobre software de nodo distinto, así que no existe un único límite de rango válido para ambas.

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

**Reorg handling (post-L2)**: NO uses `CONFIRMATION_DEPTH` numérico (depth=5 @ 2s/bloque = 10s; la finality real es ~12 min en L1, [docs.roninchain.com/developers/network](https://docs.roninchain.com/developers/network/)). **DECISION**: el repo usa `latest - margin` (margin=2) en lugar de `safe` porque `safe` en Ronin OP Stack retrasa la chain head 5-6 minutos, lo que haría que el sweep pierda eventos recientes entre ticks. El sweep es idempotente via guards de `handleDuelCreated`, y los logs con `removed: true` los procesa `handleReorg` (`events/reorg-handler.ts`) antes de tocar el checkpoint. Ver `listener-recovery-strategy.ts:23-62`: si la lectura de `safe` falla, el sweep sigue igual (solo se pierde el log `event:poll_sweep_lag`).

**Coste del backfill**: 1 `getContractEvents` por chunk de 200 bloques (§4) → un downtime de 24h son ~216 requests en total (~0.6 req/s). No hay cifra de rate limit de Ronin que cite con fuente primaria, así que el diseño no depende de ninguna: si un proveedor empieza a rechazar rangos, se baja `RONIN_MAX_BLOCK_RANGE` y listo. Skynet SUNSET — ver §8b.

### §4c. getRawTransaction — Forensic Verification (viem 2.55.4+)

`getRawTransaction(hash: `0x${string}`): Promise<string>` devuelve el RLP-encoded blob original de la transacción. Relevante en recovery cuando los logs de `getLogs` parecen inconsistentes post-reorg — los logs pueden estar orfanados mientras la tx sigue confirmada en otra rama.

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

### §6b. SIWE chainId validation (no requireCanonical en prod)

**IMPORTANT**: Viem's `requireCanonical` existe pero la implementacion actual de CryptoDuels NO la usa. En `auth/siwe.ts` se valida via `fields.chainId === this.cfg.chainId` (chainValid gate) — esa es la proteccion real contra chain mismatches. `requireCanonical` de viem es para verificacion contra canonical chain post-reorg, no chain mismatches.

Cuando el worker necesita verificar la identidad de un signer (SIWE nonce validation, signature replay check) durante recovery, validar `chainId` contra la configuracion:

```typescript
import { verifySiweMessage, type SiweMessage } from 'viem';

const verification = await verifySiweMessage({
  message: siweMessage,
  signature: signature,
  domain: process.env.WEBSITE_URL || '',
  clientId: playerId,
  // chainId validation en prod: auth/siwe.ts — fields.chainId === this.cfg.chainId
  // requireCanonical no se usa en produccion (ver rules.yaml: siwe-require-canonical)
});
```

**Relevante en recovery**: si un SIWE session no expiro en Redis (TTL activo) tras crash, el worker debe re-validar signature contra canonical chain antes de reconstituir la connection. La validacion de `chainId` (no `requireCanonical`) es la proteccion contra chain mismatches. Sin efecto en VRF readContract (solo en funciones de verification de firma).

**Fuente**: SIWE chainId validation en auth/siwe.ts — `fields.chainId === this.cfg.chainId` es la proteccion real contra chain mismatches.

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

**ioredis 6.1.0 (latest, 2026-11-23)** — sus reconnect fixes tocan de frente el patrón checkpoint/retry de la recovery ([releases](https://github.com/redis/ioredis/releases)): los comandos no completados que caen en un reconnect ahora se **rechazan** — un `saveCheckpoint` caído falla ruidosamente en vez de perderse en silencio (la garantía de no perder bloques sigue siendo el checkpoint + sweep, §3/§4); la base seleccionada se conserva para los comandos en cola durante el reconnect; y los retry attempts se resetean al llamar `connect()` tras un give-up del cliente — el recovery que reabre la conexión tras `maxRetriesPerRequest` agotadas vuelve a reintentar en vez de morir. El range `^6.0.0` del repo ya lo recoge en la próxima install.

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

Threshold en **tiempo wall-clock** (no bloques fijos: el bloque cambió de cadencia con el fork y una constante en bloques caduca sola). Post-L2 activo: **1800s (30 min)** — un gap mayor implica un checkpoint tan viejo que conviene reconstruir desde `DEPLOY_BLOCK`.

**Implementación actual** (`listener-recovery-strategy.ts`):
- `getBlockNumberSafe()` → `latest - 2` (margin=2) como currentBlock — NO usa `safe` como target
- `chooseRecoveryStrategy(checkpointBlock, currentBlock)` → `gapSeconds = (currentBlock - checkpointBlock) * 2` (2s/bloque — la cifra oficial de red, ver abajo)
- Si `gapSeconds < 1800` → `'incremental'`; else → `'full'`

```typescript
// listener-recovery-strategy.ts:47-55
import { INCREMENTAL_THRESHOLD_SECONDS } from './listener-recovery-strategy.js';

// Ronin publica ~2s/bloque en mainnet y Saigon: https://docs.roninchain.com/developers/network/
const RON_SECONDS_PER_BLOCK = 2;

function chooseRecoveryStrategy(
  checkpointBlock: bigint,
  currentBlock: bigint,
): 'incremental' | 'full' {
  const gapSeconds = Number(currentBlock - checkpointBlock) * RON_SECONDS_PER_BLOCK;
  return gapSeconds < INCREMENTAL_THRESHOLD_SECONDS ? 'incremental' : 'full';
}
```

**No toques `RON_SECONDS_PER_BLOCK`**: con 2s, el umbral de 1800s son ~900 bloques. Si alguien lo baja a `0.25` (la cifra de ~250ms/bloque que circula sin fuente), el umbral pasa a 7200 bloques y el worker elige `full rebuild` para gaps de 30 min que el sweep incremental resolvía en 36 requests: arranque lento en cada deploy con ~8× menos precisión.

**Nota**: `currentBlock` viene de `getBlockNumberSafe()` que retorna `latest - 2`. Esto da near-real-time numbers mientras mantiene un buffer pequeno de reorg de 2 bloques; la idempotencia del sweep (guards de `handleDuelCreated` + `handleReorg`) es lo que cierra el resto del hueco. `DEPLOY_BLOCK` sigue valido post-hardfork — el contrato persiste en L2.

---

## 8b. RPC Providers — Skynet SUNSET

**Skynet (Sky Mavis hosted RPC) ya no aparece en la lista oficial de proveedores** de Ronin ([docs.roninchain.com/developers/tools/node-providers](https://docs.roninchain.com/developers/tools/node-providers)), que hoy lista Alchemy, Chainstack, dRPC, Moralis y Tenderly. Migrar a uno de ellos si el `RONIN_RPC_HTTP`/`RONIN_RPC_WS` apunta a Skynet.

| Proveedor | Notas (según la página oficial) |
|---|---|
| **Chainstack** | RPC + WS con free tier disponible; nodos compartidos y dedicados |
| **dRPC** | Red global distribuida con uptime mantenido por operadores independientes |
| **Alchemy** | RPC + WS, incluye debug APIs |
| **Moralis** | RPC + WS, archive nodes |
| **Tenderly** | RPC + debugging integrado |

No se afirman cuotas ni precios concretos: la página oficial no los publica y las cifras que circulaban (req/mes, CU, $/mes) no tienen fuente primaria. Lo que sí importa para recovery: **el backfill desde `DEPLOY_BLOCK` necesita archive node** (uno no-archive falla o devuelve vacío en rangos viejos) y la suscripción WS post-recovery necesita WS habilitado en el plan contratado. Verificar ambos en el dashboard del proveedor antes de un full rebuild, no durante.

**Configuración dual RPC** (HTTP para el sweep/backfill, WS para live watch):
```typescript
const httpClient = createPublicClient({ chain: ronin, transport: http(process.env.RONIN_RPC_HTTP) });
const wsClient  = createPublicClient({ chain: ronin, transport: webSocket(process.env.RONIN_RPC_WS) });
// httpClient para sweepBlocks()/replay; wsClient para watchContractEvent() post-recovery.
// viem 2.58.0 mantiene la reconexión del cliente WS y descarta el que agota sus intentos:
// el sweep por HTTP es la red de seguridad, no el WS.
```

---

## 17. Bot Recovery — Auto-healing de Stuck Duels

Cuando el bot se queda atrapado en un duelo on-chain (`inDuel=true` pero el duelo no se resolvió), el sistema de bot recovery detecta y cancela automáticamente el duelo atrapado. Este es un patrón de recuperación **operacional** (no de startup), separado de la recovery de restart.

### §17a. Arquitectura (8+ archivos)

| Archivo | Responsabilidad |
|---------|----------------|
| `bot-recovery.ts` | Punto de entrada — `attemptBotRecovery()`: escanea duels del bot, detecta stuck, cancela |
| `bot-recovery-shared-state.ts` | Estado compartido Redis (failures, cooldown, disabled flag) — atomic SET NX/PX, Lua INCR |
| `bot-recovery-redis-keys.ts` | Key builders + TTLs: `cryptoduels:bot:{address}:failures`, `:disabled`, `:last_attempt` |
| `bot-recovery-scan.ts` | Scan de duels recientes del bot (SCAN_GLOBAL_TIMEOUT_MS, per-duel RPC calls) |
| `bot-recovery-timeout.ts` | Timeouts: per-call y global para evitar hang en RPC lento |
| `bot-recovery-state.ts` | State cleanup: clear player duels after recovery |
| `bot-recovery-wallet.ts` | Wallet client desde BOT_PRIVATE_KEY para cancelDuel |
| `lua/atomic-failure-incr.lua` | Script Lua: INCR + EXPIRE en un round-trip atomico |

### §17b. Flujo de recuperación

```
Bot matchmaking tick
  └─► detecta inDuel=true on-chain
      └─► call attemptBotRecovery(botAddress, deps)
           ├─► SET NX PX cooldown (60s rate-limit)
           ├─► SCAN últimos duels del bot
           ├─► para cada duel: readContract(getDuel)
           │   └─► si inDuel=true && createdBlock < umbral → STUCK
           │       └─► simulateContract(cancelDuel) as bot
           │           ├─► success → clearBotRecoveryState() → reset
           │           └─► revert → incrementFailureAndCheck()
           │               └─► si failures >= 3 → setBotDisabled()
           └─► return recovered (true/false)
```

### §17c. Estado Redis (shared across instances)

- **failures**: contador de intentos fallidos de recovery. Lua `INCR` + `EXPIRE` atomico. Si >= 3 → bot se disable.
- **disabled**: flag booleano. Si active → `isBotDisabledByRecovery()` returns `true` → matchmaking skip.
- **last_attempt**: cooldown de 60s via `SET NX PX` — previene que múltiples worker instances hagan recovery simultaneamente.

### §17d. Integración con bot matchmaking (`matchmaking/bot.ts`)

- Cuando `inDuel` on-chain es true → se skip y se llama `attemptBotRecovery()`.
- Recovery exitoso → reset de retry counter + scheduling de re-match 1.5s despues.
- Recovery fail → incrementa failure counter; after 3 failures → bot disabled permanently until manual intervention.
- El health server serve el estado de pause controller que el operator-balance monitor usa para pausar matchmaking.

### §17e. Log events

| Acción | Logger key | Level |
|--------|-----------|-------|
| Scan global timeout | `bot:recovery:scan_global_timeout` | warn |
| RPC timeout during scan | `bot:recovery:rpc_timeout` | warn |
| Scan error (non-timeout) | `bot:recovery:scan_error` | error |
| No active duel found | `bot:recovery:no_active_duel_found` | warn |
| Stuck duel detected | `bot:recovery:stuck_duel_found` | warn |
| Failure counter invalid | `bot:recovery:counter_result_invalid` | error |
| Disabled permanently | `bot:recovery:disabled_permanently` | error |
| Disable persist failed | `bot:recovery:disable_persist_failed` | error |
| Retry scheduled after recovery | `bot:recovery:scheduling_retry` | info |

### §17f. Stuck tx recovery on startup

En bootstrap startup, se llama `nonceQueue.recoverStuckTransactions()` para cancelar nonce gaps stuck (logs: `nonce:stuck_recovery`, `nonce:stuck_recovery_failed`). Esto es independiente del bot recovery — es recovery de operator nonce queue.

**Cross-references**: `concurrency-patterns` (Redis SET NX/PX, Lua scripts), `redis-patterns` §Atomic (EVAL), `resilience-patterns` (operator wallet), `concurrency/in-flight-dedupe.ts` (InFlightDedupe — no confundir: dedup vs recovery).

---

## 18. VRF Request Machine — XState v5

CryptoDuels implementa un maquina de estados XState v5 para modelar el ciclo de vida de cada solicitud VRF: `REQUESTED → PENDING_CALLBACK → FULFILLED | TIMED_OUT`. El maquina es un actor injectable puro (sin I/O), accedido via `createVrfRequestActor()`.

### §18a. Machine definition (`vrf/vrf-request-machine.ts`)

- **States**: `REQUESTED` → `PENDING_CALLBACK` → `FULFILLED` / `TIMED_OUT`
- **Guards**: `requestIdValid` (no zero hash), `duelStillActive` (not RESOLVED), `callbackTimedOut` (elapsed > vrfTimeoutMs)
- **Context**: `duelId`, `requestId`, `requestedAtMs`, `vrfTimeoutMs`, `duelStatus`, `seed`
- **Purity contract**: el actor nunca realiza I/O — duel status se inject via `STATUS_CHANGED` event
- **Clock**: `nowMs` required on `TIMEOUT` event — type-level guarantee (missing = compilation error)
- **Final states**: `FULFILLED` y `TIMED_OUT` son terminales — no outgoing transitions

### §18b. Eventos

| Evento | Estado origen | Acción |
|--------|--------------|--------|
| `REQUEST_SENT { requestId }` | REQUESTED | → PENDING_CALLBACK (guard: requestIdValid) |
| `CALLBACK_RECEIVED { seed, nowMs? }` | PENDING_CALLBACK | → FULFILLED (guard: duelStillActive) |
| `TIMEOUT { nowMs }` | PENDING_CALLBACK | → TIMED_OUT (guard: callbackTimedOut) |
| `STATUS_CHANGED { status }` | any | actualiza duelStatus en context |

### §18c. Integración actual

**IMPORTANT**: El maquina VRF XState **NO está wireado en producción yet** — el flag `VRF_USE_XSTATE` en `config/env-validator.ts:159` controla si se usa. La implementación actual usa el patron legacy de recovery con `readContract` (§6). El cutover se track en un PR separado.

### §18d. VRF Coordinator Alignment Watch

En bootstrap, se arma un `verifyAndWatchVrfCoordinatorAlignment` que verifica que el coordinator VRF en la chain sea el esperado (se logea/act upon misalignment). Se limpia en shutdown via `stopVrfAlignmentWatch()`.

**Cross-references**: `add-game` (VRF integration), `vrf/README.md` (no-implement yet), `duels/creator.ts` (VRF fulfillment path).

---

## 19. Health Server — Endpoints Completos

El health server (`infra/health/server.ts`) es un HTTP server standalone inyectado en bootstrap. Reemplaza el patrón antiguo de `/health/live` + `/health/ready`.

| Endpoint | Path | Response | Auth |
|----------|------|----------|------|
| Liveness | `GET /healthz` | 200 `ok` (always) | none |
| Readiness | `GET /readyz` | 200/503 (checks RPC, Redis, pause) | none |
| Metrics | `GET /metricsz` | Prometheus metrics | METRICS_TOKEN bearer |
| SLO | `GET /sloz` | Error budget + burn rate | METRICS_TOKEN bearer |
| Activity | `GET /activityz` | Recent duel feed (social proof) | none |

**HealthStates**: `starting | ready | draining`. El WS server se bloquea si `state !== 'ready'`.

**Railway**: `healthcheckPath = /healthz` para liveness. No confundir readiness con liveness.

**Bootstrap order** (actual): config → RPC → Redis → infra (mutex, checkpoint, bus) → nonce queue → HTTP server → WS server → event listener → resolvers → `healthServer.setState('ready')` → bot.

---

### §19b. Reconnect storm tras deploy

Cada deploy reinicia el worker y suelta todos los sockets; con miles de jugadores activos, el frontend reconecta en masa justo mientras el proceso reconstruye estado. Tres consecuencias operativas:

- El heartbeat de 30s (`ws/heartbeat.ts`) es el único filtro de sockets muertos. Un peer que inunda Pings con el read loop pausado hace que el servidor acumule Pongs hasta el OOM — y el proceso que cae es el que acaba de reconstruir estado. El vector era real en `ws <8.23.0`; el pin actual `^8.23.0` lleva el fix y la opción `maxPendingAutoPongs` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)). El vector escala por socket, así que pico de reconexión y flood se suman.
- `/readyz` debe seguir en 503 hasta `state === 'ready'` (§19). Un cliente que reconecta durante recovery reintenta con backoff; si se le acepta antes, entra al matchmaking con la cola a medio reconciliar (§7) y puede acabar en dos duelos, que es justo lo que `inDuel` impide on-chain.
- SIWE no necesita recuperación: el socket nuevo se re-autentica desde cero contra el nonce/sesión en Redis (§6b). Nada del proceso anterior se reutiliza.

Aguanta picos porque el estado vive en Redis y on-chain, no en el socket: reconectar no dispara replay ni duplica duelos, y un worker que muere a mitad de reconexión se recupera por el mismo camino que cualquier otro reinicio.

---

## 20. viem 2.57.18–2.58.8 — delta sobre el path de recovery

> **Contexto**: el pin real es `2.57.16` (`apps/worker/package.json`), no 2.56.7. Eso ya incluye todo lo que versiones anteriores de este archivo listaban como pendiente: `2.57.9` (el transport `fallback` deja de descartar el `signal`, [#5258](https://github.com/wevm/viem/pull/5258) — es lo que hace que `Effect.timeout` corte de verdad), `2.57.13` (cuelgue del fallback `eth_getLogs` de `watchEvent` cuando el bloque excede los límites del RPC, [release](https://github.com/wevm/viem/releases/tag/viem%402.57.13)), `2.57.15` (`watchBlocks`/`watchBlockNumber` no se saltan bloques y el catch-up queda en 100 bloques, [#5380](https://github.com/wevm/viem/pull/5380)/[#5381](https://github.com/wevm/viem/pull/5381)) y `2.57.17` (filtros enteros `number` vs `bigint` en `getLogs`/`parseEventLogs`, [#5428](https://github.com/wevm/viem/pull/5428); headers HTTP como `Headers` o tuplas, [#5404](https://github.com/wevm/viem/pull/5404)/[#5389](https://github.com/wevm/viem/pull/5389)). Ninguna requiere acción: ya están en el binario.

### §20a. `blockRange` + `iterateLogs` (2.57.18) — disponible, no adoptado

[#5447](https://github.com/wevm/viem/pull/5447): `getLogs` acepta `blockRange` y se exporta `iterateLogs`; lee el rango en páginas y divide las páginas que el proveedor rechaza. Es el mismo problema que `sweepBlocks` resuelve a mano (§4a). No adoptarlo todavía: la [doc oficial de `getLogs`](https://viem.sh/docs/actions/public/getLogs) no lo menciona, y se perdería el checkpoint por página y el override por env que hoy se operan sin deploy. **Cuándo sí**: si el proveedor empieza a rechazar rangos de 200 de forma intermitente y bajar `RONIN_MAX_BLOCK_RANGE` no alcanza.

### §20b. `signal` en `waitForTransactionReceipt` + límite de decode (2.57.18)

- [#5443](https://github.com/wevm/viem/pull/5443): `waitForTransactionReceipt` acepta `signal` y aborta la espera rechazando con su motivo. Encaja con el timeout del arranque y con el replay de callbacks VRF (§6): antes el `Effect.timeout` cortaba el Effect pero la espera del receipt seguía viva.
- [#5483](https://github.com/wevm/viem/pull/5483): `decodeAbiParameters` limita a 32× el tamaño de entrada lo que decodifica y lanza `AbiDecodingSizeLimitExceededError` — defensa anti-DoS cuando el log no es de confianza. En recovery los logs son de nuestro vault, así que el riesgo es bajo; el valor real es que un log corrupto falla ruidosamente en vez de inflar memoria.

**Fuente**: [viem@2.57.18](https://github.com/wevm/viem/releases/tag/viem%402.57.18).

### §20c. 2.58.0 — memoria y concurrencia en un proceso de larga vida

[#5543](https://github.com/wevm/viem/pull/5543):

- Las caches `withCache` y la de EIP-1559 en `prepareTransactionRequest` quedan **acotadas**: antes crecían una entrada por client. En un worker que corre días entre deploys y crea clients al reconectar, eso era una fuga lenta — y una fuga en el proceso que sostiene checkpoint y cola termina en OOM kill + recovery completo.
- `waitForTransactionReceipt` ya no arranca el polling si su `timeout` disparó en la primera lectura: no queda un bucle de polls huérfano tras un timeout de arranque.
- El nonce del `nonceManager` se espera en paralelo con el resto de parámetros y `estimateFeesPerGas` pide bloque y priority fee en paralelo — menos latencia por operator tx, mismo orden de consumo de nonces.
- Los clientes **WS e IPC siguen reconectando tras un intento fallido** y se descarta el que agota sus intentos (el siguiente request abre socket nuevo). El release documenta el ciclo de vida del socket, **no** un replay de logs perdidos: la garantía de no perder eventos sigue siendo checkpoint + sweep (§3/§4), nunca la reconexión del transport.

**Fuente**: [viem@2.58.0](https://github.com/wevm/viem/releases/tag/viem%402.58.0). Sin breaking changes y sin security advisories ([advisories](https://github.com/wevm/viem/security/advisories)).

### §20d. Decision de upgrade (2.57.16 → 2.57.20 in-line / 2.58.8)

1. Subir el pin exacto en `apps/worker/package.json` y `pnpm install` (nunca `npm`). El salto mínimo es el parche in-line **2.57.20** (2026-11-15, [registry](https://registry.npmjs.org/viem)); `2.58.8` trae además el acotado de caches de 2.58.0. El fix del bug de `unsubscribe` que motivó el pin es [#5584](https://github.com/wevm/viem/pull/5584) (2.58.1) — **candidato, no confirmado 1:1**: antes de mover el pin, re-test explícito del unsubscribe path (re-suscribe de `watchContractEvent` + shutdown drain), no solo la suite.
2. `pnpm --filter worker test:run` — el path de recovery está cubierto por `listener*.test.ts`, `block-sweeper` y `listener-recovery-strategy.test.ts`.
3. `pnpm check:abi-parity` si el upgrade toca el decode de eventos.
4. No rompe nada de las skills vecinas (`on-chain-event-listener`, `resilience-patterns`): las correcciones de 2.57.9–2.57.17 ya están en el pin y 2.57.18–2.58.8 solo añaden opciones, acotan memoria y parchean el transporte WS/HTTP (§20c, §20e).

### §20e. 2.58.1–2.58.8 — fixes de transporte en el path de recovery

Patch-only entre 2.58.0 y 2.58.8, sin breaking; el pin del repo `2.57.16` no cambia. En **2.58.1** ([releases](https://github.com/wevm/viem/releases)) tres fixes tocan directamente al worker:

- [#5597](https://github.com/wevm/viem/pull/5597): el socket se cierra al descartar un client que no reconecta — sin socket colgado en el proceso de larga vida que sostiene checkpoint y cola.
- [#5584](https://github.com/wevm/viem/pull/5584): `unsubscribe` ya no cuelga en fallo de socket — relevante en recovery: una `unsubscribe` colgada en el re-suscribe de `watchContractEvent` o en el shutdown bloqueaba la secuencia de drain. Es el **candidato al bug que motivó el pin 2.57.16, sin confirmación 1:1** — la confirmación es el re-test de §20d, no la existencia del PR.
- [#5578](https://github.com/wevm/viem/pull/5578): una respuesta HTTP vacía lanza `HttpRequestError` en vez de resolver `undefined` — el sweep HTTP que recibe una respuesta vacía del proveedor falla ruidosamente en vez de parecer un chunk sin eventos.

**Supply chain**: viem core sigue sin advisories publicados ([advisories](https://github.com/wevm/viem/security/advisories)); sí hay typosquats del namespace — `viem-multichain` ([GHSA-88qj-pvmg-2jvm](https://github.com/advisories/GHSA-88qj-pvmg-2jvm)), `verify-contract-viem` ([GHSA-rhm2-cc4p-vfxq](https://github.com/advisories/GHSA-rhm2-cc4p-vfxq)) y `@wrenfield/viem` ([GHSA-pm4g-83cj-7858](https://github.com/advisories/GHSA-pm4g-83cj-7858)) — instalar solo `viem`.

**Fuente**: [viem releases](https://github.com/wevm/viem/releases).

**Recomendación**: upgrade low-risk, útil sobre todo por el acotado de caches (§20c) — no por las features nuevas, que este skill todavía no adopta.

### §20f. Fuentes

- viem releases: https://github.com/wevm/viem/releases
- viem 2.58.8 (latest): https://github.com/wevm/viem/releases
- viem 2.58.0: https://github.com/wevm/viem/releases/tag/viem%402.58.0
- viem 2.57.18: https://github.com/wevm/viem/releases/tag/viem%402.57.18
- doc oficial `getLogs`: https://viem.sh/docs/actions/public/getLogs

## Material de referencia

El contenido de profundidad de este documento vive en [`references/9-health-gates.md`](references/9-health-gates.md): 9. Health Gates, 10. Error Handling During Recovery, 11. Recovery Playbook, 12. Common Pitfalls, 13. Exactly-Once Effects + Outbox (Recovery-Safe), 14. Ronin L2 Hardfork — Estado Post-Migración (completado 12-may-2026), 15a. ioredis v6 — Producción Activa + Ioredis-Mock Replacement, 16a. Operator Fee Estimation — Post-Isthmus upgrade (viem 2.55.17+), 16b. SIWE chainId vs requireCanonical (viem 2.55.1+), 16c. Tempo Zone Deposit Bounds — No-Impact for CryptoDuels (viem 2.55.15+), 15. Reference Map.
