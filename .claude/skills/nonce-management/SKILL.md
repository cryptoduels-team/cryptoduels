---
name: nonce-management
description: >-
  Nonce queue management for the CryptoDuels operator wallet on Ronin EVM.
  Sequential nonce assignment with Redis INCR atomic counter, startup sync from
  chain getTransactionCount('pending'), in-flight tx tracking, EIP-1559 gas
  (Ronin 20 gwei floor + Gas Suggestion API), Replace-by-Fee speed-up and
  cancel, stuck transaction detection and gap fill, exponential gas bump with
  cap, multi-tx batching with rollback, and RON/VRF balance monitoring with
  automatic queue pause.
  Triggers on nonce, nonceQueue, nonce gap, nonce manager, nonce queue,
  sendTransaction, pending tx, stuck tx, speed-up, cancel tx, replace tx,
  gas bump, gas floor, maxFeePerGas, maxPriorityFeePerGas, RBF, createDuel tx,
  operator tx, RON balance, VRF fee reserve.
trigger: "cuando se gestionan nonces del operator wallet o se recuperan transacciones atascadas"
scope: backend
auto_invoke:
  - "Implementing nonce assignment for concurrent operator transactions"
  - "Recovering stuck or gapped transactions on Ronin"
  - "Configuring EIP-1559 gas parameters for operator sends"
  - "Monitoring RON balance and VRF fee reserve"
  - "Batching multiple duel transactions in sequence"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/nonce/**"
    - "**/operator/**"
    - "**/transaction/**"
    - "**/*nonce*"
    - "**/*gas*"
    - "**/*pending*"
    - "**/*retry*"
  bashPattern:
    - "nonce"
    - "getTransactionCount"
    - "sendTransaction"
    - "waitForTransactionReceipt"
    - "maxFeePerGas"
    - "maxPriorityFeePerGas"
    - "gas bump"
    - "speed-up"
    - "cancel tx"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Only load sub-files when the specific topic is needed. Reading eagerly wastes context tokens.

# Nonce Queue Management

## 1. Architecture Overview

```
Matchmaking Engine (createDuel requests)
          │
          ▼
  NonceQueue.reserve()  ◄── Redis INCR (atomic, crash-safe)
          │
          ▼
  Gas Estimator  ◄── Ronin Gas Suggestion API + 20 gwei floor clamp
          │
          ▼
  walletClient.sendTransaction({ nonce, ...gasParams })
          │
          ├── InFlightTracker  ◄── Map<nonce, { hash, submittedAt, data }>
          │
          ├── waitForTransactionReceipt (polling 3s, timeout 60s)
          │       ├── confirmed  ──► remove from tracker, update duel state
          │       ├── onReplaced ──► update hash in tracker
          │       └── timeout   ──► RBF speed-up or cancel
          │
          └── BalanceMonitor (every block) ──► pause queue if RON < threshold
```

Single operator EOA — design for multi-wallet by abstracting `NonceQueue` behind an interface keyed by `address`.

---

## 2. Redis INCR Nonce Queue

```typescript
import Redis from 'ioredis';
import { publicClient } from './viem-setup';
import { OPERATOR_ADDRESS } from './config';

const redis = new Redis(process.env.REDIS_URL!);
const NONCE_KEY = `operator:nonce:${OPERATOR_ADDRESS.toLowerCase()}`;

/** Call once on worker startup — BEFORE accepting any requests */
export async function syncNonceFromChain(): Promise<void> {
  const chainNonce = await publicClient.getTransactionCount({
    address: OPERATOR_ADDRESS,
    blockTag: 'pending',
  });
  // SET only if lower than stored — prevents clobbering in-flight nonces
  const stored = await redis.get(NONCE_KEY);
  if (!stored || parseInt(stored, 10) < chainNonce) {
    await redis.set(NONCE_KEY, chainNonce);
  }
}

/** Reserve next nonce atomically — call immediately before sendTransaction */
export async function reserveNonce(): Promise<number> {
  // INCR returns the value AFTER increment; subtract 1 for the reserved slot
  const next = await redis.incr(NONCE_KEY);
  return next - 1;
}

/** Reset counter from chain — use after nonce-too-low errors */
export async function resetNonceFromChain(): Promise<void> {
  const chainNonce = await publicClient.getTransactionCount({
    address: OPERATOR_ADDRESS,
    blockTag: 'pending',
  });
  await redis.set(NONCE_KEY, chainNonce);
}
```

