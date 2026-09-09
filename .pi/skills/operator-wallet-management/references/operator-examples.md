# Operator Wallet — Code Examples

---

## operator-setup.ts

Full viem setup with nonceManager, Ronin chain (mainnet + Saigon), gas floor.

```typescript
// apps/worker/src/operator/operator-setup.ts
import {
  createWalletClient,
  createPublicClient,
  http,
  defineChain,
  parseGwei,
  type Address,
} from 'viem';
import { privateKeyToAccount, nonceManager } from 'viem/accounts';

// ── Chain definitions ──────────────────────────────────────────────────────

export const roninMainnet = defineChain({
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [process.env.RONIN_RPC_URL!] } },
  blockExplorers: {
    default: { name: 'Ronin Explorer', url: 'https://app.roninchain.com' },
  },
  fees: {
    defaultPriorityFee: parseGwei('20'), // HARD floor — Ronin mempool drops below this
  },
});

export const saigonTestnet = defineChain({
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [process.env.SAIGON_RPC_URL!] } },
  testnet: true,
  fees: {
    defaultPriorityFee: parseGwei('20'),
  },
});

// ── Account ────────────────────────────────────────────────────────────────

function buildAccount() {
  const raw = process.env.OPERATOR_PRIVATE_KEY;
  if (!raw) throw new Error('OPERATOR_PRIVATE_KEY not set');
  const key = raw.startsWith('0x') ? raw : `0x${raw}`;
  // nonceManager enables safe concurrent sendTransaction calls
  return privateKeyToAccount(key as `0x${string}`, { nonceManager });
}

export const account = buildAccount();

// ── Clients ────────────────────────────────────────────────────────────────

const chain = process.env.NEXT_PUBLIC_CHAIN_ID === '2020' ? roninMainnet : saigonTestnet;

export const walletClient = createWalletClient({
  account,
  chain,
  transport: http(undefined, { timeout: 30_000 }),
});

export const publicClient = createPublicClient({
  chain,
  transport: http(undefined, { timeout: 30_000 }),
});

export const OPERATOR_ADDRESS: Address = account.address;
export const VAULT_ADDRESS: Address = process.env.VAULT_ADDRESS as Address;
export const VRF_ADDRESS: Address = process.env.VRF_ADDRESS as Address;
```

---

## nonce-queue.ts

Redis-backed nonce queue with atomic INCR, gap recovery, and startup sync.

```typescript
// apps/worker/src/operator/nonce-queue.ts
import Redis from 'ioredis';
import { publicClient, OPERATOR_ADDRESS } from './operator-setup';

const redis = new Redis(process.env.REDIS_URL!);
const NONCE_KEY = 'operator:nonce';

/**
 * Sync local counter to chain state. Call on worker startup and after any
 * detected gap. Uses "pending" tag to include mempool transactions.
 */
export async function syncNonce(): Promise<number> {
  const chainNonce = await publicClient.getTransactionCount({
    address: OPERATOR_ADDRESS,
    blockTag: 'pending',
  });
  await redis.set(NONCE_KEY, chainNonce);
  return chainNonce;
}

/**
 * Atomically reserve the next nonce. Returns the nonce to use for the
 * current transaction. Increments BEFORE the send attempt.
 *
 * If sendTransaction fails (not a nonce error), caller must call resetNonce()
 * to re-sync. A missed reset causes a nonce gap.
 */
export async function reserveNonce(): Promise<number> {
  // INCR returns new value; nonce to use is new value - 1
  const next = await redis.incr(NONCE_KEY);
  return next - 1;
}

/**
 * Reset nonce counter from chain. Call when:
 * - estimateGas throws before reserveNonce
 * - "nonce too low" error received
 * - startup / crash recovery
 */
export async function resetNonce(): Promise<number> {
  return syncNonce();
}

/**
 * Get current counter without incrementing. Useful for gap detection.
 */
export async function peekNonce(): Promise<number> {
  const val = await redis.get(NONCE_KEY);
  return val ? parseInt(val, 10) : await syncNonce();
}

/**
 * Detect nonce gaps: compare local counter to chain pending count.
 * Returns list of nonces that are missing from the mempool.
 */
export async function detectGaps(): Promise<number[]> {
  const chainNonce = await publicClient.getTransactionCount({
    address: OPERATOR_ADDRESS,
    blockTag: 'pending',
  });
  const localNonce = await peekNonce();
  const gaps: number[] = [];
  for (let n = chainNonce; n < localNonce; n++) {
    gaps.push(n);
  }
  return gaps;
}
```

