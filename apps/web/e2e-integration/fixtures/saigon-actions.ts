/**
 * Saigon write actions + invariant assertions for F2-P0 Phase B.
 *
 * Split from `chain-helpers.saigon.ts` to keep each file under the 400-LoC ceiling
 * and to separate concerns: helpers does reads + addresses + chain config, this
 * file does the on-chain mutations (approve/deposit/withdraw/createDuel), the VRF
 * resolution polling loop, and the invariant assertions that close every test.
 *
 * @security The fund-safety invariant (`sum(balances) + escrows + fees ==
 *   USDC.balanceOf(vault)`) is verified after EVERY scenario. This is the
 *   runtime gate for fund correctness — a regression that double-
 *   debits or skips a safeTransfer must fail here before reaching production.
 */

import { type Address, type HttpTransport, type WalletClient, createWalletClient, formatUnits, type Hex, http, nonceManager } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { erc20Abi, vaultBalancesAbi, vaultDepositAbi, vaultWithdrawAbi } from './chain-abis';
import { VAULT_QUEUE_READ_FRAGMENTS, VAULT_QUEUE_WRITE_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';
import {
  getFeeReceiversFromVault,
  getSaigonAddresses,
  SAIGON_CHAIN_DEF,
  SAIGON_RPC_URL,
  saigonPublicClient,
} from './chain-helpers.saigon';

export function buildSaigonWalletClient(
  pk: Hex,
): WalletClient<HttpTransport, typeof SAIGON_CHAIN_DEF, ReturnType<typeof privateKeyToAccount>> {
  // Explicit generics (portable annotation): the inferred viem type refs
  // token-module internals TS2883 cannot name from a declaration file.
  // Attach viem's nonceManager: the Saigon public RPC is load-balanced, so a
  // per-tx getTransactionCount('latest') can hit a node lagging the just-mined
  // approve and return a stale (too-low) nonce — the deposit then reverts with
  // "nonce too low" (engram saigon-e2e flake). The nonceManager reads 'pending',
  // tracks the consumed nonce locally, and — crucially — when the source returns
  // a value <= the previously consumed nonce (the stale-node case) it returns
  // previousNonce + 1 instead. It also reconciles upward if the bridge advanced
  // the on-chain nonce in a UI spec. Keyed by (address, chainId), shared singleton.
  const account = privateKeyToAccount(pk, { nonceManager });
  return createWalletClient({
    account,
    chain: SAIGON_CHAIN_DEF,
    transport: http(SAIGON_RPC_URL),
  });
}

/**
 * Fail-loud receipt status guard.
 *
 * `waitForTransactionReceipt` returns a receipt regardless of whether the tx
 * succeeded or reverted on-chain. Without this check, a reverted tx slips past
 * silently and the caller proceeds to assert state that did not change — the
 * silent failure surfaces as a downstream balance-delta mismatch with a
 * misleading error message. Per the silent-failure rules (GGA, rules/): never let a
 * reverted tx pass as success. Throw here with the tx hash and operation name
 * so the test log points at the real cause.
 */
async function assertReceiptSuccess(hash: Hex, operation: string): Promise<bigint> {
  const receipt = await saigonPublicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    throw new Error(
      `${operation} REVERTED on-chain (tx ${hash}, block ${receipt.blockNumber}). ` +
        'Run `cast run <tx>` or inspect via Sourcify explorer to decode the revert reason.',
    );
  }
  return receipt.blockNumber;
}

/**
 * Executes `approve(vault, amount)` + `deposit(amount)` for the given player on Saigon.
 *
 * Same approve→wait→deposit→wait pipeline as the hardhat variant. Allowance MUST
 * mine before the deposit tx is sent, otherwise the vault reverts with
 * AllowanceExceeded. Awaits both receipts before returning so callers can read
 * updated state immediately. Each tx burns real gas on Saigon — keep tests minimal.
 */