**Key rules:**
- Run `syncNonceFromChain()` on every worker startup before the queue opens.
- `reserveNonce()` is called **after** `estimateGas` succeeds — a failed estimate must NOT consume a nonce slot.
- Never submit nonce N+1 while N is unconfirmed — fill or speed-up N first.
- Keep ≤ 16 unconfirmed txs in flight (Ronin mempool soft limit).

---

## 3. viem nonceManager — When to Use

| Scenario | Use | Why |
|---|---|---|
| Single-process, `Promise.all` sends | `viem nonceManager` | Built-in, no infra |
| Multi-restart / production | Redis INCR | Survives crash, resets correctly |
| Multiple workers same EOA | Redis INCR + distributed lock | viem nonceManager is in-process only |
| Dev / testing | viem nonceManager | Zero setup |

```typescript
import { privateKeyToAccount, nonceManager } from 'viem/accounts';
// viem built-in — fine for dev, insufficient for production crashes
const account = privateKeyToAccount(`0x${OPERATOR_PRIVATE_KEY}`, { nonceManager });
```

**Production**: combine both — viem `nonceManager` handles burst concurrency within a single process; Redis INCR provides the durable baseline after restarts.

---

## 4. EIP-1559 Gas on Ronin

| Parameter | Value | Notes |
|---|---|---|
| `maxPriorityFeePerGas` floor | **20 gwei** | Hard — below = dropped by mempool |
| `baseFee` floor | 1 gwei | Protocol minimum |
| `maxFeePerGas` minimum | baseFee + 20 gwei | Typically 21–25 gwei in practice |
| Gas Suggestion API | `GET https://api.roninchain.com/gas/suggestion` | slow / standard / fast tiers |
| `estimateGas` buffer | × 1.2 | 20% safety margin on limit |
| Block time | ~3 seconds | Polling interval reference |

```typescript
import { parseGwei } from 'viem';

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

## 5. In-Flight Transaction Tracker

```typescript
interface PendingTx {
  hash: `0x${string}`;
  nonce: number;
  data: `0x${string}`;
  to: `0x${string}`;
  value: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  submittedAt: number; // Date.now()
}

const inFlight = new Map<number, PendingTx>();

export function trackTx(tx: PendingTx): void {
  inFlight.set(tx.nonce, tx);
}

export function confirmTx(nonce: number): void {
  inFlight.delete(nonce);
}

export function getOldestPending(thresholdMs = 60_000): PendingTx | undefined {
  const now = Date.now();
  for (const tx of inFlight.values()) {
    if (now - tx.submittedAt > thresholdMs) return tx;
  }
}
```

Persist `inFlight` to Redis as JSON on every mutation so recovery survives a crash.

---

## 6. Replace-by-Fee (RBF)

**EIP-1559 minimum bump**: new fees must be ≥ 10% higher than the replaced tx.

```typescript
function bumpGas(old: Pick<PendingTx, 'maxFeePerGas' | 'maxPriorityFeePerGas'>, factor = 1.1) {
  const MAX_GAS_CAP = parseGwei('100'); // never overpay
  const bump = (v: bigint) => {
    const bumped = (v * BigInt(Math.ceil(factor * 1000))) / 1000n;
    return bumped > MAX_GAS_CAP ? MAX_GAS_CAP : bumped;
  };
  return {
    maxPriorityFeePerGas: bump(old.maxPriorityFeePerGas),
    maxFeePerGas: bump(old.maxFeePerGas),
  };
}

// Speed-up: resubmit same tx with bumped fees
async function speedUp(pending: PendingTx): Promise<`0x${string}`> {
  const gas = bumpGas(pending);
  return walletClient.sendTransaction({
    to: pending.to,
    data: pending.data,
    value: pending.value,
    nonce: pending.nonce,
    ...gas,
  });
}

