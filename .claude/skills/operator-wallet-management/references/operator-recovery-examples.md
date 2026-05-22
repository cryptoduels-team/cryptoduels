# Operator Wallet — Recovery & Operations Examples

Covers: retry manager with exponential backoff + error classification, balance monitor with `setInterval` polling, and key rotation script.

> **See also:** [`operator-send-examples.md`](./operator-send-examples.md) — viem setup, nonce queue, tx sender.

---

## retry-manager.ts

Exponential backoff, error classification, speed-up, and cancel.

```typescript
// apps/worker/src/operator/retry-manager.ts
import { parseGwei, type Hash } from 'viem';
import { walletClient, publicClient, OPERATOR_ADDRESS } from './operator-setup';
import { resetNonce } from './nonce-queue';
import { getGasParams } from './tx-sender';

const MAX_ATTEMPTS = 4;
const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 30_000;
const MIN_BUMP_FACTOR = 1.1; // 10% min increase for replacements

export type TxError =
  | 'nonce_too_low'
  | 'replacement_underpriced'
  | 'reverted'
  | 'insufficient_funds'
  | 'gas_too_low'
  | 'timeout'
  | 'rpc_rate_limit'
  | 'unknown';

export function classifyError(err: unknown): TxError {
  const msg = String(err).toLowerCase();
  if (msg.includes('nonce too low')) return 'nonce_too_low';
  if (msg.includes('replacement transaction underpriced')) return 'replacement_underpriced';
  if (msg.includes('revert')) return 'reverted';
  if (msg.includes('insufficient funds')) return 'insufficient_funds';
  if (msg.includes('gas too low') || msg.includes('intrinsic gas')) return 'gas_too_low';
  if (msg.includes('timeout') || msg.includes('timed out')) return 'timeout';
  if (msg.includes('429') || msg.includes('rate limit')) return 'rpc_rate_limit';
  return 'unknown';
}

function backoffDelay(attempt: number): number {
  const delay = BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 500;
  return Math.min(delay, MAX_DELAY_MS);
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  label: string,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const type = classifyError(err);

      if (type === 'reverted') {
        console.error({ label, attempt, type }, 'tx reverted — no retry');
        throw err; // Never retry reverts
      }

      if (type === 'insufficient_funds') {
        console.error({ label }, 'CRITICAL: insufficient RON — pausing queue');
        // Signal queue pause via shared state / event emitter
        throw err;
      }

      if (type === 'nonce_too_low') {
        await resetNonce();
      }

      console.warn({ label, attempt, type }, `retry in ${backoffDelay(attempt)}ms`);
      await new Promise((r) => setTimeout(r, backoffDelay(attempt)));
    }
  }
  throw lastErr;
}

/**
 * Speed-up: replace stuck tx with same data, bumped fees (same nonce).
 */
export async function speedUp(
  stuckNonce: number,
  originalData: `0x${string}`,
  originalTo: `0x${string}`,
  originalValue: bigint,
): Promise<Hash> {
  const gasParams = await getGasParams();
  const bumpedPriority =
    (gasParams.maxPriorityFeePerGas * BigInt(Math.ceil(MIN_BUMP_FACTOR * 100))) / 100n;
  const floor = parseGwei('20');

  return walletClient.sendTransaction({
    to: originalTo,
    data: originalData,
    value: originalValue,
    nonce: stuckNonce,
    maxPriorityFeePerGas: bumpedPriority > floor ? bumpedPriority : floor,
    maxFeePerGas: gasParams.maxFeePerGas + bumpedPriority,
  });
}

/**
 * Cancel: 0-value self-send with same nonce, high gas to replace stuck tx.
 */
export async function cancelTx(stuckNonce: number): Promise<Hash> {
  const gasParams = await getGasParams();
  const bumpedPriority =
    (gasParams.maxPriorityFeePerGas * BigInt(Math.ceil(MIN_BUMP_FACTOR * 100))) / 100n;

  return walletClient.sendTransaction({
    to: OPERATOR_ADDRESS,
    value: 0n,
    nonce: stuckNonce,
    maxPriorityFeePerGas: bumpedPriority,
    maxFeePerGas: gasParams.maxFeePerGas + bumpedPriority,
  });
}
```

---

## balance-monitor.ts

`setInterval` polling (60s), threshold alerts, and queue pause on low RON balance.

> **NEVER use `watchBlocks` for balance checks** — Ronin WS subscriptions are capped at 100/day.
> Use `setInterval` at 60s instead. See `SKILL.md` §9 and §13 (anti-patterns).

