/**
 * Duel-lifecycle actions for Saigon E2E tests — extracted from saigon-actions.ts
 * to keep that file under the 400-LoC ceiling. This module owns:
 *   - VRF fee floor from the vault (vrfFeeFallback — ADR-0034 self-operated)
 *   - createDuelFromQueue as player (ADR-0036 — operator path retired)
 *   - DuelResolved event polling (with block-pinned event match)
 *   - winner legitimacy assertion (fund-safety guard)
 *
 * The split follows the read/write boundary used elsewhere in the fixtures:
 * `chain-helpers.saigon.ts` for chain reads, `saigon-actions.ts` for
 * deposit/withdraw + invariant, this file for duel orchestration.
 */

import {
  type Address,
  createWalletClient,
  type Hex,
  http,
  nonceManager,
  parseEventLogs,
  type TransactionReceipt,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { fetchContractEventsChunks } from '@cryptoduels/shared/lib/rpc-log-range';
import { vaultDuelAbi } from './chain-abis';
import {
  getSaigonAddresses,
  SAIGON_CHAIN_DEF,
  SAIGON_RPC_URL,
  saigonPublicClient,
} from './chain-helpers.saigon';

const VRF_FEE_BUFFER_BPS = 2000n; // +20% over estimated fee to absorb basefee jitter

function buildSaigonWalletClient(pk: Hex) {
  // Same nonceManager rationale as saigon-actions.ts: players sign
  // enterQueue/createDuelFromQueue txs that accumulate across specs on the
  // load-balanced RPC, so they are exposed to the same stale-nonce flake. viem
  // keys the manager by (address, chainId), so players are tracked independently.
  return createWalletClient({
    account: privateKeyToAccount(pk, { nonceManager }),
    chain: SAIGON_CHAIN_DEF,
    transport: http(SAIGON_RPC_URL),
  });
}

export async function assertReceiptSuccess(hash: Hex, operation: string): Promise<TransactionReceipt> {
  const receipt = await saigonPublicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    throw new Error(
      `${operation} REVERTED on-chain (tx ${hash}, block ${receipt.blockNumber}). ` +
        'Run `cast run <tx>` or inspect via Sourcify explorer to decode the revert reason.',
    );
  }
  return receipt;
}

/**
 * Compute the `msg.value` for a queue-path chance-game duel on Saigon.
 *
 * ADR-0034: the deployed Saigon coordinator is SELF-OPERATED — the fee floor
 * is the vault's own `vrfFeeFallback()` (Admin slot 17, bounded [0.001, 1]
 * RON), the same number scripts/e2e/duel-saigon.ts funds against. The +20%
 * buffer covers basefee drift between quote and inclusion: the coordinator
 * refunds the unused RON to the fee sender at fulfillment
 * (RandomSeedFulfilled.refundAmount), so overpaying is safe; underpaying does
 * not revert (the coordinator only checks msg.value != 0) — the keeper would
 * eat the difference, which is why the buffer is not optional.
 */
export async function estimateVrfFeeSaigon(): Promise<bigint> {
  const vault = getSaigonAddresses().vault;
  const fallbackFee = (await saigonPublicClient.readContract({
    address: vault,
    abi: vaultDuelAbi,
    functionName: 'vrfFeeFallback',
  })) as bigint;
  if (fallbackFee === 0n) {
    throw new Error(
      'vrfFeeFallback() returned 0 on the Saigon vault — misconfigured admin slot 17; ' +
        'run scripts/set-vrf-fee-fallback.ts before any chance-duel e2e.',
    );
  }
  return fallbackFee + (fallbackFee * VRF_FEE_BUFFER_BPS) / 10_000n;
}

/**
 * Queue-path duel creation on Saigon (ADR-0036) — the WORKING creation route
 * since `disableOperatorDuelCreation()` locked the operator path (tx
 * 0x3ee16093, irreversible; odd/tasks/queue-entry-payments.md L10). Mirrors
 * scripts/e2e/duel-saigon.ts, the harness that passes on main.
 */