// Cancel: 0-value self-send with same nonce, higher fees
async function cancelTx(pending: PendingTx): Promise<`0x${string}`> {
  const gas = bumpGas(pending, 1.2); // 20% bump for cancel
  return walletClient.sendTransaction({
    to: walletClient.account.address,
    value: 0n,
    nonce: pending.nonce,
    ...gas,
  });
}
```

**When to trigger RBF:**
- `waitForTransactionReceipt` timeout (60s default)
- Explicit `replacement transaction underpriced` error from RPC
- Manual recovery mode triggered by ops

---

## 7. Stuck Transaction Recovery Playbook

**Step 1 — Detect on startup:**
```typescript
const chainNonce = await publicClient.getTransactionCount({
  address: OPERATOR_ADDRESS, blockTag: 'pending',
});
const redisNonce = parseInt((await redis.get(NONCE_KEY)) ?? '0', 10);
const hasGap = chainNonce < redisNonce;
```

**Step 2 — Classify each pending nonce:**
```
for each nonce in [chainNonce .. redisNonce - 1]:
  if nonce not in mempool:
    → submit cancel (0-value self-send, nonce N, bumped gas)
  else if tx.maxFeePerGas < currentBaseFee + 20 gwei:
    → speed-up (same nonce N, 10% gas bump)
  else:
    → already competitive, wait
```

**Step 3 — Sequential processing:**
- Fix nonce N before touching N+1 — never submit N+1 hoping N unblocks.
- Verify cancel tx is mined (receipt confirmed) before re-submitting the original operation.

**Step 4 — After recovery:**
- Run `resetNonceFromChain()` to resync Redis counter.
- Resume queue.

**Automatic vs manual modes:**
| Mode | Trigger | Action |
|---|---|---|
| Automatic | Timeout > 60s per tx | Speed-up with 10% bump |
| Automatic | Timeout > 120s | Cancel tx |
| Manual | Ops command | `POST /admin/recover-nonce` endpoint |

---

## 8. Gas Bump Strategies

| Strategy | Formula | Use Case |
|---|---|---|
| Linear | `old + 3 gwei` | Predictable, low volatility |
| Percentage (default) | `old × 1.1` | EIP-1559 minimum requirement |
| Exponential | `old × 1.1^attempt` | Congestion, urgent settlement |
| Time-based escalation | 1.1 @ 60s, 1.3 @ 120s, 1.5 @ 300s | Automated tiers |
| Hard cap | `min(bumped, 100 gwei)` | Prevent overpay in all strategies |

```typescript
function timedBumpFactor(ageMs: number): number {
  if (ageMs < 60_000) return 1.1;
  if (ageMs < 120_000) return 1.3;
  return 1.5; // at 2+ minutes, aggressive
}
```

---

## 9. Multi-Transaction Batching

When creating multiple duels simultaneously, order guarantees are essential:

```typescript
async function batchCreateDuels(duels: DuelRequest[]): Promise<void> {
  // Reserve all nonces atomically before submitting any tx
  const nonces = await Promise.all(duels.map(() => reserveNonce()));

  const txPromises = duels.map((duel, i) =>
    sendCreateDuel(duel, nonces[i]).catch(err => ({ error: err, nonce: nonces[i] }))
  );

  const results = await Promise.allSettled(txPromises);

  for (const [i, result] of results.entries()) {
    if (result.status === 'rejected' || 'error' in (result.value ?? {})) {
      // Rollback: cancel the failed nonce slot to prevent gap
      await cancelTx({ nonce: nonces[i], ...currentGasParams() } as PendingTx);
      // Notify matchmaking engine to re-queue this duel
      await requeueDuel(duels[i]);
    }
  }
}
```

**Batch rules:**
- Reserve all nonces before submitting any — prevents partial assignment.
- Cancel failed nonce slots immediately — gaps block all higher nonces.
- Maximum batch size: 8 (half of the 16 in-flight limit, leave headroom).

---

## 10. Balance Monitoring

```typescript
const RON_WARN = parseEther('0.1');
const RON_CRITICAL = parseEther('0.05');
const VRF_WARN = parseEther('0.5');
const VRF_CRITICAL = parseEther('0.2');

