# Nonce Queue — Deep Dive Reference

This file contains detailed implementations for the Redis-backed nonce queue.
Load this file only when implementing or debugging the nonce queue directly.

## Redis INCR Nonce Queue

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

## In-Flight Transaction Tracker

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
  // Persist to Redis on every mutation — crash-safe
  redis.set('nonce:inflight', JSON.stringify([...inFlight.values()]));
}

export function confirmTx(nonce: number): void {
  inFlight.delete(nonce);
  redis.set('nonce:inflight', JSON.stringify([...inFlight.values()]));
}

export function getOldestPending(thresholdMs = 60_000): PendingTx | undefined {
  const now = Date.now();
  for (const tx of inFlight.values()) {
    if (now - tx.submittedAt > thresholdMs) return tx;
  }
}
```

---

## Replace-by-Fee (RBF)

**EIP-1559 minimum bump**: new fees must be ≥ 10% higher than the replaced tx.

```typescript
const MAX_GAS_CAP = parseGwei('100'); // never overpay

function bumpGas(old: Pick<PendingTx, 'maxFeePerGas' | 'maxPriorityFeePerGas'>, factor = 1.1) {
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

**Time-based escalation:**
```typescript
function timedBumpFactor(ageMs: number): number {
  if (ageMs < 60_000) return 1.1;   // 60s: 10% bump
  if (ageMs < 120_000) return 1.3;  // 120s: 30% bump
  return 1.5;                        // 2+ minutes: aggressive
}
```

---

## Stuck Transaction Recovery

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

## Multi-Transaction Batching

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

## Decision Matrix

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
