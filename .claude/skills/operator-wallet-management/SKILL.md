---
name: operator-wallet-management
description: >-
  Operator hot wallet management for CryptoDuels backend worker on Ronin.
  Nonce queue with viem nonceManager and Redis INCR, startup sync from chain
  getTransactionCount('pending'), in-flight tx tracking, EIP-1559 gas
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
> - `references/operator-examples.md` — concrete viem walletClient code examples (setup, tx-sender, key rotation)
> - `references/nonce-queue.md` — Redis-backed queue internals: `syncNonceFromChain`, `reserveNonce`, in-flight tracker, RBF, batching
> - `references/balance-monitoring.md` — threshold evaluator, webhook alerts, VRF runway calc, volume cap implementation
> - `references/security-playbooks.md` — key compromise response sequence, on-chain rate limit contract patterns, defense-in-depth
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-02. viem 2.x `createNonceManager({ source: jsonRpc() })` API estable; `nonceManager` default exportado desde `viem/accounts`. `prepareTransactionRequest` admite `nonceManager` explícito (preferible cuando se mezclan firmas paralelas y secuenciales). ioredis v5 ESM named import.
>
> **Ronin L2 hardfork — 12 mayo 2026** (block 55,577,490, ~10h downtime). Post-L2 OP-Stack: bloques 100-200ms (vs 3s pre-L2), inflación RON <1% anual, base fee se conserva (treasury-bound, NO burn). Re-validar `pollingInterval` (3000ms → ~250ms) y `maxDuelsPerBlock` post-hardfork — ver Sección 17.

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
  fees: { defaultPriorityFee: parseGwei('20') }, // HARD floor — below = dropped
});

const account = privateKeyToAccount(`0x${process.env.OPERATOR_PRIVATE_KEY!}`, { nonceManager });
export const walletClient = createWalletClient({ account, chain: ronin, transport: http() });
export const publicClient = createPublicClient({ chain: ronin, transport: http() });
```

Full setup with testnet config: see [`references/operator-examples.md`](./references/operator-examples.md) § operator-setup.ts

---

## 3. Nonce Management

| Strategy | Use Case | Pros | Cons |
|---|---|---|---|
| viem `nonceManager` | Single-process, `Promise.all` sends | Built-in, no infra | In-process only, lost on crash |
| Redis `INCR` | Multi-restart / production | Atomic, crash-safe | Needs sync on startup |
| Both combined | Production (recommended) | Burst concurrency + crash safety | Slightly more setup |
| Single-worker-per-EOA | Minimum viable | Simplest correctness | Throughput limit |

**Key rules:**
- On startup: always fetch `getTransactionCount(address, "pending")` and set Redis counter to match.
- `reserveNonce()` called **after** `estimateGas` succeeds — a failed estimate must NOT consume a nonce slot.
- Max in-flight: keep ≤ 16 unconfirmed txs (Ronin mempool limit behavior).
- Never submit nonce N+1 while N is stuck. Fix N first (speed-up or cancel).

```typescript
// Startup sync — always run before accepting requests
const chainNonce = await publicClient.getTransactionCount({ address: operator, blockTag: 'pending' });
await redis.set('operator:nonce', chainNonce);
```

**Production pattern**: combine both — viem `nonceManager` handles burst concurrency within a single process; Redis INCR provides the durable baseline after restarts.

Full Redis-backed queue: see [`references/nonce-queue.md`](./references/nonce-queue.md)

---

## 4. EIP-1559 Gas on Ronin

| Parameter | Value | Notes |
|---|---|---|
| `baseFee` floor | 1 gwei | Set by protocol minimum |
| `maxPriorityFeePerGas` floor | **20 gwei** | HARD — below this = tx dropped by mempool |
| `maxFeePerGas` minimum | baseFee + 20 gwei | Typically 21–25 gwei in practice |
| Gas Suggestion API | `GET /gas/suggestion` | Returns slow/standard/fast tiers |
| Block time | ~3 seconds | Use for polling interval |
| `estimateGas` buffer | ×1.2 | Add 20% safety margin on limit |

**Gas Suggestion API:**
```
GET https://api.roninchain.com/gas/suggestion
Response: { slow: {...}, standard: {...}, fast: {...} }
```

```typescript
const GAS_FLOOR = parseGwei('20'); // Ronin hard floor

async function getGasParams() {
  const [block, suggestion] = await Promise.all([
    publicClient.getBlock(),
    fetch('https://api.roninchain.com/gas/suggestion').then(r => r.json()),
  ]);
  const baseFee = block.baseFeePerGas ?? parseGwei('1');
  const apiPriority = BigInt(suggestion.standard.maxPriorityFeePerGas);
  const maxPriorityFeePerGas = apiPriority > GAS_FLOOR ? apiPriority : GAS_FLOOR;
  const maxFeePerGas = baseFee * 2n + maxPriorityFeePerGas;
  return { maxPriorityFeePerGas, maxFeePerGas };
}
```

**NEVER** hardcode `gasPrice` or `gasLimit`. Always `estimateGas()` + clamp.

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
  pollingInterval: 3_000,
  onReplaced: (replacement) => {
    logger.warn({ replacement }, 'tx replaced');
    // Handle: update internal hash tracking
  },
});
```

Full sender with VRF fee: see [`references/operator-examples.md`](./references/operator-examples.md) § tx-sender.ts

---

## 6. Replace-by-Fee (RBF)