publicClient.watchBlocks({
  onBlock: async () => {
    const [operatorBalance, vaultBalance] = await Promise.all([
      publicClient.getBalance({ address: OPERATOR_ADDRESS }),
      publicClient.getBalance({ address: VAULT_ADDRESS }),
    ]);

    if (operatorBalance < RON_CRITICAL) {
      await pauseQueue('LOW_RON');
      await alert('CRITICAL: operator RON below 0.05 — queue paused');
    } else if (operatorBalance < RON_WARN) {
      await alert('WARN: operator RON below 0.1 — top up soon');
    }

    if (vaultBalance < VRF_CRITICAL) {
      await alert('CRITICAL: vault VRF reserve below 0.2 RON');
    }
  },
});
```

| Asset | Warn | Critical | Action on critical |
|---|---|---|---|
| Operator RON | < 0.1 RON | < 0.05 RON | Pause queue + alert |
| Vault RON (VRF reserve) | < 0.5 RON | < 0.2 RON | Alert ops |
| USDC invariant | any mismatch | any mismatch | Pause + audit |

---

## 11. Decision Matrix

| Situation | Decision |
|---|---|
| Single worker, dev environment | viem `nonceManager` only |
| Production single worker | Redis INCR + `syncNonceFromChain` on startup |
| Multiple workers, same EOA | Redis INCR + distributed mutex (see `concurrency-patterns`) |
| TX stuck > 60s | Automatic speed-up (10% gas bump) |
| TX stuck > 120s | Automatic cancel (20% gas bump, 0-value self-send) |
| Nonce gap detected | Fill gap with cancel tx before advancing queue |
| `nonce too low` error | `resetNonceFromChain()` then retry |
| `insufficient funds` | Pause queue, alert ops, do NOT retry |
| `transaction reverted` | Log + discard — never retry a revert |
| Operator RON < critical | Pause queue immediately — gas exhaustion cascades |

---

## 12. Common Pitfalls

| Pitfall | Correct Approach |
|---|---|
| Incrementing nonce before `estimateGas` succeeds | Estimate first, `reserveNonce()` only after successful estimate |
| Submitting nonce N+1 while N is stuck | Fix N first — gaps cascade and block the entire queue |
| Retrying a reverted transaction | Reverts are logic errors — log, alert, discard |
| Using `maxPriorityFeePerGas < 20 gwei` | Hard 20 gwei floor — Ronin mempool drops lower values |
| Gas bump < 10% on RBF | Minimum 10% required by EIP-1559 — use `bumpGas(old, 1.1)` |
| Cancelling without waiting for confirmation | Verify cancel receipt before re-submitting the original operation |
| Not persisting `inFlight` map to Redis | A crash loses all pending tx data — persist on every mutation |
| Parallel nonce reservation without atomicity | Use Redis INCR — `getTransactionCount` in parallel always produces duplicates |
| Gas cap too high | Set `MAX_GAS_CAP = 100 gwei` — Ronin is cheap, overpay signals a bug |
| VRF `msg.value` not reserved before tx | Check vault RON balance > VRF fee before sending `createDuel` |

---

## 13. Reference Map

| Skill | When to use |
|---|---|
| [`operator-wallet-management`](../operator-wallet-management/SKILL.md) | Parent skill: broader wallet setup, key storage, rotation |
| [`concurrency-patterns`](../concurrency-patterns/SKILL.md) | Mutex for nonce assignment in multi-worker scenarios |
| [`resilience-patterns`](../resilience-patterns/SKILL.md) | Retry policies, circuit breaker for RPC errors |
| [`on-chain-event-listener`](../on-chain-event-listener/SKILL.md) | Confirmation via events instead of receipt polling |
| [`matchmaking-engine`](../matchmaking-engine/SKILL.md) | Consumer of the nonce queue — sends `createDuel` txs |
