# Nonce Queue — Deep Dive Reference

Load this file only when implementing or debugging operator transaction sequencing.

> Reescrito 2026-11-17 contra `apps/worker/src/operator/nonce-queue.ts`. La versión anterior describía una cola Redis `INCR` (`syncNonceFromChain`/`reserveNonce`) que **no existe en el repo**: esos símbolos estaban solo en esta skill.

---

## 1. The queue that actually runs

`NonceQueue` is a **single-process, single-worker FIFO**. One transaction in flight, ever.

```typescript
class NonceQueue {
  private currentNonce = 0;      // adopted from chain at boot, +1 after each successful send
  private queue: QueuedTx[] = [];
  private processing = false;    // the serial guard
  private accepting = true;      // false after drain()
  private inflight = 0;          // queued-with-execute + executing
  private volumeCap: VolumeCap | null = null;
  private redis?: Redis;
}

// QueuedTx: { id, execute(nonce, gasParams?) => Promise<hash>, resolve, reject, retries, gasParams?, inflightMeta? }
```

| Method | Behaviour |
|---|---|
| `sync()` | `getTransactionCount({ address, blockTag: 'pending' })` with Effect retry (base 500 ms, max 5 000 ms) and a 15 s timeout; adopts the value as `currentNonce`. Throws `nonce:sync_failed` after retries — `bootstrap.ts` exits. |
| `enqueue(id, execute)` | Rejects when `!accepting`. Runs the volume cap for ids prefixed `createDuel:` (§ 10 of SKILL.md), then pushes and calls `processNext()`. Resolves with the tx hash. |
| `processNext()` | Takes the next item, `nonce = currentNonce`, `inflight++`, calls `execute(nonce)`, persists inflight (see § 2), then `currentNonce++` and `resolve(hash)`; on throw it retries nonce errors up to `MAX_NONCE_RETRIES = 3` and otherwise rejects. |
| `drain(timeoutMs = 20s)` | Stops accepting, polls `pendingCount` every `DRAIN_POLL_INTERVAL_MS = 200` until the deadline, then rejects whatever is left. |
| `recoverStuckTransactions()` | § 4. |
| `confirm(nonce)` | `clearInflight(redis, nonce)` — call it when the receipt lands. |

**Why `currentNonce++` sits after `execute`:** a failed send must not consume a nonce. That single ordering rule is what keeps a reverted/failed duel from poisoning the queue with a permanent gap.

**`MAX_NONCE_RETRIES` scope:** only `nonce too low` / `nonce has already been used`. It re-runs `sync()` and `unshift`s the item; if the re-sync fails, the item is rejected rather than retried with a stale nonce.

---

## 2. In-flight tracking

```typescript
// nonce-persist.ts — Redis, TTL 3600 s
key:   operator:inflight:{nonce}
value: { hash, to, data, maxFeePerGas:"...", maxPriorityFeePerGas:"...", submittedAt }
```

BigInt fields are serialized as strings (AGENTS.md rule) and parsed with `BigInt(...)`. `recoverInflight()` iterates `SCAN ... MATCH operator:inflight:* COUNT 100` until the cursor is `"0"`.

> **Today nothing is written.** The persist branch needs `QueuedTx.gasParams` **and** `inflightMeta`, and `enqueue(id, execute)` never sets them — the code marks the branch unreachable through the public API. So a crash leaves zero keys, `recoverInflight()` returns an empty map, and `recoverStuckTransactions()` cancels nothing. See SKILL.md § 3.5.

---

## 3. Replace-by-Fee (RBF)

Real module, `rbf.ts` — BigInt only, no floats:

```typescript
const RBF_BUMP_FACTOR_NUMERATOR = 1100n;   // 1.1× = the EIP-1559 10% minimum
const RBF_BUMP_FACTOR_DENOMINATOR = 1000n;
const MAX_PRIORITY_FEE_CAP = parseGwei('100');
const MAX_FEE_CAP = parseGwei('200');

function bumpGas(oldParams: GasParams, factor = RBF_BUMP_FACTOR_NUMERATOR): GasParams {
  const bumpedPriority = (oldParams.maxPriorityFeePerGas * factor) / 1000n;
  const bumpedFee = (oldParams.maxFeePerGas * factor) / 1000n;
  return enforceGasCaps({ maxPriorityFeePerGas: bumpedPriority, maxFeePerGas: bumpedFee });
}
```