/**
 * Returned `depositBlock` is the block number where `deposit(amount)` mined.
 * Callers can pair it with `getSaigonVaultBalance(player, depositBlock - 1n)` /
 * `getSaigonVaultBalance(player, depositBlock)` for idempotent delta assertions
 * unaffected by concurrent VRF callbacks.
 */
export async function depositAsPlayerSaigon(
  privateKey: Hex,
  amount: bigint,
): Promise<{ approveTx: Hex; depositTx: Hex; depositBlock: bigint }> {
  const { vault, usdc } = getSaigonAddresses();
  const walletClient = buildSaigonWalletClient(privateKey);

  const approveTx = await walletClient.writeContract({
    address: usdc,
    abi: erc20Abi,
    functionName: 'approve',
    args: [vault, amount],
  });
  await assertReceiptSuccess(approveTx, 'approve(usdc, vault, amount)');

  const depositTx = await walletClient.writeContract({
    address: vault,
    abi: vaultDepositAbi,
    functionName: 'deposit',
    args: [amount],
  });
  const depositBlock = await assertReceiptSuccess(depositTx, 'deposit(amount)');

  return { approveTx, depositTx, depositBlock };
}

/**
 * Executes `withdraw(amount)` for the given player on Saigon.
 *
 * `withdraw()` is NEVER paused (VAULT-CONSTITUTION). The invariant verification
 * post-call catches regressions where withdraw double-debits or skips the
 * safeTransfer that hands USDC back to the player.
 */
export async function withdrawAsPlayerSaigon(
  privateKey: Hex,
  amount: bigint,
): Promise<{ withdrawTx: Hex; withdrawBlock: bigint }> {
  const { vault } = getSaigonAddresses();
  const walletClient = buildSaigonWalletClient(privateKey);

  const withdrawTx = await walletClient.writeContract({
    address: vault,
    abi: vaultWithdrawAbi,
    functionName: 'withdraw',
    args: [amount],
  });
  const withdrawBlock = await assertReceiptSuccess(withdrawTx, 'withdraw(amount)');
  return { withdrawTx, withdrawBlock };
}

/**
 * Snapshot of the four tracked balance buckets at a fixed block number.
 * Used as baseline by `assertInvariantPreservedSince` to verify that the
 * fund-safety invariant holds in DELTAS rather than absolutes, which makes
 * the assertion outcome-independent of pre-test orphan USDC the Vault may
 * be holding (e.g. funds deposited by addresses not under test, residual
 * from manual operator runs).
 */
export type InvariantSnapshot = {
  readonly blockNumber: bigint;
  readonly vaultUsdcBalance: bigint;
  readonly totalEscrow: bigint;
  readonly players: ReadonlyMap<string, bigint>;
  readonly fees: ReadonlyMap<string, bigint>;
};

async function readInvariantState(
  players: readonly Address[],
  receivers: readonly Address[],
): Promise<InvariantSnapshot> {
  const { vault, usdc } = getSaigonAddresses();
  // Pin reads + wait for propagation. Sky Mavis caches eth_blockNumber ~5-10s,
  // so 15s deadline + 500ms polling. Fail loud if no advance (RPC degraded).
  const targetBlock = await saigonPublicClient.getBlockNumber();
  const propagationDeadline = Date.now() + 15_000;
  let propagated = false;
  let lastTip = targetBlock;
  while (Date.now() < propagationDeadline) {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop -- polling loop with backoff: waits for the chain tip to advance 2 blocks past the Sky Mavis cache, not a set of independent items to collect. Sequential by design.
    lastTip = await saigonPublicClient.getBlockNumber();
    if (lastTip >= targetBlock + 2n) {
      propagated = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!propagated) {
    throw new Error(
      `Snapshot propagation wait timed out after 15s: target=${targetBlock} lastTip=${lastTip}. ` +
        'RPC may be over-cached or chain paused. Bump deadline or check provider status.',
    );
  }
  const blockNumber = targetBlock;

  const [vaultUsdcBalance, totalEscrow, ...rest] = await Promise.all([
    saigonPublicClient.readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [vault],
      blockNumber,
    }),
    saigonPublicClient.readContract({
      address: vault,
      abi: vaultBalancesAbi,
      functionName: 'totalEscrow',
      blockNumber,
    }),
    ...players.map((p) =>
      saigonPublicClient.readContract({
        address: vault,
        abi: vaultBalancesAbi,
        functionName: 'balances',
        args: [p],
        blockNumber,
      }),
    ),
    ...receivers.map((f) =>
      saigonPublicClient.readContract({
        address: vault,
        abi: vaultBalancesAbi,
        functionName: 'accumulatedFees',
        args: [f],
        blockNumber,
      }),
    ),
  ]);

  const playerBalances = rest.slice(0, players.length);
  const feeBalances = rest.slice(players.length);
  return {
    blockNumber,
    vaultUsdcBalance,
    totalEscrow,
    players: new Map(players.map((p, i) => [p.toLowerCase(), playerBalances[i]])),
    fees: new Map(receivers.map((r, i) => [r.toLowerCase(), feeBalances[i]])),
  };
}