---

## tx-sender.ts

Send `createDuel` with VRF fee, receipt polling, and replacement detection.

```typescript
// apps/worker/src/operator/tx-sender.ts
import { parseEther, encodeFunctionData, type Hash } from 'viem';
import { walletClient, publicClient, VAULT_ADDRESS } from './operator-setup';
import { reserveNonce, resetNonce } from './nonce-queue';
import { getGasParams } from './gas-estimator';
import { VAULT_ABI } from '@cryptoduels/shared/abi';

export interface CreateDuelParams {
  player1: `0x${string}`;
  player2: `0x${string}`;
  entryAmount: bigint;    // in USDC (6 decimals)
  gameId: number;
  vrfFee: bigint;         // in RON (18 decimals), paid as msg.value
}

export interface SendResult {
  hash: Hash;
  nonce: number;
  duelId: bigint;
}

export async function sendCreateDuel(params: CreateDuelParams): Promise<SendResult> {
  const { player1, player2, entryAmount, gameId, vrfFee } = params;

  // 1. Estimate gas BEFORE reserving nonce — failed estimate must not increment counter
  const gasParams = await getGasParams();
  const gasEstimate = await publicClient.estimateGas({
    account: walletClient.account,
    to: VAULT_ADDRESS,
    value: vrfFee,
    data: encodeFunctionData({
      abi: VAULT_ABI,
      functionName: 'createDuel',
      args: [player1, player2, entryAmount, gameId],
    }),
  });

  // 2. Reserve nonce atomically
  const nonce = await reserveNonce();

  // 3. Send
  let hash: Hash;
  try {
    hash = await walletClient.sendTransaction({
      to: VAULT_ADDRESS,
      value: vrfFee,
      data: encodeFunctionData({
        abi: VAULT_ABI,
        functionName: 'createDuel',
        args: [player1, player2, entryAmount, gameId],
      }),
      nonce,
      gas: (gasEstimate * 12n) / 10n, // +20% buffer
      ...gasParams,
    });
  } catch (err) {
    // If send failed, local counter is ahead of chain — re-sync
    await resetNonce();
    throw err;
  }

  // 4. Poll for receipt (post-L2: blocks 100-200ms)
  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    timeout: 60_000,
    pollingInterval: 250,
    onReplaced: (replacement) => {
      // Update in-flight tx tracker — do not throw
      console.warn({ original: hash, replacement: replacement.transaction.hash }, 'tx replaced');
    },
  });

  if (receipt.status === 'reverted') {
    throw new Error(`createDuel reverted — txHash: ${hash}`);
  }

  // 5. Parse DuelCreated event to get duelId
  const duelCreatedLog = receipt.logs.find(/* match event topic */);
  const duelId = duelCreatedLog ? BigInt(duelCreatedLog.topics[1]!) : 0n;

  return { hash, nonce, duelId };
}

// ── Gas estimator (inline helper) ─────────────────────────────────────────

export async function getGasParams() {
  const [block, suggestion] = await Promise.all([
    publicClient.getBlock(),
    fetch('https://api.roninchain.com/gas/suggestion')
      .then((r) => r.json())
      .catch(() => null),
  ]);

  const baseFee = block.baseFeePerGas ?? parseGwei('1');
  const FLOOR = parseGwei('20');
  const suggested = suggestion?.medium?.maxPriorityFeePerGas
    ? BigInt(suggestion.medium.maxPriorityFeePerGas)
    : FLOOR;

  const maxPriorityFeePerGas = suggested > FLOOR ? suggested : FLOOR;
  const maxFeePerGas = baseFee * 2n + maxPriorityFeePerGas;

  return { maxPriorityFeePerGas, maxFeePerGas };
}
```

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

`watchBlocks`, threshold alerts, and queue pause on low RON balance.

```typescript
// apps/worker/src/operator/balance-monitor.ts
import { formatEther } from 'viem';
import { publicClient, OPERATOR_ADDRESS, VAULT_ADDRESS } from './operator-setup';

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

export function startBalanceMonitor(pauseQueue: () => void, resumeQueue: () => void): () => void {
  const unwatch = publicClient.watchBlocks({
    onBlock: async (block) => {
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
        if (queuePaused) {
          queuePaused = false;
          resumeQueue();
        }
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
    },
    onError: (error) => {
      console.error({ error }, 'balance monitor watchBlocks error');
    },
  });

  return unwatch; // Call to stop monitoring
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
