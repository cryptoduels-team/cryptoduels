---
name: operator-wallet-management
description: >-
  Operator hot wallet management for CryptoDuels backend worker on Ronin.
  Nonce queue — deployed: in-memory serialized NonceQueue class (single-worker);
  scaling path: Redis INCR + viem nonceManager (see references/nonce-queue.md).
  Startup sync from chain getTransactionCount('pending'), in-flight tx tracking, EIP-1559 gas
  estimation (Ronin 20 gwei floor + Gas Suggestion API), Replace-by-Fee
  speed-up and cancel, stuck transaction detection and gap fill, exponential
  gas bump with cap, multi-tx batching with rollback, transaction retry with
  exponential backoff, replacement/speed-up/cancel transactions, balance
  monitoring (RON gas + VRF reserve, 3-tier threshold alerts, auto-pause
  matchmaking on emergency), volume caps (Redis counter with TTL,
  configurable tx/hour limit), stuck transaction recovery, key storage
  (env var / KMS), key rotation via setOperator(), and viem walletClient
  patterns.
  Triggers on operator, nonce, nonceQueue, nonce gap, nonce manager,
  gas, transaction, sendTransaction, retry, stuck, pending, balance, RON,
  VRF fee, key rotation, setOperator, walletClient, hot wallet, replacement,
  speed-up, RBF, createDuel tx, maxFeePerGas, maxPriorityFeePerGas,
  volume cap, tx rate limit, balance monitoring, threshold, alert.
trigger: "cuando se implementa el operator wallet, se gestionan transacciones del backend, o se recuperan transacciones atascadas"
scope: backend
auto_invoke:
  - "Implementing operator transaction sending"
  - "Managing nonces for concurrent transactions"
  - "Implementing nonce assignment for concurrent operator transactions"
  - "Handling stuck or failed transactions"
  - "Recovering stuck or gapped transactions on Ronin"
  - "Monitoring operator wallet balance"
  - "Rotating operator keys"
  - "Configuring EIP-1559 gas parameters for operator sends"
  - "Batching multiple duel transactions in sequence"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/operator/**"
    - "**/*signer*"
    - "**/nonce/**"
    - "**/transaction/**"
    - "**/*nonce*"
    - "**/*gas*"
    - "**/*retry*"
    - "**/*pending*"
  bashPattern:
    - "nonce"
    - "getTransactionCount"
    - "sendTransaction"
    - "waitForTransactionReceipt"
    - "maxFeePerGas"
    - "maxPriorityFeePerGas"
    - "speed-up"
    - "cancel tx"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/operator-send-examples.md` — viem client setup, nonce queue, tx sender with gas estimation
> - `references/operator-recovery-examples.md` — retry manager, balance monitor, key rotation script
> - `references/nonce-queue.md` — Redis-backed queue internals: `syncNonceFromChain`, `reserveNonce`, in-flight tracker, RBF, batching
> - `references/balance-monitoring.md` — threshold evaluator, webhook alerts, VRF runway calc, volume cap implementation
> - `references/security-playbooks.md` — key compromise response sequence, on-chain rate limit contract patterns, defense-in-depth
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. viem 2.51.3 (`^2.51.3` en worker). `nonceManager` default exportado desde `viem/accounts` — API estable. **Deployed pattern**: `NonceQueue` class en memoria (sin Redis, sin `nonceManager` de viem); Redis INCR es el scaling path para multi-worker (ver §3). `prepareTransactionRequest` admite `nonceManager` explícito en 2.50+; el worker no lo usa (envía con nonce explícito). ioredis v5 ESM named import.
>
> **Ronin L2 hardfork completado — 12 mayo 2026** (block 55,577,490, ~10h downtime). Post-L2 OP-Stack confirmado: bloques **2s desplegado** (medido mainnet+Saigon, OP Stack default; el 100-200ms anunciado es target marketing, NO la cadencia real; vs 3s pre-L2), inflación RON <1% anual, base fee treasury-bound (NO burn). `pollingInterval` ~1000ms (≈ block_time/2). `maxPriorityFeePerGas` floor 20 gwei se **mantiene** post-L2. Skynet RPC **sunset** — usar Alchemy/Chainstack/Dwellir/QuickNode. Ver Sección 17.
>
> **Delta 2.51.x:** `sendTransactionSync` estable (§5); `assertChainId` param en `sendTransaction`; `eth_fillTransaction` reduce RPCs de preparación de 3-4 a 1; EIP-7702 ya no experimental. **OP Stack L1 data fee** (post-hardfork): cada tx operator lleva coste L1 adicional — ver §4.1.

# Operator Wallet Management

## 1. Operator Architecture

Pipeline: **Matchmaking Queue → Nonce Queue (Redis INCR, atomic) → Gas Estimator (Ronin Gas API + 20 gwei floor) → `walletClient.sendTransaction` → In-Flight Tracker (`Map<nonce, {hash, submittedAt, data}>`) + Receipt Poller (pollingInterval matches block time, see § 17 for L2) → on success: state update; on `onReplaced`/timeout: Retry Manager (backoff, speed-up, cancel)**.

The operator is the only EOA that calls `createDuel()` on the Vault. It pays VRF `msg.value` from its RON balance. Players never sign individual duel transactions.

---

## 2. viem Setup for Ronin

```typescript
import { createWalletClient, createPublicClient, http, defineChain, parseGwei } from 'viem';
import { privateKeyToAccount, nonceManager } from 'viem/accounts';

