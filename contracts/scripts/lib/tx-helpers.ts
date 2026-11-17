/**
 * Shared transaction helpers for the live Saigon verification scripts.
 *
 * Extracted during the #1720 review (R1): the nonce-safe retry, the EIP-1559
 * fee floor and the ERC-20 transfer encoding were duplicated across the e2e
 * scripts, and the copies had already drifted (retry conditions differed for
 * reasons nobody remembered). One implementation here; the scripts keep their
 * own write wrappers because their retry conditions genuinely differ.
 *
 * The retry is nonce-safe by design: this RPC lags the nonce after a burst
 * (learned live in october's A21 run, engram #6313), so every send reads a
 * `pending` nonce and retries on rejection with a short backoff.
 */

import type { Address, Hex, PublicClient } from 'viem';

const MIN_PRIORITY_FEE = 20_000_000_000n; // 20 gwei floor (AGENTS.md)

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** The slice of viem's PublicClient the helpers actually need — structural, so tests can fake it. */
export type PubClient = Pick<
  PublicClient,
  'estimateFeesPerGas' | 'getTransactionCount' | 'waitForTransactionReceipt'
>;

/** EIP-1559 fees with the project's 20 gwei priority floor (never hardcoded gas elsewhere). */
export async function eip1559Fees(pub: PubClient) {
  const f = await pub.estimateFeesPerGas();
  const priority =
    f.maxPriorityFeePerGas > MIN_PRIORITY_FEE ? f.maxPriorityFeePerGas : MIN_PRIORITY_FEE;
  return { maxFeePerGas: f.maxFeePerGas, maxPriorityFeePerGas: priority };
}

export interface NonceSafeWallet {
  account?: { address: Address } | undefined;
  writeContract: unknown;
  sendTransaction: unknown;
}

/**
 * Send a raw transfer (plain value or ERC-20 data) with the pending-nonce read
 * and retry. Returns the mined receipt's hash once it is success; throws on a
 * mined revert.
 */
export async function sendWithRetry(
  pub: PubClient,
  wallet: NonceSafeWallet,
  params: { to: Address; value?: bigint; data?: Hex },
  opts: { label: string; retries?: number } = { label: 'tx' },
): Promise<`0x${string}`> {
  const retries = opts.retries ?? 6;
  const account = wallet.account;
  if (!account) throw new Error(`${opts.label}: wallet has no account`);
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const nonce = await pub.getTransactionCount({
        address: account.address,
        blockTag: 'pending',
      });
      // viem WalletClient always carries sendTransaction; a missing one is a
      // caller bug and must fail loudly, not fall through to a contract call.
      const send = wallet.sendTransaction as (p: Record<string, unknown>) => Promise<`0x${string}`>;
      if (!send) throw new Error(`${opts.label}: wallet has no sendTransaction`);
      const hash = await send({ ...params, nonce, ...(await eip1559Fees(pub)) });
      const receipt = await pub.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error(`${opts.label} reverted: ${hash}`);
      return hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt === retries || !msg.includes('nonce')) throw err;
      console.log(`  ${opts.label} rejected (attempt ${attempt}: nonce lag), retrying`);
      await sleep(4_000);
    }
  }
  throw new Error(`${opts.label}: unrecoverable after retries`);
}

/**
 * Send a contract write with the pending-nonce read and retry. `retryOn`
 * selects which error substrings are retryable; callers that have already
 * awaited the prerequisite transaction (e.g. an approval receipt) should pass
 * `['nonce']` only — a genuinely insufficient allowance is permanent and a
 * retry wastes 24 seconds hiding it.
 */
export async function writeWithRetry(
  pub: PubClient,
  wallet: NonceSafeWallet,
  params: {
    address: Address;
    abi: readonly unknown[];
    functionName: string;
    args?: readonly unknown[];
    value?: bigint;
  },
  opts: { label: string; retryOn?: readonly string[]; retries?: number } = { label: 'write' },
): Promise<`0x${string}`> {
  const retries = opts.retries ?? 6;
  const retryOn = opts.retryOn ?? ['nonce'];
  if (!wallet.account) throw new Error(`${opts.label}: wallet has no account`);
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const nonce = await pub.getTransactionCount({
        address: wallet.account.address,
        blockTag: 'pending',
      });
      const send = wallet.writeContract as (p: Record<string, unknown>) => Promise<`0x${string}`>;
      const hash = await send({ ...params, nonce, ...(await eip1559Fees(pub)) });
      const receipt = await pub.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error(`${opts.label} reverted: ${hash}`);
      return hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = retryOn.some((needle) => msg.includes(needle));
      if (attempt === retries || !retryable) throw err;
      lastError = err instanceof Error ? err : new Error(msg);
      console.log(`  ${opts.label} rejected (attempt ${attempt}: ${msg.slice(0, 60)}), retrying`);
      await sleep(4_000);
    }
  }
  // Preserve the original failure for diagnostics: wrapping without `cause`
  // discarded the reason (nonce vs allowance vs network) at the boundary.
  throw Object.assign(new Error(`${opts.label}: unrecoverable after retries`), {
    cause: lastError,
  });
}

/** ERC-20 `transfer(address,uint256)` calldata — hand-encoded so no ABI import is needed. */
export function encodeErc20Transfer(to: Address, amount: bigint): `0x${string}` {
  return (`0xa9059cbb` +
    to.slice(2).toLowerCase().padStart(64, '0') +
    amount.toString(16).padStart(64, '0')) as `0x${string}`;
}
