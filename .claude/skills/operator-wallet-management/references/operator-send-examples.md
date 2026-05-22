# Operator Wallet — Send Path Examples

Covers: viem client setup (mainnet + Saigon), in-memory nonce queue wiring, and transaction sender with gas estimation.

> **See also:** [`operator-recovery-examples.md`](./operator-recovery-examples.md) — retry manager, balance monitor, key rotation.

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

  // 4. Poll for receipt — post-L2 blocks are ~2s deployed; 1000ms (~block_time/2) is optimal
  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    timeout: 60_000,
    pollingInterval: 1_000,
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
  // Post-L2 API response uses 'medium'/'high' — 'standard' was removed
  const suggested = suggestion?.medium?.max_priority_fee_per_gas
    ? BigInt(suggestion.medium.max_priority_fee_per_gas)
    : FLOOR;

  const maxPriorityFeePerGas = suggested > FLOOR ? suggested : FLOOR;
  const maxFeePerGas = baseFee * 2n + maxPriorityFeePerGas;

  return { maxPriorityFeePerGas, maxFeePerGas };
}
```