export const ronin = defineChain({
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [process.env.RONIN_RPC_URL!] } },
  fees: { defaultPriorityFee: parseGwei('20') }, // HARD floor — below = dropped (confirmado post-L2)
});

const account = privateKeyToAccount(`0x${process.env.OPERATOR_PRIVATE_KEY!}`, { nonceManager });
export const walletClient = createWalletClient({ account, chain: ronin, transport: http() });
export const publicClient = createPublicClient({ chain: ronin, transport: http() });
```

> **Nota deployed**: `clients.ts` no incluye `fees.defaultPriorityFee` — el floor se enforza en la capa de send. Añadir `fees` a `defineChain` es refuerzo recomendado, no obligatorio.

**RPC Providers (post-Skynet sunset):** Skynet RPC fue discontinuado con el hardfork L2. Usar: Alchemy, Chainstack, Dwellir, o QuickNode. Evitar el RPC público de Ronin para producción (rate-limited). Configurar `RONIN_RPC_URL` con proveedor third-party.

Full setup with testnet config: see [`references/operator-send-examples.md`](./references/operator-send-examples.md) § operator-setup.ts

---

## 3. Nonce Management

**Deployed pattern** (`apps/worker/src/operator/nonce-queue.ts`): `NonceQueue` class — cola serializada en memoria, un item a la vez. Sin Redis, sin viem `nonceManager`. Nonce se incrementa solo tras broadcast exitoso. Auto-retry con `sync()` en errores `nonce too low` (hasta 3 intentos). Drains gracefully en shutdown.

| Strategy | Deployed? | Use Case | Pros | Cons |
|---|---|---|---|---|
| In-memory `NonceQueue` | **YES** | Single-worker (CryptoDuels) | Más simple, serialización perfecta | In-process only — perdido en crash, reinicia con `sync()` |
| Redis `INCR` + startup sync | Scaling path | Multi-restart / multi-worker | Atomic, crash-safe | Necesita Redis + sync on startup |
| viem `nonceManager` | No (solo auth SIWE) | `Promise.all` sends en burst | Built-in, no infra | In-process only, limitado a concurrent sends |
| Redis + `nonceManager` combinados | No (scaling path) | High-throughput multi-worker | Crash safety + burst concurrency | Mayor setup |

**Key rules:** startup `sync()` siempre antes de aceptar txs; nonce incrementa solo tras broadcast exitoso; `processNext()` serial (un item a la vez); nunca enviar N+1 si N está stuck.

```typescript
// Startup sync — NonceQueue.sync()
this.currentNonce = await publicClient.getTransactionCount({ address: operator, blockTag: 'pending' });
```

> **Gotcha viem #3142**: anterior a 2.49 consumía nonce aunque `estimateGas` fallara. Corregido en 2.49+; patrón defensivo (estimar ANTES de incrementar) correcto por diseño — mantenido en el deployed pattern.

Full Redis-backed queue + scaling patterns: see [`references/nonce-queue.md`](./references/nonce-queue.md)

---

## 4. EIP-1559 Gas on Ronin

| Parameter | Value | Notes |
|---|---|---|
| `baseFee` floor | 1 gwei (dinámico) | Promedio 20 bloques; bufferizado ×2 por la API |
| `maxPriorityFeePerGas` floor | **20 gwei** | HARD — confirmado post-L2; por debajo = tx dropped |
| `maxFeePerGas` minimum | baseFee×2 + 20 gwei | Típicamente 22–26 gwei en práctica post-L2 |
| Gas Suggestion API | `GET /gas/suggestion` | Returns medium/high tiers (NOT slow/standard/fast post-L2) |
| Block time | **2s** desplegado (post-L2 OP Stack; 100-200ms = target marketing) | `pollingInterval: 1000` (≈ block_time/2) para `waitForTransactionReceipt` |
| `estimateGas` buffer | ×1.2 | Add 20% safety margin on limit |

**Gas Suggestion API (post-L2):**
```
GET https://api.roninchain.com/gas/suggestion
Response: { chain_name, type: "eip-1559", base_fee_per_gas, medium: { max_priority_fee_per_gas, max_fee_per_gas }, high: {...} }
```
Post-L2: la respuesta ya no usa `slow/standard/fast` — usar `medium` como tier estándar, `high` para urgencia. `base_fee_per_gas` ya viene bufferizado ×2 desde la API.

```typescript
const GAS_FLOOR = parseGwei('20'); // Ronin hard floor — confirmado post-L2