```typescript
// apps/worker/src/operator/balance-monitor.ts
import { formatEther } from 'viem';
import { publicClient, OPERATOR_ADDRESS, VAULT_ADDRESS } from './operator-setup';

const BALANCE_CHECK_INTERVAL = 60_000; // 60s — NEVER watchBlocks (Ronin WS cap 100/day)
const WARN_RON = 0.1;
const CRITICAL_RON = 0.05;
const VAULT_WARN_RON = 0.5;
const VAULT_CRITICAL_RON = 0.2;

export type AlertLevel = 'warn' | 'critical';

async function sendAlert(level: AlertLevel, message: string): Promise<void> {
  const webhookUrl = process.env.ALERT_WEBHOOK_URL;
  if (!webhookUrl) return;
  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `[${level.toUpperCase()}] CryptoDuels: ${message}` }),
  }).catch((e) => console.error('alert webhook failed', e));
}

let queuePaused = false;
export function isQueuePaused() { return queuePaused; }

async function checkBalances(pauseQueue: () => void, resumeQueue: () => void): Promise<void> {
  const [operatorBalance, vaultBalance] = await Promise.all([
    publicClient.getBalance({ address: OPERATOR_ADDRESS }),
    publicClient.getBalance({ address: VAULT_ADDRESS }),
  ]);

  const opRon = parseFloat(formatEther(operatorBalance));
  const vaultRon = parseFloat(formatEther(vaultBalance));

  // Operator balance
  if (opRon < CRITICAL_RON) {
    if (!queuePaused) {
      queuePaused = true;
      pauseQueue();
      await sendAlert('critical', `Operator RON critically low: ${opRon.toFixed(4)} RON. Queue paused.`);
    }
  } else if (opRon < WARN_RON) {
    await sendAlert('warn', `Operator RON low: ${opRon.toFixed(4)} RON. Top up soon.`);
    if (queuePaused) { queuePaused = false; resumeQueue(); }
  } else if (queuePaused) {
    queuePaused = false;
    resumeQueue();
  }

  // Vault VRF reserve
  if (vaultRon < VAULT_CRITICAL_RON) {
    await sendAlert('critical', `Vault VRF reserve critically low: ${vaultRon.toFixed(4)} RON.`);
  } else if (vaultRon < VAULT_WARN_RON) {
    await sendAlert('warn', `Vault VRF reserve low: ${vaultRon.toFixed(4)} RON.`);
  }
}

export function startBalanceMonitor(pauseQueue: () => void, resumeQueue: () => void): () => void {
  // Run immediately on start, then every 60s
  checkBalances(pauseQueue, resumeQueue).catch((e) => console.error('balance check error', e));
  const timer = setInterval(
    () => checkBalances(pauseQueue, resumeQueue).catch((e) => console.error('balance check error', e)),
    BALANCE_CHECK_INTERVAL,
  );
  return () => clearInterval(timer); // Call to stop monitoring
}
```

---

## key-rotation.ts

`setOperator()` flow with zero-downtime procedure.

```typescript
// scripts/key-rotation.ts
// Run with: npx tsx scripts/key-rotation.ts
import {
  createWalletClient,
  createPublicClient,
  http,
  parseEther,
  type Address,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { roninMainnet } from '../apps/worker/src/operator/operator-setup';
import { VAULT_ABI } from '@cryptoduels/shared/abi';

const VAULT_ADDRESS = process.env.VAULT_ADDRESS as Address;

/**
 * Zero-downtime key rotation procedure.
 *
 * Prerequisites:
 *   - OWNER_PRIVATE_KEY: vault contract owner (for setOperator call)
 *   - OLD_OPERATOR_KEY: current operator key (to drain RON)
 *   - NEW_OPERATOR_ADDRESS: new operator address (pre-funded externally)
 *
 * Steps:
 *   1. Verify new operator is funded (≥ 0.5 RON recommended)
 *   2. Call vault.setOperator(newOperator) as owner
 *   3. Wait 2 block confirmations
 *   4. Verify new operator is set on-chain
 *   5. (Manual) Update Railway/KMS secret and redeploy worker
 *   6. (Manual after worker restart) Drain old operator RON to treasury
 */
async function rotateOperator() {
  const ownerKey = process.env.OWNER_PRIVATE_KEY!;
  const newOperator = process.env.NEW_OPERATOR_ADDRESS as Address;
  const treasury = process.env.TREASURY_ADDRESS as Address;

  const ownerAccount = privateKeyToAccount(`0x${ownerKey}` as `0x${string}`);
  const ownerWallet = createWalletClient({
    account: ownerAccount,
    chain: roninMainnet,
    transport: http(),
  });
  const publicClient = createPublicClient({ chain: roninMainnet, transport: http() });

  // Step 1: Verify new operator balance
  const newOpBalance = await publicClient.getBalance({ address: newOperator });
  if (newOpBalance < parseEther('0.2')) {
    throw new Error(`New operator balance too low: ${newOpBalance}. Fund with ≥ 0.2 RON first.`);
  }
  console.log(`New operator balance OK: ${newOpBalance} wei`);

  // Step 2: Set new operator on-chain
  console.log(`Setting new operator: ${newOperator}`);
  const setHash = await ownerWallet.writeContract({
    address: VAULT_ADDRESS,
    abi: VAULT_ABI,
    functionName: 'setOperator',
    args: [newOperator],
  });

  // Step 3: Wait for 2 confirmations
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: setHash,
    confirmations: 2,
    pollingInterval: 3_000,
  });

  if (receipt.status === 'reverted') {
    throw new Error('setOperator reverted');
  }

  // Step 4: Verify on-chain
  const activeOperator = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: VAULT_ABI,
    functionName: 'operator',
  });

  if ((activeOperator as string).toLowerCase() !== newOperator.toLowerCase()) {
    throw new Error(`On-chain operator mismatch: got ${activeOperator}, expected ${newOperator}`);
  }

  console.log('✓ Operator updated on-chain');
  console.log('Next steps (manual):');
  console.log('  1. Update OPERATOR_PRIVATE_KEY in Railway / KMS');
  console.log('  2. Redeploy worker service');
  console.log('  3. Verify worker is processing transactions with new key');
  console.log('  4. Drain old operator RON: send to treasury', treasury);
  console.log('  5. Revoke old key from secrets store');
}

rotateOperator().catch((err) => {
  console.error(err);
  process.exit(1);
});
```