export async function createDuelFromQueueAsPlayerSaigon(args: {
  p1Pk: Hex;
  p2Pk: Hex;
  p1: Address;
  p2: Address;
  gameType: number;
  tierId: number;
  value?: bigint;
  /** Block anchor for balance-window deltas: max(all deposit blocks). */
  anchorBlock?: bigint;
}): Promise<{ duelId: bigint; txHash: Hex; createdBlock: bigint; preQueueBlock: bigint }> {
  const { vault } = getSaigonAddresses();
  const player1 = buildSaigonWalletClient(args.p1Pk);
  const player2 = buildSaigonWalletClient(args.p2Pk);
  // Block-pinned anchor BEFORE any escrow moves — the queue path escrows in
  // enterQueue (not inside the create tx like the retired operator action).
  // Callers pass anchorBlock (max of their deposit blocks) when they need the
  // window to include every deposit: getBlockNumber() on a load-balanced RPC
  // can lag behind the node that served the deposit receipts (JD r1 fix).
  const preQueueBlock = args.anchorBlock ?? (await saigonPublicClient.getBlockNumber());

  // Both entries must be live for isReadyFor() at createDuelFromQueue.
  // A leftover LIVE entry (from a failed previous run within the TTL) reverts
  // enterQueue with AlreadyQueued — leave first (returns the stake; the
  // never-pausable exit). Expired entries are settled inside enterQueue.
  for (const client of [player1, player2]) {
    const entry = (await saigonPublicClient.readContract({
      address: vault,
      abi: vaultDuelAbi,
      functionName: 'queueEntryOf',
      args: [client.account.address],
    })) as readonly [amount: bigint, expiresAt: bigint, tier: number, gameType: number];
    // leaveQueue is never pausable and settles BOTH live and expired entries
    // (JD r1 M4: comparing against the runner clock races chain time). The
    // only guard needed is "entry exists at all" (NoQueueEntry otherwise).
    if (entry[1] !== 0n) {
      const leaveHash = await client.writeContract({
        address: vault,
        abi: vaultDuelAbi,
        functionName: 'leaveQueue',
      });
      await assertReceiptSuccess(leaveHash, `leaveQueue stale @${client.account.address}`);
    }
  }
  for (const client of [player1, player2]) {
    const joinHash = await client.writeContract({
      address: vault,
      abi: vaultDuelAbi,
      functionName: "enterQueue",
      args: [args.gameType, args.tierId],
    });
    await assertReceiptSuccess(joinHash, `enterQueue @${client.account.address}`);
  }

  // Player 1 creates the duel; the VRF fee travels as msg.value (ADR-0036 D3).
  const value = args.value ?? (await estimateVrfFeeSaigon());
  const txHash = await player1.writeContract({
    address: vault,
    abi: vaultDuelAbi,
    functionName: "createDuelFromQueue",
    args: [args.p1, args.p2, args.gameType, args.tierId],
    value,
  });
  const receipt = await assertReceiptSuccess(
    txHash,
    "createDuelFromQueue(p1, p2, gameType, tierId)",
  );
  const createdBlock = receipt.blockNumber;

  const events = parseEventLogs({
    abi: vaultDuelAbi,
    eventName: "DuelCreated",
    logs: receipt.logs,
  });
  const created = events.find(
    (e) =>
      e.address.toLowerCase() === vault.toLowerCase() &&
      e.args.player1?.toLowerCase() === args.p1.toLowerCase() &&
      e.args.player2?.toLowerCase() === args.p2.toLowerCase(),
  );
  if (!created?.args.duelId) {
    throw new Error("DuelCreated event not found in createDuelFromQueue receipt");
  }
  return { duelId: created.args.duelId, txHash, createdBlock, preQueueBlock };
}