async function getGasParams() {
  const suggestion = await fetch('https://api.roninchain.com/gas/suggestion').then(r => r.json());
  const apiPriority = BigInt(suggestion.medium.max_priority_fee_per_gas);
  const maxPriorityFeePerGas = apiPriority > GAS_FLOOR ? apiPriority : GAS_FLOOR;
  // base_fee ya viene ×2 desde la API; calcular maxFeePerGas sobre él
  const baseFeeBuffered = BigInt(suggestion.base_fee_per_gas);
  const maxFeePerGas = baseFeeBuffered + maxPriorityFeePerGas;
  return { maxPriorityFeePerGas, maxFeePerGas };
}

// Alternativa: delegar a viem (recomendado para simplicidad)
// const fees = await publicClient.estimateFeesPerGas();
// fees.maxFeePerGas y fees.maxPriorityFeePerGas ya aplicados con chain.fees
```

**NEVER** hardcode `gasPrice` o `gasLimit`. Usar `estimateGas()` + clamp, o `provider.getFeeData()` / `estimateFeesPerGas()`.

### 4.1 OP Stack L1 Data Fee (post-hardfork)

Ronin es OP Stack desde mayo 2026. Cada tx L2 lleva una **L1 data fee** — coste de publicar bytes de la tx en Ethereum L1 — adicional al gas L2.

- GasPriceOracle predeploy: `0x420000000000000000000000000000000000000F` (estándar OP Stack)
- Estimación L1 fee: `publicClient.estimateL1Fee({ account, to, data, value })` de `@viem/op-stack`
- Estimación total (L1 + L2 + operator fee): `publicClient.estimateTotalFee(...)`

**Impacto práctico:** L1 data fee típicamente < 0.001 RON por `createDuel`. Añadir **margen ≥10%** en reservas RON y en `projected_runway_hours` (§9.4). Si `@viem/op-stack` no está instalado, el nodo cobra la fee igualmente — la omisión en estimación solo infraestima las reservas, no bloquea txs.

---

## 5. Transaction Lifecycle

```
queue item arrives
    │
    ▼
estimateGas() ──► throws? ──► log + discard (do NOT increment nonce)
    │
    ▼
assign nonce (Redis INCR)
    │
    ▼
walletClient.sendTransaction()
    │
    ▼
waitForTransactionReceipt({ timeout: 60_000, pollingInterval: 3_000 })
    │
    ├── success ──► updateDuelState(receipt)
    ├── onReplaced ──► detect speed-up vs external replacement
    └── timeout  ──► RetryManager.speedUp(hash, nonce)
