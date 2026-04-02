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
> - `references/operator-examples.md` — load only when needing concrete viem walletClient code examples for nonce queue or retry logic
> - `references/nonce-queue.md` — load only when implementing the Redis-backed nonce queue in detail: `syncNonceFromChain`, `reserveNonce`, in-flight tracker, RBF, batching
> - `references/balance-monitoring.md` — load only when implementing the balance monitor service, threshold evaluation, webhook alerts, or volume cap logic
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-01. viem 2.x: `getDelegation` utility (EIP-7702), WS/IPC reconnect mejorado. ioredis v5 ESM named import. Nonce management patterns vigentes.

# Operator Wallet Management

## 1. Operator Architecture

```
Matchmaking Queue
      │
      ▼
 Nonce Queue ◄── Redis INCR (atomic, gap-safe)
      │
      ▼
 Gas Estimator ◄── Ronin Gas Suggestion API + floor clamp
      │
      ▼
 sendTransaction (viem walletClient)
      │
      ├─── In-Flight Tracker  ◄── Map<nonce, { hash, submittedAt, data }>
      │
      ├─── Receipt Poller (pollingInterval: 3000ms, Ronin ~3s blocks)
      │         │
      │         ├── onReplaced ──► Retry Manager
      │         └── confirmed  ──► State Update (duel ACTIVE / VRF pending)
      │
      └─── Retry Manager ◄── exponential backoff, speed-up, cancel
```

The operator is the only EOA that calls `createDuel()` on the Vault contract.
It pays VRF `msg.value` from its RON balance. Players never sign individual duel transactions.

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

**EIP-1559 minimum bump**: new fees must be ≥ 10% higher than the replaced tx.

**Gas bump strategies:**

| Strategy | Formula | Use Case |
|---|---|---|
| Percentage (default) | `old × 1.1` | EIP-1559 minimum requirement |
| Time-based escalation | 1.1 @ 60s, 1.3 @ 120s, 1.5 @ 300s | Automated tiers |
| Hard cap | `min(bumped, 100 gwei)` | Prevent overpay in all strategies |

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

The operator needs RON for (1) gas on `createDuel` and (2) VRF `msg.value`. Running out halts all duel creation.

**Polling strategy**: `setInterval` every 60s (not `watchBlocks` — avoids Ronin WS subscription limits: 100 subs/day).

### 9.1 Threshold Tiers

| Tier | Operator RON | Vault RON (VRF) | Action |
|---|---|---|---|
| **HEALTHY** | >= 5 | >= 2 | Normal operation |
| **WARNING** | < 5 | < 2 | Sentry warning |
| **CRITICAL** | < 1 | < 0.5 | Sentry error + PagerDuty/webhook |
| **EMERGENCY** | < 0.1 | < 0.1 | **Auto-pause matchmaking** + all alerts |

### 9.2 Alert Integration

| Tier | Sentry | PagerDuty / Webhook | Auto-pause |
|---|---|---|---|
| WARNING | `captureMessage` level: warning | No | No |
| CRITICAL | `captureMessage` level: error | Yes — webhook POST | No |
| EMERGENCY | `captureException` level: fatal | Yes — P1 incident | **Yes** |

### 9.3 Auto-Pause Matchmaking on EMERGENCY

When operator RON < 0.1 (EMERGENCY), the worker **must** stop accepting new duels:

1. Set `matchmakingPaused = true` — matchmaking checks this before queueing
2. In-progress duels continue (nonce already assigned)
3. New `JOIN_QUEUE` WS messages receive: `{ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }`
4. Resume automatically when balance recovers above WARNING (5 RON)
5. Log pause/resume transitions with structured JSON

**Why not pause at CRITICAL?** At < 1 RON, operator can still send ~40-200 txs (gas ~0.005-0.025 RON). Pausing too early hurts UX. EMERGENCY (< 0.1 RON) = ~4-20 txs left.

### 9.4 VRF Reserve Monitoring

The Vault pays VRF fees via `msg.value` in `createDuel`. Monitor that vault RON covers pending VRF callbacks:

- Track `duels:pending_vrf` count in Redis (`SCARD`)
- `reserveNeeded = VRF_FEE_PER_DUEL × (pendingDuels + 10)` (buffer)
- VRF fee baseline: ~0.01 RON per request (verify on-chain)
- Alert if `vaultBalance < reserveNeeded`