/** Captures baseline for assertInvariantPreservedSince. Call at START of test. */
export async function captureInvariantSnapshot(
  players: readonly Address[],
  feeReceivers?: readonly Address[],
): Promise<InvariantSnapshot> {
  const receivers = feeReceivers ?? (await getFeeReceiversFromVault());
  return readInvariantState(players, receivers);
}

/**
 * Verifies that the fund-safety invariant `Δ(sum(balances) + escrows + fees)
 * == Δ USDC.balanceOf(vault)` holds between the baseline snapshot and now.
 *
 * Equivalent to the absolute invariant but tolerant of orphan USDC in the
 * Vault that pre-existed the test — any stable orphan cancels in the delta.
 *
 * @param baseline snapshot from `captureInvariantSnapshot` at test start
 * @param players addresses tracked (must match baseline players, asserted)
 * @param feeReceivers optional — same caveat as captureInvariantSnapshot;
 *   defaults to reading from the Vault. RON+Treasury are immutable; only
 *   `feeReceiverOps` could rotate (DEFAULT_ADMIN_ROLE only).
 */
export async function assertInvariantPreservedSince(
  baseline: InvariantSnapshot,
  players: readonly Address[],
  feeReceivers?: readonly Address[],
): Promise<void> {
  const receivers = feeReceivers ?? (await getFeeReceiversFromVault());
  const current = await readInvariantState(players, receivers);

  // Sanity: baseline player set must equal current player set, otherwise the
  // delta math is meaningless (different addresses summed each side).
  if (baseline.players.size !== current.players.size) {
    throw new Error(
      `Snapshot mismatch: baseline tracked ${baseline.players.size} players, current tracks ${current.players.size}`,
    );
  }

  const deltaVault = current.vaultUsdcBalance - baseline.vaultUsdcBalance;
  const deltaEscrow = current.totalEscrow - baseline.totalEscrow;
  let deltaPlayers = 0n;
  for (const [key, before] of baseline.players) {
    const after = current.players.get(key);
    if (after === undefined) {
      throw new Error(`Player ${key} present in baseline but missing in current snapshot`);
    }
    deltaPlayers += after - before;
  }
  let deltaFees = 0n;
  for (const [key, before] of baseline.fees) {
    const after = current.fees.get(key);
    if (after === undefined) {
      throw new Error(`Fee receiver ${key} present in baseline but missing in current snapshot`);
    }
    deltaFees += after - before;
  }

  const deltaLhs = deltaPlayers + deltaEscrow + deltaFees;
  if (deltaLhs !== deltaVault) {
    const diff = deltaVault - deltaLhs;
    throw new Error(
      `INVARIANT BROKEN on Saigon (delta): Δ(balances)+Δ(escrow)+Δ(fees) = ${formatUnits(deltaLhs, 6)} ` +
        `!= Δ USDC.balanceOf(vault) = ${formatUnits(deltaVault, 6)} ` +
        `(diff: ${formatUnits(diff, 6)} USDC, baseline block ${baseline.blockNumber}, current block ${current.blockNumber})`,
    );
  }
}

