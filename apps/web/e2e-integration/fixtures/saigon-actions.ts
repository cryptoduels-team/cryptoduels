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
  await saigonPublicClient.waitForTransactionReceipt({ hash: approveTx });

  const depositTx = await walletClient.writeContract({
    address: vault,
    abi: vaultDepositAbi,
    functionName: 'deposit',
    args: [amount],
  });
  await saigonPublicClient.waitForTransactionReceipt({ hash: depositTx });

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
  await saigonPublicClient.waitForTransactionReceipt({ hash: withdrawTx });
  return { withdrawTx };
}

/**
 * Operator creates a duel between p1 and p2 on Saigon. Returns the duelId from
 * the `DuelCreated` event and the tx hash.
 *
 * @param value RON forwarded to the VRF coordinator as callback gas. Default
 *   0.01 RON (10^16 wei) covers `block.basefee * 2 + 20 gwei` priority floor on
 *   Saigon post-OP-Stack hardfork with margin.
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

  const txHash = await walletClient.writeContract({
    address: vault,
    abi: vaultDuelAbi,
    functionName: 'createDuel',
    args: [args.p1, args.p2, args.gameType, args.tierId],
    value: args.value ?? 10_000_000_000_000_000n,
  });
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
 * The fund-safety invariant on Saigon. CLAUDE.md:
 *   sum(balances) + sum(escrows) + sum(fees) == USDC.balanceOf(vault)
 *
 * Outcome-independent — does not depend on which player won, only that the
 * books balance. Accumulated fees are USDC held by the vault that no player
 * can withdraw — included on the LHS so the equation balances against the
 * raw USDC balance of the contract.
 *
 * @limitation `feeReceiverOps` is mutable (callable by DEFAULT_ADMIN_ROLE via
 *   `setFeeReceiverOps`). If the ops receiver rotates mid-session OR has rotated
 *   before the test run, the OLD receiver still holds USDC in
 *   `accumulatedFees[old_ops]` that this assertion does not query — leading to
 *   an undercount of the LHS and a vacuously-passing invariant. Phase B does
 *   not exercise `setFeeReceiverOps`, and the test fixture is single-worker, so
 *   no in-session rotation can race the asserts. If you ever exercise rotation,
 *   pass the full historical receiver set via the `feeReceivers` arg (read
 *   `FeeReceiverOpsUpdated` events from block 0 to derive it). RON and Treasury
 *   are immutable (per `initialize`) so this caveat applies only to ops.
 *
 * @param players addresses participating in the test scenario
 * @param feeReceivers optional — defaults to reading from the Vault. Pass
 *   explicit addresses only when the test asserts behavior of a specific
 *   fee wallet set OR when historical ops receivers must be included.
 */
export async function assertVaultInvariantSaigon(
  players: readonly Address[],
  feeReceivers?: readonly Address[],
): Promise<void> {
  const { vault, usdc } = getSaigonAddresses();
  const receivers = feeReceivers ?? (await getFeeReceiversFromVault());

  // Pin all reads to a single blockNumber. Saigon RPC is load-balanced and
  // block time ~150 ms; without pinning, reads in this Promise.all could
  // resolve at different heights and a tx landing mid-batch would either
  // spuriously fail the invariant OR spuriously pass it (different slice
  // of state, masking a real regression). Adding one extra eth_call to
  // snapshot the block height is cheap insurance for a fund-safety gate.
  const blockNumber = await saigonPublicClient.getBlockNumber();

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
  const sumPlayers = playerBalances.reduce((acc, b) => acc + b, 0n);
  const sumFees = feeBalances.reduce((acc, b) => acc + b, 0n);
  const lhs = sumPlayers + totalEscrow + sumFees;

  if (lhs !== vaultUsdcBalance) {
    const diff = vaultUsdcBalance - lhs;
    throw new Error(
      `INVARIANT BROKEN on Saigon: sum(balances) + sum(escrows) + sum(fees) = ${formatUnits(lhs, 6)} ` +
        `!= USDC.balanceOf(vault) = ${formatUnits(vaultUsdcBalance, 6)} ` +
        `(diff: ${formatUnits(diff, 6)} USDC)`,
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