```

```typescript
const receipt = await publicClient.waitForTransactionReceipt({
  hash,
  timeout: 60_000,
  pollingInterval: 1000, // post-L2: bloques 2s desplegado (≈ block_time/2) — era 3000ms pre-L2
  onReplaced: (replacement) => {
    logger.warn({ replacement }, 'tx replaced');
    // Handle: update internal hash tracking
  },
});
```

**`sendTransactionSync` (viem 2.51+):** combina send + receipt en una llamada — equivalente a `sendTransaction` + `waitForTransactionReceipt`. **No usar en el hot path principal**: si el proceso cae entre send y receipt, la tx queda huérfana. Reservar para herramientas de admin donde la simplicidad prima sobre la resiliencia.

Full sender with VRF fee: see [`references/operator-send-examples.md`](./references/operator-send-examples.md) § tx-sender.ts

---

## 6. Replace-by-Fee (RBF)

**EIP-1559 minimum bump**: new `maxPriorityFeePerGas` ≥ 10% higher than replaced tx. Practical guidance (MetaMask 2026 reference): `maxFeePerGas` ≥ **30%** higher absorbs base-fee swings during congestion — esp. relevant on Ronin post-L2 (base fee adjusts every block; deployed block time is 2s, OP Stack default — not the 100-200ms marketing target).

**Gas bump strategies:**

| Strategy | maxPriorityFeePerGas | maxFeePerGas | Use Case |
|---|---|---|---|
| Percentage (minimum) | `old × 1.1` | `old × 1.1` | EIP-1559 hard floor |
| Recommended (production) | `old × 1.1` | `old × 1.3` | Resists base fee spikes |
| Time-based escalation | 1.1 @ 60s, 1.3 @ 120s, 1.5 @ 300s | mirror priority factor | Automated tiers |
| Hard cap | `min(bumped, 100 gwei)` | `min(bumped, 200 gwei)` | Prevent overpay |

```typescript
const MAX_GAS_CAP = parseGwei('100'); // never overpay
function bumpGas(old: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }, factor = 1.1) {
  const bump = (v: bigint) => {
    const bumped = (v * BigInt(Math.ceil(factor * 1000))) / 1000n;
    return bumped > MAX_GAS_CAP ? MAX_GAS_CAP : bumped;
  };
  return { maxPriorityFeePerGas: bump(old.maxPriorityFeePerGas), maxFeePerGas: bump(old.maxFeePerGas) };
}
```

**Speed-up** (same nonce, bumped fees): resubmit same `data`, `to`, `value` with new gas.
**Cancel** (self-send, same nonce, 0 value):
```typescript
await walletClient.sendTransaction({
  to: account.address, value: 0n, nonce: stuckNonce, ...bumpedGasParams,
});
```

Full RBF implementation: see [`references/nonce-queue.md`](./references/nonce-queue.md) § RBF

---

## 7. Error Classification

| Error / Code | Action | Retry? |
|---|---|---|
| `nonce too low` | Reset nonce from chain | Yes (with new nonce) |
| `replacement transaction underpriced` | Bump fees ≥ 10% | Yes |
| `transaction reverted` | Log + discard | **NO** |
| `insufficient funds` | Alert + pause queue | NO — wait for top-up |
| `gas too low` | Re-estimate + bump × 1.5 | Yes |
| Receipt timeout | Speed-up (same nonce, +10% fees) | Yes |
| RPC 429 | Backoff + retry | Yes |

**Backoff formula:** `min(1000ms × 2^attempt + rand(0, 500ms), 30_000ms)`

---

## 8. Stuck Transaction Recovery

**Detection algorithm:**
1. On startup: `chainNonce = getTransactionCount(address, "pending")`
2. Compare with last known submitted nonce from Redis
3. If `chainNonce < localNonce` → transactions are stuck in mempool
4. Fetch pending txs from mempool; identify which nonces are missing

**Gap fill procedure:**
```
for nonce in [chainNonce .. localNonce - 1]:
    if nonce not in mempool:
        submit cancel tx (0-value self-send, same nonce, high gas)
    elif tx.maxFeePerGas < currentBaseFee + 20gwei:
        submit speed-up tx (same nonce, bumped gas)

Automatic modes:
  TX stuck > 60s  → speed-up (10% gas bump)
  TX stuck > 120s → cancel  (20% gas bump)
  Manual recovery → POST /admin/recover-nonce
