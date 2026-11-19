# Operator Wallet — Code Examples

Honest note (2026-11-17): the four implementations that used to live here duplicated `apps/worker/src/operator/` with invented APIs (`reserveNonce`, a `watchBlocks` balance monitor, `setOperator()`). They are replaced by the real shapes; the full implementations are in the repo and are summarized in `SKILL.md` § 2.5.

---

## operator-setup — `apps/worker/src/operator/clients.ts`

```typescript
import { createPublicClient, createWalletClient, fallback, http, parseGwei } from 'viem';
import { nonceManager, privateKeyToAccount } from 'viem/accounts';

const ronin = {
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://api.roninchain.com/rpc'] } },
  fees: { defaultPriorityFee: parseGwei('20') }, // HARD floor — below = dropped
  blockExplorers: { default: { name: 'Ronin Explorer', url: 'https://app.roninchain.com' } },
} as const;

export function createClients(cfg: Config) {
  const chain = selectChain(cfg.chainId);            // throws on unknown chainId
  const operatorAccount = privateKeyToAccount(cfg.operatorPrivateKey, { nonceManager });

  const urls = buildRpcUrls(cfg.roninRpcUrl, cfg.roninRpcFallbackUrls ?? '');

  const publicClient = createPublicClient({
    chain,
    transport: urls.length > 1
      ? fallback(urls.map((u) => http(u, { timeout: 10_000 })))
      : http(cfg.roninRpcUrl, { timeout: 10_000 }),
    pollingInterval: resolvePollingIntervalMs(cfg), // RONIN_POLLING_INTERVAL_MS, default 250, min 50
  });

  const walletClient = createWalletClient({
    chain,
    account: operatorAccount,
    transport: urls.length > 1
      ? fallback(urls.map((u) => http(u, { timeout: 15_000 })))
      : http(cfg.roninRpcUrl, { timeout: 15_000 }),
  });

  return { publicClient: wrapWithResilience(publicClient), walletClient, operatorAccount, chain };
}
```

Boot guard (`verifyChainId`) refuses to start when `CHAIN_ID` and the RPC disagree — a wrong-network operator signs EIP-155 failures instead of duels.

**Never log the URL**: `redactRpcUrl()` strips the API key from provider URLs.

---

## tx-sender — the send shape the queue uses

```typescript
// effect-operator-resilience.ts — no timeout of its own; the caller decides
sendOperatorTransaction(
  Effect.tryPromise({ try: () => walletClient.sendTransaction(args), catch: (e) => e }),
  'createDuel',
).pipe(Effect.timeout(Duration.millis(15_000)));   // only from effect >= 4.1.3 (see SKILL.md § 6.6)
```

Gas for a send:

```typescript
const fees = await publicClient.estimateFeesPerGas();     // per-block EIP-1559
const gasParams = enforceOperatorGasCaps({                 // 20 gwei floor, 200 gwei cap,
  maxPriorityFeePerGas: fees.maxPriorityFeePerGas,         // and maxFee >= priority
  maxFeePerGas: fees.maxFeePerGas,
});
```

`GET https://api.roninchain.com/gas/suggestion` is dead (404, probed 2026-11-17). Do not call it.

Receipt (block time ~2 s, [docs](https://docs.roninchain.com/developers/network/)):

```typescript
const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 30_000 });
if (receipt.status !== 'success') {
  logger.error('duel:create_reverted', { action: 'createDuel', txHash: hash, block: receipt.blockNumber });
  return false;                       // never retry a reverted tx
}
await nonceQueue.confirm(nonce);      // clears operator:inflight:{nonce}
```

A 1-confirmation receipt is inclusion, not L1 finality (~12 min). Treat it as final for in-memory state and UI; do not treat it as settlement for accounting decisions.

---

## retry-manager

No standalone retry manager exists. What exists:

- `buildOperatorRetrySchedule(maxRetries, baseMs, maxMs)` → `min(base * 2^attempt, max) * (0.5 + random * 0.5)`.
- `isDeterministicRevert()` / `isTransientOperatorError()` → the classifier `sendOperatorTransaction` retries on.
- `NonceQueue`'s own `nonce too low` path (re-sync + re-queue, `MAX_NONCE_RETRIES = 3`).

`replacement transaction underpriced` is classified **transient**, so it is retried with the same params three times — which cannot satisfy the node. Bump (§ 6 of SKILL.md) or cancel.

---

## balance-monitor — `OperatorBalanceMonitor`

Poll, never `watchBlocks`: 60 s `setInterval` on `getBalance`, `.unref()`'d, immediate first check, 2-consecutive-check debounce.

```typescript
static evaluateTier(balanceWei: bigint): BalanceTier {
  if (balanceWei >= parseEther('5'))   return 'HEALTHY';
  if (balanceWei >= parseEther('1'))   return 'WARNING';
  if (balanceWei >= parseEther('0.1')) return 'CRITICAL';
  return 'EMERGENCY';                  // callback → caller pauses matchmaking
}
```

Runway is measured, not guessed: `servableDuels(wei)` divides by `MEASURED_FULFILMENT_COST_WEI = parseEther('0.002226')` (median of four Saigon fulfilments, 2026-11-16, `docs/runbooks/vrf-fee-calibration.md`). On RPC failure the monitor returns the last committed tier instead of flipping.

Thresholds live in `SKILL.md` § 9.1; webhook/alert plumbing in `references/balance-monitoring.md`.

---

## key-rotation — `grantRole` / `revokeRole`

There is no `setOperator()`. `OPERATOR_ROLE` is an AccessControl role; `DEFAULT_ADMIN_ROLE` (Safe) does:

```typescript
const OPERATOR_ROLE = keccak256(toBytes('OPERATOR_ROLE'));

const grantHash = await safeOrOwnerWallet.writeContract({
  address: VAULT_ADDRESS,
  abi: adminAbi,                       // grantRole/revokeRole/hasRole — NOT in operator/abi/vault.ts
  functionName: 'grantRole',
  args: [OPERATOR_ROLE, newOperator],
});
await publicClient.waitForTransactionReceipt({ hash: grantHash, confirmations: 2 });
if (!(await publicClient.readContract({ address: VAULT_ADDRESS, abi: adminAbi, functionName: 'hasRole', args: [OPERATOR_ROLE, newOperator] })))
  throw new Error('grantRole landed but hasRole is false — stop and inspect');

// ... deploy the worker with the new OPERATOR_PRIVATE_KEY, observe nonce:sent with the new `from` ...

const revokeHash = await safeOrOwnerWallet.writeContract({
  address: VAULT_ADDRESS,
  abi: adminAbi,
  functionName: 'revokeRole',
  args: [OPERATOR_ROLE, oldOperator],
});
```

Order matters: **grant → deploy → observe → revoke → drain the old EOA.** Revoking first leaves a window with no operator, and `emergencyCancel` (§ 14 of SKILL.md) is on that same role. If the compromised key is actively creating duels, `pause()` first; `disableOperatorDuelCreation()` is permanent and is not the first move.
