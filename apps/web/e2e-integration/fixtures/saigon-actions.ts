/**
 * Saigon write actions + invariant assertions for F2-P0 Phase B.
 *
 * Split from `chain-helpers.saigon.ts` to keep each file under the 400-LoC ceiling
 * and to separate concerns: helpers does reads + addresses + chain config, this
 * file does the on-chain mutations (approve/deposit/withdraw/createDuel), the VRF
 * resolution polling loop, and the invariant assertions that close every test.
 *
 * @security The fund-safety invariant (`sum(balances) + escrows + fees ==
 *   USDC.balanceOf(vault)`) is verified after EVERY scenario. CLAUDE.md marks
 *   this as the runtime gate for fund correctness — a regression that double-
 *   debits or skips a safeTransfer must fail here before reaching production.
 */

import {
  type Address,
  createWalletClient,
  formatUnits,
  type Hex,
  http,
  parseEventLogs,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  erc20Abi,
  vaultBalancesAbi,
  vaultDepositAbi,
  vaultDuelAbi,
  vaultWithdrawAbi,
} from './chain-abis';
import {
  getFeeReceiversFromVault,
  getSaigonAddresses,
  SAIGON_CHAIN_DEF,
  SAIGON_RPC_URL,
  saigonPublicClient,
} from './chain-helpers.saigon';

function buildSaigonWalletClient(pk: Hex) {
  const account = privateKeyToAccount(pk);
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
 * misleading error message. Per CLAUDE.md / Silent Failure rules: never let a
 * reverted tx pass as success. Throw here with the tx hash and operation name
 * so the test log points at the real cause.
 */
async function assertReceiptSuccess(hash: Hex, operation: string): Promise<void> {
  const receipt = await saigonPublicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    throw new Error(
      `${operation} REVERTED on-chain (tx ${hash}, block ${receipt.blockNumber}). ` +
        'Run `cast run <tx>` or inspect via Sourcify explorer to decode the revert reason.',
    );
  }
}

/**
 * Executes `approve(vault, amount)` + `deposit(amount)` for the given player on Saigon.
 *
 * Same approve→wait→deposit→wait pipeline as the hardhat variant. Allowance MUST
 * mine before the deposit tx is sent, otherwise the vault reverts with
 * AllowanceExceeded. Awaits both receipts before returning so callers can read
 * updated state immediately. Each tx burns real gas on Saigon — keep tests minimal.
 */
export async function depositAsPlayerSaigon(
  privateKey: Hex,
  amount: bigint,
): Promise<{ approveTx: Hex; depositTx: Hex }> {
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
  await assertReceiptSuccess(depositTx, 'deposit(amount)');

  return { approveTx, depositTx };
}

/**
 * Executes `withdraw(amount)` for the given player on Saigon.
 *
 * `withdraw()` is NEVER paused (CLAUDE.md / AGENTS.md). The invariant verification
 * post-call catches regressions where withdraw double-debits or skips the
 * safeTransfer that hands USDC back to the player.
 */
export async function withdrawAsPlayerSaigon(
  privateKey: Hex,
  amount: bigint,
): Promise<{ withdrawTx: Hex }> {
  const { vault } = getSaigonAddresses();
  const walletClient = buildSaigonWalletClient(privateKey);

  const withdrawTx = await walletClient.writeContract({
    address: vault,
    abi: vaultWithdrawAbi,
    functionName: 'withdraw',
    args: [amount],
  });
  await assertReceiptSuccess(withdrawTx, 'withdraw(amount)');
  return { withdrawTx };
}