/**
 * Polls Saigon for a `DuelResolved` event matching `duelId`. Returns the event
 * args plus the block where it mined — for downstream block-pinned reads.
 *
 * Timeout 540 s default: Ronin VRF latency is validator-driven and highly
 * variable — ~50 s on healthy runs but observed up to ~8.6 min (engram
 * discovery/sky-mavis-vrf-saigon-outage, forensics on duel 161). The callback
 * mechanism is correct (fee/gasPriceToFulfill/callbackGasLimit all verified);
 * the variance is purely oracle response time, so widen the headroom rather
 * than chase a phantom bug. Chain-helper duels are not worker-managed, so no
 * DuelReaper ceiling applies here (unlike the UI specs, capped under the
 * reaper's emergency window — currently 600 s = emergencyTimeoutBlocks 300 @ 2s;
 * re-derive if the Vault is redeployed with a different value).
 * Caller MUST pass `fromBlock` captured BEFORE `createDuel` so the scan covers
 * the resolution block. Polling cadence 1 s to stay under the public RPC rate
 * limit (~10 req/s).
 */
/**
 * The decoded `DuelResolved` fields this wait loop reads. Naming them keeps the
 * bounded-range helper generic instead of collapsing the caller to `unknown`.
 */
type DuelResolvedSaigonLog = {
  args: {
    duelId?: bigint;
    winner?: Address;
    prize?: bigint;
    fee?: bigint;
    seed?: bigint;
  };
  /** Present for any mined log, which is all this loop ever decodes. */
  blockNumber: bigint | null;
};

export async function waitForDuelResolvedSaigon(
  duelId: bigint,
  fromBlock: bigint,
  timeoutMs = 540_000,
): Promise<{ winner: Address; prize: bigint; fee: bigint; seed: bigint; resolvedBlock: bigint }> {
  const { vault } = getSaigonAddresses();
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    // Bounded scan, and this is the call that was breaking the run: `fromBlock..latest`
    // is what a provider refuses past 200 blocks, while the VRF callback this loop
    // waits for can legally land 300 blocks after creation. Asking directly meant a
    // slow callback looked like a missing event, and the -32602 read like a viem bug.
    const logs = await fetchContractEventsChunks<DuelResolvedSaigonLog>(
      saigonPublicClient,
      { address: vault, abi: vaultDuelAbi, eventName: 'DuelResolved' },
      fromBlock,
      'latest',
    );
    // react-doctor-disable-next-line react-doctor/js-index-maps
    const match = logs.find((l) => l.args.duelId === duelId);
    if (
      match?.args.winner &&
      match.args.prize !== undefined &&
      match.args.fee !== undefined &&
      match.args.seed !== undefined &&
      match.blockNumber !== null
    ) {
      return {
        winner: match.args.winner,
        prize: match.args.prize,
        fee: match.args.fee,
        seed: match.args.seed,
        resolvedBlock: match.blockNumber,
      };
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  throw new Error(
    `DuelResolved for duelId=${duelId} not seen within ${timeoutMs / 1000}s — check Saigon RPC status, VRF coordinator health, or extend timeout`,
  );
}

/**
 * Verifies that the resolved winner is one of the two participants. Saigon VRF
 * seed is decided by Ronin's beacon — we cannot predict the winner. What we
 * CAN assert: winner is one of {p1, p2}. Any other address is a contract bug
 * (mis-routed payout, address corruption).
 *
 * @security Fund-safety guard: a winner outside {p1, p2} means the prize was
 *   routed to a non-participant (payout corruption) — throws to fail the test
 *   loudly rather than let a mis-routed-funds bug pass silently.
 */
export function assertWinnerLegitimate(winner: Address, p1: Address, p2: Address): void {
  const winnerLower = winner.toLowerCase();
  if (winnerLower !== p1.toLowerCase() && winnerLower !== p2.toLowerCase()) {
    throw new Error(
      `Winner ${winner} is neither participant (p1=${p1}, p2=${p2}) — fund-safety violation`,
    );
  }
}