Both fields get the same factor. EIP-1559 requires ≥10% on the tip; the 30% rule for `maxFeePerGas` is the margin that absorbs base-fee drift while the replacement sits in the pool ([EIP-1559](https://eips.ethereum.org/EIPS/eip-1559)). The repo's 1.1× on `maxFeePerGas` is the floor, not the margin.

```typescript
// Speed-up: same nonce, same data/to/value, bumped fees
await walletClient.sendTransaction({ ...pending, nonce, ...bumpGas(pending.gasParams) });

// Cancel: 0-value self-send, THIS nonce, fixed gas, current fees clamped
const CANCEL_TX_GAS = 21_000n;
await walletClient.sendTransaction({
  chain: publicClient.chain,
  account: operatorAddress,
  to: operatorAddress,
  value: 0n,
  nonce,
  gas: CANCEL_TX_GAS,
  ...enforceOperatorGasCaps(await publicClient.estimateFeesPerGas()),
});
```

**Two bumps on one nonce:**

| Attempt | Params used | Result |
|---|---|---|
| original | `p₁ = base(call)` | in pool |
| speed-up #1 | `bumpGas(p₁)` = 1.1× | replaces, if ≥10% over `p₁` |
| speed-up #2 **from `p₁`** | 1.1× again | **same value as #1** → `replacement transaction underpriced` |
| speed-up #2 **from #1** | 1.21× | accepted |

So bump **relative to the last submitted attempt**, and persist those params somewhere you can read them after a crash. Compounding 1.1× twice from the original is not 21%.

**Edge case — the replaced tx mines anyway.** A replacement is a race, not a swap: both txs compete for the same nonce. Whichever lands first wins, and the loser is dropped. Never treat "I sent a replacement" as proof of what happened — read the receipt for the nonce you care about and act on its `status`, not on the hash you submitted last.

**When to trigger RBF:** receipt timeout on the caller (30 s reaper / 120 s VRF), an explicit `replacement transaction underpriced`, or an ops decision. With the serial queue, a manual RBF takes the queue: bump before the next duel is enqueued, or the skip cascades.

---

## 4. Stuck transaction recovery — `recoverStuckTransactions()`

```typescript
async recoverStuckTransactions(): Promise<number> {
  const recovered = await this.recovery();          // Map<nonce, InflightEntry>, empty today
  if (recovered.size === 0) return 0;
  await this.sync();                                // chainNonce, 'pending' tag
  const chainNonce = this.currentNonce;

  // highest recovered nonce still >= chainNonce
  for (const n of recovered.keys()) if (n >= chainNonce) lastNonce = n;

  let cancelled = 0;
  for (let nonce = chainNonce; nonce <= lastNonce; nonce++) {
    if (recovered.has(nonce)) continue;             // tracked = assumed alive
    await this.sendCancelTx(nonce);                 // one at a time
    cancelled++;
  }
  return cancelled;
}
```

- **Only cancels.** No speed-up branch, no mempool enumeration (`getTransactionCount` returns a count, not a list), no `POST /admin/recover-nonce` endpoint anywhere in the repo.
- **Only holes.** A nonce with a Redis entry is assumed still in the pool; bumping it is a manual RBF decision (§ 3).
- **Sequential.** The lowest hole unblocks everything above it. Two cancels for one nonce is one too many: one lands, the other fails with `nonce too low` or `replacement underpriced` and burns retries.
- **Best-effort at boot.** `bootstrap.ts` wraps it in try/catch and logs `nonce:stuck_recovery_failed`; the worker keeps starting. Stuck duels are then the reaper's problem.
- **Danger:** every cancel is a real tx that costs 21 000 gas × the gas price. A recovery that cancels 40 holes at 20 gwei is ~0.0168 RON — cheap, but it is spending, so it belongs behind the same observability as any fund-moving tx (`action`, `txHash`, `timestamp`).

---

## 5. Batching

**There is no batch API.** The queue is serial: to create N duels, `enqueue` N items and they execute in FIFO order. What you must not do:

```typescript
// WRONG — parallel nonce reservation from one EOA
const nonces = await Promise.all(duels.map(() => reserveNonce())); // no such function, and no such safety
```

Parallel `getTransactionCount`/pre-allocation from one signer produces duplicate or skipped nonces; that is the exact failure this queue exists to prevent. If throughput ever needs more than one send at a time, the design change is a Redis-backed allocator plus fencing (see `concurrency-patterns`), not `Promise.all` at the call site.

---

## 6. Decision Matrix

| Situation | Decision |
|---|---|
| Single worker, one EOA | What runs today: single sequential `NonceQueue` |
| Second worker, same EOA | Replace in-memory `currentNonce` with Redis `INCR` + fencing — never two queues on one key |
| TX stuck > 60 s | Manual speed-up via `bumpGas(lastSubmittedParams)` (§ 3) |
| TX stuck > 120 s | Cancel the nonce (21 000 gas self-send) |
| Nonce gap after crash | Cancel the lowest hole first (§ 4) — but first check whether anything was persisted (§ 2) |
| `nonce too low` | `sync()` + re-queue (max 3) — automatic |
| `insufficient funds` | Deterministic: stop sending, alert, top up. Never retry |
| `execution reverted` | Log + discard. Never retry |
| `replacement transaction underpriced` | Retrying identical params cannot succeed — bump or cancel |
| Operator RON < EMERGENCY | Caller pauses matchmaking (§ 9 of SKILL.md) |
