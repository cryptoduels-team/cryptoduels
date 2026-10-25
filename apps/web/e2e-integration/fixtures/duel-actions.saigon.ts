/**
 * Duel-lifecycle actions for Saigon E2E tests — extracted from saigon-actions.ts
 * to keep that file under the 400-LoC ceiling. This module owns:
 *   - VRF fee estimation (against the canonical Ronin coordinator)
 *   - createDuel as operator (with block-pinned receipt)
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

// Ronin VRF coordinator (Saigon) — docs.roninchain.com/developers/tools/vrf.
const VRF_COORDINATOR_SAIGON = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312' as const;
const VRF_CALLBACK_GAS_LIMIT = 500_000n; // matches CryptoDuelsVault constant
const VRF_FEE_BUFFER_BPS = 2000n; // +20% over estimated fee to absorb basefee jitter
const ESTIMATE_FEE_ABI = [
  {
    type: 'function',
    name: 'estimateRequestRandomFee',
    stateMutability: 'view',
    inputs: [
      { name: '_callbackGasLimit', type: 'uint256' },
      { name: '_gasPrice', type: 'uint256' },
    ],
    outputs: [{ type: 'uint256' }],
  },
] as const;
const VRF_OFFSET_ABI = [
  {
    type: 'function',
    name: 'vrfGasPriceOffset',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

function buildSaigonWalletClient(pk: Hex) {
  // Same nonceManager rationale as saigon-actions.ts: the operator signs
  // createDuel txs that accumulate across specs on the load-balanced RPC, so it
  // is exposed to the same stale-nonce flake. Keep all Saigon wallet clients
  // symmetric — viem keys the manager by (address, chainId), so the operator
  // and players are tracked independently.
  return createWalletClient({
    account: privateKeyToAccount(pk, { nonceManager }),
    chain: SAIGON_CHAIN_DEF,
    transport: http(SAIGON_RPC_URL),
  });
}

async function assertReceiptSuccess(hash: Hex, operation: string): Promise<TransactionReceipt> {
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
 * Compute the exact `msg.value` required for a chance-game `createDuel` on Saigon.
 *
 * Calls `VRFCoordinator.estimateRequestRandomFee(callbackGasLimit, gasPrice)` and
 * adds a +20% buffer to absorb basefee variation between estimate and tx
 * inclusion. Without this, the coordinator silently drops the request (callback
 * never fires) because the value cannot cover `gasPrice * (callback + 500_000)`
 * plus the 0.01 USD service charge — Ronin VRF docs.
 *
 * The previous hardcoded values (0.01 RON, 0.05 RON) were 15× and 3× short
 * respectively at offset=30 gwei: real estimate ≈ 0.15 RON. See engram
 * `discovery/sky-mavis-vrf-saigon-outage` for the diagnosis history.
 */
async function estimateVrfFeeSaigon(): Promise<bigint> {
  const vault = getSaigonAddresses().vault;
  const head = await saigonPublicClient.getBlock();
  const baseFee = head.baseFeePerGas ?? 0n;
  const offset = (await saigonPublicClient.readContract({
    address: vault,
    abi: VRF_OFFSET_ABI,
    functionName: 'vrfGasPriceOffset',
  })) as bigint;
  const gasPrice = baseFee + offset;
  const estimate = (await saigonPublicClient.readContract({
    address: VRF_COORDINATOR_SAIGON,
    abi: ESTIMATE_FEE_ABI,
    functionName: 'estimateRequestRandomFee',
    args: [VRF_CALLBACK_GAS_LIMIT, gasPrice],
  })) as bigint;
  if (estimate === 0n) {
    throw new Error(
      `estimateRequestRandomFee returned 0 for coordinator ${VRF_COORDINATOR_SAIGON} ` +
        `(gasPrice=${gasPrice} wei). Coordinator may be broken, replaced, or not monitored ` +
        `by the Sky Mavis VRF oracle backend. Verify against docs.roninchain.com/developers/tools/vrf.`,
    );
  }
  return estimate + (estimate * VRF_FEE_BUFFER_BPS) / 10_000n;
}

/**
 * Operator creates a duel between p1 and p2 on Saigon. Returns the duelId from
 * the `DuelCreated` event, the tx hash, and the block where the tx mined.
 *
 * @param value RON forwarded as VRF fulfillment fee. If omitted, the value is
 *   computed dynamically via `estimateRequestRandomFee` + 20% buffer — this is
 *   the safe default. Pass an explicit value only to test underpayment paths.
 * @security Operator-only action that escrows both players' USDC (OPERATOR_ROLE
 *   on-chain). Test-harness usage only — signs with the env operator key. The
 *   receipt status is asserted (`assertReceiptSuccess`) so a reverted createDuel
 *   surfaces loudly rather than proceeding against a non-existent duel.
 */
export async function createDuelAsOperatorSaigon(args: {
  operatorPk: Hex;
  p1: Address;
  p2: Address;
  gameType: number;
  tierId: number;
  value?: bigint;
}): Promise<{ duelId: bigint; txHash: Hex; createdBlock: bigint }> {
  const { vault } = getSaigonAddresses();
  const walletClient = buildSaigonWalletClient(args.operatorPk);
  const value = args.value ?? (await estimateVrfFeeSaigon());

  const txHash = await walletClient.writeContract({
    address: vault,
    abi: vaultDuelAbi,
    functionName: 'createDuel',
    args: [args.p1, args.p2, args.gameType, args.tierId],
    value,
  });
  // Single receipt wait: assertReceiptSuccess already awaited it for status,
  // so reuse the same receipt for the block number AND the event logs below
  // (no redundant second waitForTransactionReceipt round-trip).
  const receipt = await assertReceiptSuccess(txHash, 'createDuel(p1, p2, gameType, tierId)');
  const createdBlock = receipt.blockNumber;

  const events = parseEventLogs({
    abi: vaultDuelAbi,
    eventName: 'DuelCreated',
    logs: receipt.logs,
  });
  const created = events.find(
    (e) =>
      e.address.toLowerCase() === vault.toLowerCase() &&
      e.args.player1?.toLowerCase() === args.p1.toLowerCase() &&
      e.args.player2?.toLowerCase() === args.p2.toLowerCase(),
  );
  if (!created?.args.duelId) {
    throw new Error('DuelCreated event not found in createDuel receipt');
  }
  return { duelId: created.args.duelId, txHash, createdBlock };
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