```

**Sequential processing**: Fix nonce N before touching N+1 — never submit N+1 hoping N unblocks.

Full recovery playbook: see [`references/nonce-queue.md`](./references/nonce-queue.md) § recovery

---

## 9. RON Balance Monitoring & Alerts

Operator needs RON for `createDuel` gas + VRF `msg.value`. Running out halts duel creation. **Polling**: `setInterval` 60s — NEVER `watchBlocks` (Ronin WS subs cap 100/day).

### 9.1 Tiers + Alert Routing

| Tier | Operator RON | Vault RON | Sentry | Webhook | Auto-pause |
|---|---|---|---|---|---|
| HEALTHY | ≥ 5 | ≥ 2 | — | — | — |
| WARNING | < 5 | < 2 | warning | — | — |
| CRITICAL | < 1 | < 0.5 | error | yes | — |
| EMERGENCY | < 0.1 | < 0.1 | fatal | P1 | **YES** |

### 9.2 Auto-Pause on EMERGENCY

At < 0.1 RON: set `matchmakingPaused = true`; new `JOIN_QUEUE` returns `SERVICE_TEMPORARILY_UNAVAILABLE`; in-progress duels continue (nonce already reserved); auto-resume when above WARNING (5 RON). Why not pause at CRITICAL? < 1 RON still buys ~40-200 txs (gas ~0.005-0.025); EMERGENCY = ~4-20 txs left.

### 9.3 VRF Reserve + Invariant

- VRF reserve: `reserveNeeded = VRF_FEE × (SCARD('duels:pending_vrf') + 10)`; baseline ~0.01 RON/req. Alert if `vaultBalance < reserveNeeded`.
- USDC invariant: `balanceOf(vault) == sum(balances) + sum(escrows)` — any mismatch → pause + full audit (NOT just an alert).

Gauges: `operator.ron_balance`, `vault.ron_balance`, `operator.tx_per_hour`, `operator.projected_runway_hours` (= balance / (avg_gas × tx_per_hour)), `operator.alert_tier` (0–3), `operator.matchmaking_paused` (0/1). Full implementation: see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

---

## 10. Volume Caps

Volume caps prevent runaway operator spending if a bug causes tx spam. Without caps, a matchmaking loop bug could drain the wallet in minutes.

### 10.1 Configuration

| Parameter | Default | Description |
|---|---|---|
| `MAX_CREATE_DUEL_PER_HOUR` | 100 | Max `createDuel` txs per rolling hour |
| `VOLUME_CAP_WARNING_PCT` | 80 | Alert when this % of cap reached |

### 10.2 Redis Counter with TTL

- Key: `operator:createDuel:count` — `INCR` on each createDuel attempt
- TTL: 3600s (1 hour), set only on first increment (`count === 1`)
- **Hard cap**: `count > MAX` → reject tx, Sentry error, webhook alert
- **Warning**: at 80% of cap → Sentry warning, structured log
- Crash-safe: Redis persists the counter; TTL auto-resets hourly

### 10.3 Integration with Transaction Lifecycle

Insert **before** `estimateGas` in the tx lifecycle (Section 5):

```
queue item → checkAndIncrementVolumeCap() → estimateGas() → assign nonce → send
                     │
                     └── false → reject + requeue with delay
