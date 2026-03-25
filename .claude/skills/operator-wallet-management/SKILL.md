---
name: operator-wallet
description: >-
  Operator hot wallet management for CryptoDuels backend worker on Ronin.
  Nonce queue with viem nonceManager and Redis INCR, startup sync from chain
  getTransactionCount('pending'), in-flight tx tracking, EIP-1559 gas
  estimation (Ronin 20 gwei floor + Gas Suggestion API), Replace-by-Fee
  speed-up and cancel, stuck transaction detection and gap fill, exponential
  gas bump with cap, multi-tx batching with rollback, transaction retry with
  exponential backoff, replacement/speed-up/cancel transactions, balance
  monitoring (RON gas + VRF reserve), stuck transaction recovery, key
  storage (env var / KMS), key rotation via setOperator(), and viem
  walletClient patterns.
  Triggers on operator, nonce, nonceQueue, nonce gap, nonce manager,
  gas, transaction, sendTransaction, retry, stuck, pending, balance, RON,
  VRF fee, key rotation, setOperator, walletClient, hot wallet, replacement,
  speed-up, RBF, createDuel tx, maxFeePerGas, maxPriorityFeePerGas.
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
allowed-tools: Read Edit Write Glob Grep Bash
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
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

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

## 9. Balance Monitoring

| Asset | Source | Warn threshold | Critical threshold | Action on critical |
|---|---|---|---|---|
| Operator RON | `getBalance(operator)` | < 0.1 RON | < 0.05 RON | Pause queue + alert |
| Vault RON (VRF reserve) | `getBalance(vault)` | < 0.5 RON | < 0.2 RON | Alert ops team |
| USDC invariant | `balanceOf(vault)` vs `sum(balances+escrows)` | any mismatch | any mismatch | Pause + audit |

```typescript
publicClient.watchBlocks({
  onBlock: async () => {
    const [operatorBalance, vaultBalance] = await Promise.all([
      publicClient.getBalance({ address: OPERATOR_ADDRESS }),
      publicClient.getBalance({ address: VAULT_ADDRESS }),
    ]);
    if (operatorBalance < parseEther('0.05')) {
      await pauseQueue('LOW_RON');
      await alert('CRITICAL: operator RON below 0.05 — queue paused');
    }
    if (vaultBalance < parseEther('0.2')) {
      await alert('CRITICAL: vault VRF reserve below 0.2 RON');
    }
  },
});
```

Alert channels: Telegram bot (`sendMessage`) or Slack `incoming-webhooks`.

---

## 10. Key Storage & Rotation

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

## 11. Anti-Patterns

| Anti-Pattern | Correct Approach |
|---|---|
| Hardcoding `gasPrice` or `gasLimit` | Always `estimateGas()` + clamp to floor |
| Using `maxPriorityFeePerGas < 20 gwei` | Hard floor 20 gwei — use `defaultPriorityFee` in chain config |
| Incrementing nonce before `estimateGas` succeeds | Estimate first, increment only on successful send |
| Submitting N+1 while N is stuck | Unblock N first via speed-up or cancel |
| Retrying a reverted transaction | Reverts are logic errors — log, discard, alert |
| Gas bump < 10% on RBF | Minimum 10% required by EIP-1559 |
| Not persisting `inFlight` map to Redis | A crash loses all pending tx data — persist on every mutation |
| Parallel nonce reservation without atomicity | Use Redis INCR — `getTransactionCount` in parallel always produces duplicates |
| Gas cap too high | Set `MAX_GAS_CAP = 100 gwei` — Ronin is cheap, overpay signals a bug |
| VRF `msg.value` not reserved before tx | Check vault RON balance > VRF fee before sending `createDuel` |
| Cancelling without waiting for confirmation | Verify cancel receipt before re-submitting the original operation |
| Unlimited `approve()` for USDC | Exact approval per operation (Vault does this) |
| Storing private key in source code or logs | env var minimum; KMS recommended |
| Using `TransparentProxy` on Ronin | UUPS only — OZ v5 + `hardhat-deploy` |
| Subscribing to WS events without reconnect | Implement WS reconnect with exponential backoff |
| Sending createDuel without checking `inDuel` mapping | Worker must verify player not already in duel |
| Ignoring `onReplaced` callback | Track replacement hashes or you lose visibility on tx fate |

---

## 12. Reference Map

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