### 9.5 Dashboard Metrics

| Metric | Type | Description |
|---|---|---|
| `operator.ron_balance` | gauge | Current operator RON |
| `vault.ron_balance` | gauge | Vault RON (VRF reserve) |
| `operator.tx_per_hour` | counter | createDuel txs in rolling 1h |
| `operator.projected_runway_hours` | gauge | `balance / (avg_gas × tx_per_hour)` |
| `operator.alert_tier` | gauge | 0=healthy, 1=warning, 2=critical, 3=emergency |
| `operator.matchmaking_paused` | gauge | 1 if paused, 0 if active |

### 9.6 USDC Invariant Check

| Asset | Source | Threshold | Action |
|---|---|---|---|
| USDC invariant | `balanceOf(vault)` vs `sum(balances+escrows)` | any mismatch | Pause + full audit |

Full implementation (thresholds, evaluateThresholds, webhookAlert, VRF runway calc): see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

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

If the operator private key is leaked or suspected compromised, execute this sequence immediately. Every minute of delay = more duels an attacker can create to drain funds or disrupt the platform.

### Response Steps (in order)

| Step | Action | Who | Time |
|------|--------|-----|------|
| 1 | **PAUSE** — call `pause()` on Vault contract | Owner/multisig (NOT operator) | Immediate |
| 2 | **ROTATE** — deploy new operator EOA, call `setOperator(newAddress)` from owner | Owner/multisig | < 10 min |
| 3 | **AUDIT** — review all operator transactions in last 24h for anomalies | Dev team | < 1 hour |
| 4 | **RESUME** — update worker env with new key, redeploy, then `unpause()` | Owner/multisig | After step 3 |
| 5 | **POST-MORTEM** — determine how the key was leaked, fix root cause | Dev team | < 24 hours |

**Critical**: `pause()` is callable by owner, NOT operator. `withdraw()` and `cancelDuel()` are NOT affected by pause — players can always exit.

**Rotate**: Generate new key (offline/KMS) -> fund new operator with RON -> `vault.setOperator(newAddress)` from owner -> update worker env -> redeploy.

**Audit**: Look for `createDuel` calls with unusual parameters, txs not matching Redis queue entries, unusual gas spending, calls to admin functions (should be zero from operator).

**Post-mortem questions**: Was the key logged accidentally? Was the Railway/CI secret accessed by unauthorized party? Was the key in a git commit (even reverted)? Was a dev machine compromised?

---

## 15. On-Chain Rate Limits

Backend rate limits (volume caps § 10) are the first line of defense, but if the backend itself is compromised, they're useless. On-chain rate limits in the Vault contract are the **last resort** — defense-in-depth that works even when the operator key and backend are both compromised.

### Contract-Level Parameters

| Parameter | Suggested Default | Purpose |
|-----------|------------------|---------|
| `maxDuelsPerBlock` | 5 | Max `createDuel` calls per Ronin block (~3s) |
| `maxTotalEscrowUSDC` | 50,000 USDC (50_000_000_000 raw) | TVL cap — total USDC locked in active duels |

### Implementation Pattern

In `CryptoDuelsVault.sol`: track `_duelsInBlock[block.number]` (mapping) and `totalEscrow` (uint256). In `createDuel`, require both `_duelsInBlock[block.number] < maxDuelsPerBlock` and `totalEscrow + duelEscrow <= maxTotalEscrowUSDC`. In `_resolveDuel`, decrement `totalEscrow`. Both limits configurable via `onlyOwner` setters with events.

### Defense-in-Depth Layers

```
Layer 1: Backend rate limits (Redis counter, 100 tx/hour)     ← catches bugs
Layer 2: Operator wallet volume caps (§ 10)                    ← catches runaway loops
Layer 3: On-chain per-block + TVL limits (this section)        ← catches compromised backend/key
Layer 4: pause() from owner/multisig                           ← nuclear option
```

Each layer operates independently. A compromised backend bypasses Layer 1-2 but cannot bypass Layer 3-4. A compromised operator key bypasses Layer 1-3 but cannot bypass Layer 4 (owner-only).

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