```

If `estimateGas` fails after counter increment, count is slightly inflated. Acceptable — safety mechanism, not billing. TTL resets hourly.

Env vars: `MAX_CREATE_DUEL_PER_HOUR=100`, `ALERT_WEBHOOK_URL`, `PAGERDUTY_ROUTING_KEY`. Full implementation: see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

---

## 11. Key Storage & Rotation

**Storage tiers:**

| Tier | Method | Use | Risk |
|---|---|---|---|
| Dev | `OPERATOR_PRIVATE_KEY` env var | Local only | Plain text in env |
| Prod minimum | Railway sealed variable | CI/CD | Accessible via Railway API |
| Recommended | AWS KMS + `@aws-sdk/client-kms` | Production | Key never leaves KMS (FIPS 140-3 HSM) |
| Maximum | HSM (Hardware Security Module) | High-value | Cost + complexity |

**Key rotation via `setOperator()`** (zero-downtime):

```
1. Fund new operator address with RON (gas) and verify
2. Call vault.setOperator(newOperator) — owner-only
3. Update Railway / KMS to new key
4. Redeploy worker with new key active
5. Confirm new worker is processing transactions
6. Drain old operator: send remaining RON to treasury
7. Revoke old key from secrets store
```

Critical: new operator must be set on-chain **before** old process stops. Overlap by ≥ 1 block confirmation.

Full rotation script: see [`references/operator-recovery-examples.md`](./references/operator-recovery-examples.md) § key-rotation.ts

---

## 12. Hotspot Mitigation

| Hotspot | Mitigation | At Scale |
|---|---|---|
| **Vault contract** | Batch + async processing | Not shardable (single source of truth) |
| **Operator wallet** | Nonce queue with Redis INCR (§3) | Multiple operator wallets with round-robin |
| **Popular tier queue** | Redis sorted set + `ZPOPMIN` | Partition per tier — already isolated |

**Pattern**: Identify → Queue/Batch → Shard (if domain allows) → Monitor. Anti-pattern: adding workers without fixing the shared resource.

---

## 13. Anti-Patterns

| Anti-Pattern | Correct Approach |
|---|---|
| Hardcoding `gasPrice` or `gasLimit` | Always `estimateGas()` + clamp to floor; usar `estimateFeesPerGas()` |
| `maxPriorityFeePerGas < 20 gwei` | Hard floor 20 gwei — confirmado post-L2; usar `defaultPriorityFee` en chain config |
| Usar tiers `slow/standard/fast` de Gas API | Post-L2 la API devuelve `medium/high` — actualizar parseo |
| `pollingInterval: 3000` post-L2 | Reducir a ~1000ms — bloques son 2s desplegado en OP Stack. `clients.ts` ya usa 1000ms ✓ |
| Incrementing nonce before `estimateGas` | Estimate first, increment only on successful send (viem #3142 fixed en 2.49+; patrón correcto por diseño) |
| Submitting N+1 while N is stuck | Unblock N first via speed-up or cancel |
| Retrying a reverted transaction | Reverts are logic errors — log, discard, alert |
| Gas bump < 10% on RBF | Minimum 10% required by EIP-1559 |
| Not persisting `inFlight` to Redis | Crash loses pending tx data — persist on every mutation |
| Parallel nonce without atomicity | Use Redis INCR — `getTransactionCount` in parallel produces duplicates |
| No volume cap on createDuel | Matchmaking bug can drain operator RON in minutes — cap tx/hour |
| Storing private key in code or logs | env var minimum; KMS recommended |
| `watchBlocks` for balance checks | Wastes Ronin WS subscriptions — use `setInterval` |
| Usando Skynet RPC en producción | Skynet está sunset — migrar a Alchemy/Chainstack/Dwellir/QuickNode |
| Pausing matchmaking at WARNING | Too aggressive — WARNING has ~40-200 txs runway. Pause at EMERGENCY |
| `eth_getLogs` cruzando block 55,577,490 | Partir query en dos rangos: pre-fork y post-fork (§ 17.2) |
| Ignorar L1 data fee en presupuesto RON | Post-hardfork, cada tx tiene coste L1 adicional — sumar margen ≥10% a reservas RON (§ 4.1) |
| Usar `sendTransactionSync` en el hot path principal | Si el proceso cae entre send y receipt, la tx queda huérfana. Reservar para herramientas de admin (§ 5) |

---

## 14. Key Compromise Playbook

If the operator private key is leaked or suspected compromised, the response is a 5-step sequence: **PAUSE** (owner calls `pause()` on Vault) → **ROTATE** (new EOA + `setOperator(newAddress)`) → **AUDIT** (24h tx review) → **RESUME** (`unpause()` after audit) → **POST-MORTEM**. Critical: `pause()` is owner-only; `withdraw()` and `cancelDuel()` are NEVER paused (players can always exit).

Full playbook (response steps with timing, rotate procedure, audit checklist, post-mortem questions): see [`references/security-playbooks.md`](./references/security-playbooks.md) § 1

---

## 15. On-Chain Rate Limits

Backend rate limits (§ 10) are first-line defense; on-chain limits in the Vault are last resort if backend or operator key is compromised.

| Parameter | Default (pre-L2) | Default (post-L2, see § 17) | Purpose |
|-----------|------------------|------------------------------|---------|
| `maxDuelsPerBlock` | 5 | 30 (or sliding window over 5s) | Per-block cap |
| `maxTotalEscrowUSDC` | 50,000 USDC | 50,000 USDC | TVL cap |

Defense-in-depth: backend caps → operator caps (§ 10) → on-chain caps → `pause()` (owner). Each layer independent — a compromised operator key bypasses L1–L3 but NOT L4 (owner-only).

Contract pattern, sliding-window post-L2 design, tuning guidance: see [`references/security-playbooks.md`](./references/security-playbooks.md) § 2

---

## 16. Reference Map

| Skill | When to use |
|---|---|
| [`deploy-ronin`](../deploy-ronin/SKILL.md) | Deploy / upgrade contracts, Saigon testnet, Sourcify |
| [`defi-security`](../defi-security/SKILL.md) | Audit operator permissions, reentrancy, withdrawal patterns |
| [`solidity-ronin`](../solidity-ronin/SKILL.md) | `setOperator()`, Vault contract patterns, UUPS |
| [`ws-protocol`](../ws-protocol/SKILL.md) | WebSocket matchmaking queue that feeds operator queue |
| [`secrets-management`](../secrets-management/SKILL.md) | Railway sealed vars, KMS integration, key rotation ops |
| [`resilience-patterns`](../resilience-patterns/SKILL.md) | Retry policies, circuit breaker for RPC errors |
| [`concurrency-patterns`](../concurrency-patterns/SKILL.md) | Mutex for nonce assignment in multi-worker scenarios |

**Send path examples (setup, nonce, tx-sender):** [`references/operator-send-examples.md`](./references/operator-send-examples.md)
**Recovery & ops examples (retry, monitor, key rotation):** [`references/operator-recovery-examples.md`](./references/operator-recovery-examples.md)
**Nonce queue deep dive:** [`references/nonce-queue.md`](./references/nonce-queue.md)
**Balance monitoring:** [`references/balance-monitoring.md`](./references/balance-monitoring.md)
**Security playbooks (compromise + on-chain limits):** [`references/security-playbooks.md`](./references/security-playbooks.md)

---

## 17. Ronin L2 (OP Stack) — Estado Post-Hardfork

**Hardfork completado: 12 mayo 2026, block 55,577,490.** Ronin es ahora Ethereum L2 con OP Stack. Cambios confirmados que afectan al operator:

| Aspecto | Pre-L2 | Post-L2 (confirmado) | Impacto operator |
|---|---|---|---|
| Block time | ~3s | **2s** (desplegado; 100-200ms = target marketing) | `pollingInterval: 1000` en `waitForTransactionReceipt` (§ 5) |
| Base fee | Treasury-bound | Igual (treasury preservado, NO burn) | Sin cambio en cálculo gas |
| Priority fee floor | 20 gwei HARD | **20 gwei HARD (se mantiene)** | `defaultPriorityFee: parseGwei('20')` correcto |
| Gas API tiers | slow/standard/fast | **medium/high** | Usar `suggestion.medium` (§ 4) |
| Inflación RON | >20% anual | **<1% anual** | Presupuestar reservas RON igual; costo a largo plazo baja |
| `getTransactionCount` | Sidechain | Sequencer (L2 mempool) | Sin cambio funcional para nonce sync |
| Skynet RPC | Disponible | **SUNSET** | Migrar a Alchemy / Chainstack / Dwellir / QuickNode |
| `eth_getLogs` cross-block | Soportado | **NO cruzar block 55,577,490** | Queries de eventos deben estar acotadas a pre o post-fork |
| WS subscriptions | 100/día | Por confirmar | Mantener `setInterval` para balance polling (§ 9) |
| L1 data fee | N/A (sidechain) | **Sí — coste L1 por cada tx** | Añadir margen ≥10% a reserva RON; usar `estimateL1Fee` de `@viem/op-stack` (§ 4.1) |

### 17.1 Cambios Aplicados (ya en producción)

`pollingInterval` 250ms en worker (sobre-pollea ×8/bloque con 2s real — tech-debt menor; 1000ms basta). Gas API → tiers `medium`/`high`. RPC migrado de Skynet → third-party. `maxDuelsPerBlock` a revisar: con bloques 2s, pasar a sliding window 5s o elevar a 30/block (§15).

### 17.2 Gotcha: eth_getLogs Cross-Fork

`eth_getLogs` NO puede cruzar el bloque 55,577,490 en una sola llamada — el bloque frontera separa el backend L1 del L2. Queries de eventos on-chain (reconciliación de nonce histórica, auditoría de duelos) deben partirse en dos rangos: `[fromBlock, 55_577_489]` y `[55_577_490, 'latest']`.

Ver `deploy-ronin` skill § L2 hardfork para contexto completo de migración.