/**
 * Leaves any live queue entry the player may hold, deterministically cleaning
 * the shared queue between tests (lobby-one-button e2e isolation).
 *
 * If there is no entry (NoQueueEntry), this is already clean — the caller does
 * not care which. A live entry MUST be left (leaveQueue is never pausable,
 * VAULT-CONSTITUTION) so the next test's pairing is not polluted by this
 * player's stake.
 *
 * Note: an EXPIRED entry cannot be left by the owner (NoQueueEntry) — the
 * permissionless `releaseExpiredEntry` covers it, but without a referral it
 * reverts NoQueueEntry too. Leaving the assertion at 'either clean or freed'
 * keeps the harness honest without needing the bounty path.
 */
export async function leaveQueueAsPlayerSaigon(privateKey: Hex): Promise<void> {
  const { vault } = getSaigonAddresses();
  const walletClient = buildSaigonWalletClient(privateKey);
  const account = privateKeyToAccount(privateKey, { nonceManager });

  // Read the entry first — leaveQueue reverts NoQueueEntry when there is none.
  const entry = (await saigonPublicClient.readContract({
    address: vault,
    abi: VAULT_QUEUE_READ_FRAGMENTS,
    functionName: 'queueEntryOf',
    args: [account.address],
  })) as unknown as readonly [bigint, bigint, number, number];

  if (entry[0] === 0n) return; // no entry — nothing to clean

  try {
    await saigonPublicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: vault,
        abi: VAULT_QUEUE_WRITE_FRAGMENTS,
        functionName: 'leaveQueue',
      }),
    });
  } catch (err) {
    // The read-then-write window can race a permissionless release of an
    // expired entry (releaseExpiredEntry from the previous test's cleanup, or
    // the on-chain entry settling). NoQueueEntry at mining time means the goal
    // (clean queue) is already achieved — exit cleanly, never rethrow.
    const msg = err instanceof Error ? err.message : String(err);
    // 0xf91a8a88 = NoQueueEntry(address) — the viem error string only carries
    // the raw selector (the queue ABI fragment lacks the custom errors), so
    // match BOTH the decoded name and the selector.
    if (msg.includes('NoQueueEntry') || msg.includes('0xf91a8a88')) return;
    throw err;
  }
}

/** Reads the caller's own queue entry (expiresAt used for the pairing-precondition
 * gate of the commit-signing fallback — jueces R1 M4). Assumes the caller's
 * wallet already exists (the UI flow always signed an entry before here). */
export async function readQueueEntryOfSaigon(
  privateKey: Hex,
): Promise<{ expiresAt: bigint; tier: number; gameType: number }> {
  const { vault } = getSaigonAddresses();
  const account = privateKeyToAccount(privateKey, { nonceManager });
  const entry = (await saigonPublicClient.readContract({
    address: vault,
    abi: VAULT_QUEUE_READ_FRAGMENTS,
    functionName: 'queueEntryOf',
    args: [account.address],
  })) as unknown as
    | readonly [bigint, bigint, number, number]
    | { amount: bigint; expiresAt: bigint; tier: number; gameType: number };
  // viem decodes a named struct tuple as either a positional array or an
  // object keyed by component names (same shape guard as useQueueEntry's
  // parse effect — a viem output-shape change fails loudly here, too).
  const raw = entry as unknown as Record<string, unknown>;
  const values: readonly unknown[] = Array.isArray(entry)
    ? [BigInt(entry[0]), BigInt(entry[1]), Number(entry[2]), Number(entry[3])]
    : [BigInt(raw.amount as bigint), BigInt(raw.expiresAt as bigint), Number(raw.tier), Number(raw.gameType)];
  return {
    expiresAt: values[1] as bigint,
    tier: values[2] as number,
    gameType: values[3] as number,
  };
}