// Ronin VRF coordinator (Saigon) — see docs.roninchain.com/developers/tools/vrf.
const VRF_COORDINATOR_SAIGON = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312' as const;
const VRF_CALLBACK_GAS_LIMIT = 500_000n; // matches CryptoDuelsVault constant
const VRF_FEE_BUFFER_BPS = 2000n; // +20% over estimated fee to absorb basefee jitter
const ESTIMATE_FEE_ABI = [
  {
    type: 'function', name: 'estimateRequestRandomFee', stateMutability: 'view',
    inputs: [{ name: '_callbackGasLimit', type: 'uint256' }, { name: '_gasPrice', type: 'uint256' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;
const VRF_OFFSET_ABI = [
  { type: 'function', name: 'vrfGasPriceOffset', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
] as const;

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
    address: vault, abi: VRF_OFFSET_ABI, functionName: 'vrfGasPriceOffset',
  })) as bigint;
  const gasPrice = baseFee + offset;
  const estimate = (await saigonPublicClient.readContract({
    address: VRF_COORDINATOR_SAIGON, abi: ESTIMATE_FEE_ABI,
    functionName: 'estimateRequestRandomFee', args: [VRF_CALLBACK_GAS_LIMIT, gasPrice],
  })) as bigint;
  // A zero estimate means the coordinator is unreachable, mis-addressed (phantom),
  // or rejecting our parameters. Failing here surfaces the root cause instead of
  // the cryptic `execution reverted` that createDuel would throw with value=0.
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
 * the `DuelCreated` event and the tx hash.
 *
 * @param value RON forwarded as VRF fulfillment fee. If omitted, the value is
 *   computed dynamically via `estimateRequestRandomFee` + 20% buffer — this is
 *   the safe default. Pass an explicit value only to test underpayment paths.
 */
export async function createDuelAsOperatorSaigon(args: {
  operatorPk: Hex;
  p1: Address;
  p2: Address;
  gameType: number;
  tierId: number;
  value?: bigint;
}): Promise<{ duelId: bigint; txHash: Hex }> {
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
  await assertReceiptSuccess(txHash, 'createDuel(p1, p2, gameType, tierId)');
  // Receipt was already validated above; re-fetch the full receipt with logs
  // for event parsing. waitForTransactionReceipt is idempotent and cheap on a
  // mined block — Saigon serves it from its log cache.
  const receipt = await saigonPublicClient.waitForTransactionReceipt({ hash: txHash });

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
  return { duelId: created.args.duelId, txHash };
}

/**
 * Polls the Saigon chain for a `DuelResolved` event matching `duelId`. Returns
 * the event args when found, or throws on timeout.
 *
 * **Timeout is 120 s by default** — VRF callback latency on Saigon is real:
 *   - ~30 s typical (Ronin VRF beacon cadence)
 *   - ~60 s under network congestion
 *   - +finality confirmations on the resolve tx
 *
 * Caller MUST pass `fromBlock` captured BEFORE `createDuel` so the scan covers
 * the resolution block. Polling cadence is 1 s (vs 250 ms local) to stay under
 * the public RPC rate limit (~10 req/s) while a test runs.
 */
export async function waitForDuelResolvedSaigon(
  duelId: bigint,
  fromBlock: bigint,
  timeoutMs = 120_000,
): Promise<{ winner: Address; prize: bigint; fee: bigint; seed: bigint }> {
  const { vault } = getSaigonAddresses();
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const logs = await saigonPublicClient.getContractEvents({
      address: vault,
      abi: vaultDuelAbi,
      eventName: 'DuelResolved',
      fromBlock,
      toBlock: 'latest',
    });
    // react-doctor-disable-next-line react-doctor/js-index-maps
    const match = logs.find((l) => l.args.duelId === duelId);
    if (
      match?.args.winner &&
      match.args.prize !== undefined &&
      match.args.fee !== undefined &&
      match.args.seed !== undefined
    ) {
      return {
        winner: match.args.winner,
        prize: match.args.prize,
        fee: match.args.fee,
        seed: match.args.seed,
      };
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  throw new Error(
    `DuelResolved for duelId=${duelId} not seen within ${timeoutMs / 1000}s — check Saigon RPC status, VRF coordinator health, or extend timeout`,
  );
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
 * Outcome-independent assertion that a duel resolution produced a legitimate winner.
 *
 * Saigon VRF seed is decided by Ronin's beacon — we cannot predict the winner.
 * What we CAN assert: winner is one of the two participants. Any other address
 * in `winner` is a contract bug (mis-routed payout, address corruption).
 */
export function assertWinnerLegitimate(winner: Address, p1: Address, p2: Address): void {
  const winnerLower = winner.toLowerCase();
  if (winnerLower !== p1.toLowerCase() && winnerLower !== p2.toLowerCase()) {
    throw new Error(
      `Winner ${winner} is neither participant (p1=${p1}, p2=${p2}) — fund-safety violation`,
    );
  }
}