**EIP-1559 minimum bump**: new `maxPriorityFeePerGas` ≥ 10% higher than replaced tx. Practical guidance (MetaMask 2026 reference): `maxFeePerGas` ≥ **30%** higher absorbs base-fee swings during congestion — esp. relevant on Ronin post-L2 (sub-second blocks = base fee adjusts faster).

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

### 9.4 Dashboard Gauges

`operator.ron_balance`, `vault.ron_balance`, `operator.tx_per_hour`, `operator.projected_runway_hours` (= balance / (avg_gas × tx_per_hour)), `operator.alert_tier` (0–3), `operator.matchmaking_paused` (0/1).

Full implementation (thresholds eval, webhookAlert, VRF runway calc, Sentry integration): see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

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

### 10.4 Environment Variables

```bash
MAX_CREATE_DUEL_PER_HOUR=100
ALERT_WEBHOOK_URL=https://events.pagerduty.com/v2/enqueue
PAGERDUTY_ROUTING_KEY=<sealed>
```

Full implementation (checkAndIncrementVolumeCap, webhookAlert): see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

---

## 11. Key Storage & Rotation

**Storage tiers:**

| Tier | Method | Use | Risk |
|---|---|---|---|
| Dev | `OPERATOR_PRIVATE_KEY` env var | Local only | Plain text in env |
| Prod minimum | Railway sealed variable | CI/CD | Accessible via Railway API |
| Recommended | AWS KMS + `@aws-sdk/client-kms` | Production | Key never leaves KMS |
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

Full rotation script: see [`references/operator-examples.md`](./references/operator-examples.md) § key-rotation.ts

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
| Hardcoding `gasPrice` or `gasLimit` | Always `estimateGas()` + clamp to floor |
| `maxPriorityFeePerGas < 20 gwei` | Hard floor 20 gwei — use `defaultPriorityFee` in chain config |
| Incrementing nonce before `estimateGas` | Estimate first, increment only on successful send |
| Submitting N+1 while N is stuck | Unblock N first via speed-up or cancel |
| Retrying a reverted transaction | Reverts are logic errors — log, discard, alert |
| Gas bump < 10% on RBF | Minimum 10% required by EIP-1559 |
| Not persisting `inFlight` to Redis | Crash loses pending tx data — persist on every mutation |
| Parallel nonce without atomicity | Use Redis INCR — `getTransactionCount` in parallel produces duplicates |
| No volume cap on createDuel | Matchmaking bug can drain operator RON in minutes — cap tx/hour |
| Storing private key in code or logs | env var minimum; KMS recommended |
| `watchBlocks` for balance checks | Wastes Ronin WS subscriptions (100/day) — use `setInterval` |
| Pausing matchmaking at WARNING | Too aggressive — WARNING has ~40-200 txs runway. Pause at EMERGENCY |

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

**Code examples:** [`references/operator-examples.md`](./references/operator-examples.md)
**Nonce queue deep dive:** [`references/nonce-queue.md`](./references/nonce-queue.md)
**Balance monitoring:** [`references/balance-monitoring.md`](./references/balance-monitoring.md)
**Security playbooks (compromise + on-chain limits):** [`references/security-playbooks.md`](./references/security-playbooks.md)

---

## 17. Ronin L2 Hardfork (12 mayo 2026)

Ronin migra de sidechain a Ethereum L2 (OP Stack) el **12 mayo 2026, block 55,577,490** con ~10h de downtime de mainnet. Cambios que afectan al operator:

| Aspecto | Pre-L2 (sidechain) | Post-L2 (OP Stack) | Impacto operator |
|---|---|---|---|
| Block time | ~3 segundos | **100-200ms** | Reducir `pollingInterval` 3000ms → ~250ms; subir `maxDuelsPerBlock` o pasar a sliding window (§ 15) |
| Base fee mechanism | Treasury-bound (no burn) | Igual (treasury preservado) | Sin cambio en cálculo gas |
| Priority fee floor | 20 gwei (HARD) | A reverificar con feeHistory post-fork | Mantener `defaultPriorityFee: parseGwei('20')` y validar el primer día |
| Inflación RON | >20% anual | **<1% anual** | RON top-up cuesta menos a largo plazo, pero presupuestar reservas igual |
| `getTransactionCount` semantics | Sidechain | L2 (mempool en Sequencer) | Sin cambio funcional para nonce sync |
| WS subscription limits | 100 subs/día | Por confirmar post-fork | Mantener `setInterval` para balance polling (§ 9) |

### 17.1 Pre-Hardfork Checklist (10-12 mayo)

1. Drenar in-flight queue del operator antes de las 10h de downtime — NO dejar txs pendientes en mempool durante el corte
2. Snapshot de Redis nonce counter + in-flight tracker
3. Pausar matchmaking 30 min antes del hardfork (UX > liquidez)
4. Marcar checkpoint del último bloque procesado por workers de eventos (ver `on-chain-event-listener`)

### 17.2 Post-Hardfork Validation

1. `eth_feeHistory` debe devolver `baseFeePerGas` non-zero — confirma EIP-1559 sigue activo
2. Re-medir floor de `maxPriorityFeePerGas` vs Gas Suggestion API (puede que el floor de 20 gwei se relaje en L2)
3. Resync nonce desde chain con `getTransactionCount('pending')` — el Sequencer es la nueva fuente de verdad
4. Re-tunear `maxDuelsPerBlock` (§ 15) — con bloques de 200ms, `5/block` deja de tener sentido como tasa instantánea (~25 tx/s sostenido); pasar a sliding window de 5s o subir a 30/block
5. Cargar 50% de carga normal y observar latencias antes de full resume

Ver `deploy-ronin` skill § L2 hardfork para checklist completo de migración.
