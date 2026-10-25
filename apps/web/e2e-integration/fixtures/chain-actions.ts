/**
 * Chain action helpers for F2-P0 integration tests.
 *
 * Mutating on-chain operations signed by a player or operator key. Pure
 * read primitives + the fund-safety invariant live in `chain-helpers.ts`;
 * this module imports them when needed (e.g. address resolution) but the
 * boundary is enforced: actions write, helpers read.
 *
 * Bypasses the UI deliberately so the lifecycle tests verify on-chain
 * effect, not the Next 16 + wagmi 2 + StrictMode connect cycle (tracked
 * separately by engram-#1099 / RED-1).
 *
 * @security `withdraw()` is NEVER paused (AGENTS.md / AGENTS.md). The
 *   `assertVaultInvariant` call at the close of every lifecycle test is
 *   the runtime gate; this module's role is to apply the mutating
 *   sequences the invariant runs against.
 */

import { type Address, createWalletClient, type Hex, http, keccak256, parseEventLogs } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { fetchContractEventsChunks } from '@cryptoduels/shared/lib/rpc-log-range';
import { VRF_BOT_SALT } from '../../../../scripts/e2e-integration/lib/vrf-constants';
import {
  erc20Abi,
  mockVrfAbi,
  vaultDepositAbi,
  vaultDuelAbi,
  vaultSkillAbi,
  vaultWithdrawAbi,
} from './chain-abis';
import { getAddresses, publicClient } from './chain-helpers';

/**
 * Decoded log shapes this module reads while waiting for a duel to settle.
 *
 * viem supplies the values; naming them here is what lets the bounded-range helper
 * stay generic instead of collapsing every caller to `unknown`. Only the fields the
 * wait loops actually touch are declared.
 */
type DuelResolvedEventLog = {
  args: {
    duelId?: bigint;
    winner?: Address;
    prize?: bigint;
    fee?: bigint;
    seed?: bigint;
  };
};

/** The pair of skill events, which share the `duelId`/`winner`/`prize`/`fee` reads. */
type SkillDuelEventLog = {
  args: {
    duelId?: bigint;
    winner?: Address;
    prize?: bigint;
    fee?: bigint;
  };
};

const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? 'http://127.0.0.1:8545';

const hardhatLocal = {
  id: 31337,
  name: 'Hardhat Local',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
} as const;

/**
 * Executes the on-chain `approve(vault, amount)` + `deposit(amount)` sequence
 * for the given player, signed with their hardhat private key.
 *
 * Awaits BOTH receipts before returning, so callers can read updated state
 * immediately. Returns the two transaction hashes for downstream assertions
 * (e.g. `expect(approveTx).toMatch(/^0x[0-9a-fA-F]{64}$/)`).
 */
export async function depositAsPlayer(
  privateKey: Hex,
  amount: bigint,
): Promise<{ approveTx: Hex; depositTx: Hex }> {
  const { vault, usdc } = getAddresses();
  const account = privateKeyToAccount(privateKey);
  const walletClient = createWalletClient({
    account,
    chain: hardhatLocal,
    transport: http(RPC_URL),
  });

  // The 4 awaits below are NOT independent — they form the canonical
  // approve→wait→deposit→wait pipeline on an ERC-20 + vault contract:
  //   1. write approve tx        → returns hash
  //   2. wait for receipt        → depends on (1), the allowance must be MINED
  //                                before the deposit, otherwise the vault
  //                                rejects with AllowanceExceeded.
  //   3. write deposit tx        → depends on (2), needs the live allowance.
  //   4. wait for receipt        → depends on (3) for the hash to wait on.
  // react-doctor sees four sequential awaits without lexical data flow but the
  // chain-state dependency is implicit. Parallelising breaks the contract.
  // react-doctor-disable-next-line react-doctor/async-parallel
  const approveTx = await walletClient.writeContract({
    address: usdc,
    abi: erc20Abi,
    functionName: 'approve',
    args: [vault, amount],
  });
  await publicClient.waitForTransactionReceipt({ hash: approveTx });

  const depositTx = await walletClient.writeContract({
    address: vault,
    abi: vaultDepositAbi,
    functionName: 'deposit',
    args: [amount],
  });
  await publicClient.waitForTransactionReceipt({ hash: depositTx });

  return { approveTx, depositTx };
}

/**
 * Executes the on-chain `withdraw(amount)` for the given player. Mirrors
 * `depositAsPlayer` — bypasses the UI deliberately so RED-5 verifies the
 * on-chain effect (balance debit, USDC transferOut, fund-safety invariant)
 * independent of the wagmi/Next 16 UI cycle tracked in engram-#1099.
 *
 * @security `withdraw()` is NEVER paused (AGENTS.md / AGENTS.md). Tests that
 * exercise this path are the runtime proof that the contract honours that
 * contract — invariant verification at the close is what catches a regression
 * where withdraw silently double-debits or skips the safeTransfer.
 */
export async function withdrawAsPlayer(
  privateKey: Hex,
  amount: bigint,
): Promise<{ withdrawTx: Hex }> {
  const { vault } = getAddresses();
  const account = privateKeyToAccount(privateKey);
  const walletClient = createWalletClient({
    account,
    chain: hardhatLocal,
    transport: http(RPC_URL),
  });

  // Two awaits in sequence: write the withdraw tx, then wait for the receipt
  // before returning. Callers expect the on-chain state to be observable
  // immediately after the call resolves, which requires the mined receipt.
  // react-doctor-disable-next-line react-doctor/async-parallel
  const withdrawTx = await walletClient.writeContract({
    address: vault,
    abi: vaultWithdrawAbi,
    functionName: 'withdraw',
    args: [amount],
  });
  await publicClient.waitForTransactionReceipt({ hash: withdrawTx });
  return { withdrawTx };
}

/**
 * Creates a duel between p1 and p2 signed by the operator wallet.
 * Returns the duelId emitted by `DuelCreated` and the tx hash.
 *
 * @param gameType 0=CoinFlip, 1=Dice, 2=HigherLower (per packages/shared games)
 * @param tierId   Active tier ID (deploy-stack configures tier 1 by default)
 *
 * @design Bypasses the worker's matchmaking layer to keep RED-4 deterministic.
 *   Worker matchmaking is covered by 1006/1006 unit tests; F2-P0 RED-4 verifies
 *   the on-chain side: VRF wiring, resolver outcome, prize/fee distribution,
 *   and the fund-safety invariant after a fully-resolved duel.
 *
 * @security `msg.value` covers the VRF callback gas. We send 0.01 ETH, well
 *   above the contract's `block.basefee * 2 + 20 gwei` requirement on hardhat.
 */
export async function createDuelAsOperator(args: {
  p1: Address;
  p2: Address;
  gameType: number;
  tierId: number;
}): Promise<{ duelId: bigint; txHash: Hex }> {
  const { vault } = getAddresses();
  const operatorPk = process.env.OPERATOR_PRIVATE_KEY as Hex | undefined;
  if (!operatorPk) {
    throw new Error('OPERATOR_PRIVATE_KEY missing — globalSetup must export it');
  }
  const account = privateKeyToAccount(operatorPk);
  const walletClient = createWalletClient({
    account,
    chain: hardhatLocal,
    transport: http(RPC_URL),
  });

  const txHash = await walletClient.writeContract({
    address: vault,
    abi: vaultDuelAbi,
    functionName: 'createDuel',
    args: [args.p1, args.p2, args.gameType, args.tierId],
    value: 10_000_000_000_000_000n, // 0.01 ETH for VRF callback gas
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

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
 * Manually fulfills the VRF request for a duel from the test, bypassing the
 * VRF bot sidecar. Uses the operator key (which has access to MockVRFCoordinator
 * since the mock has no access control).
 *
 * Same deterministic seed formula as the bot: `keccak256(reqHash || SALT)`.
 * The salt is shared via `scripts/e2e-integration/lib/vrf-constants.ts`
 * so the bot and the fixture cannot drift out of sync.
 * Idempotent across retries — same input → same seed → same outcome.
 */
export async function fulfillVrfForDuel(duelId: bigint): Promise<{ seed: bigint; txHash: Hex }> {
  const { vault, vrf } = getAddresses();
  const operatorPk = process.env.OPERATOR_PRIVATE_KEY as Hex | undefined;
  if (!operatorPk) {
    throw new Error('OPERATOR_PRIVATE_KEY missing — globalSetup must export it');
  }

  // Read the VRF request hash from the duel struct.
  // viem v2 infers the return of `readContract` against a struct-returning
  // public-mapping getter as a heterogeneous tuple. We destructure into the
  // single field we need (`vrfRequestHash` at index 7 per Solidity field
  // order) instead of casting the whole tuple. The `unknown[]` step keeps
  // strict-mode happy without lying about the shape.
  const duelTuple = (await publicClient.readContract({
    address: vault,
    abi: vaultDuelAbi,
    functionName: 'duels',
    args: [duelId],
  })) as readonly unknown[];
  const reqHash = duelTuple[7] as Hex;
  if (reqHash === '0x0000000000000000000000000000000000000000000000000000000000000000') {
    throw new Error(`Duel ${duelId} has no VRF request (skill game?)`);
  }

  // Deterministic seed — same formula as scripts/e2e-integration/vrf-bot.ts.
  const combined = (reqHash + VRF_BOT_SALT.slice(2)) as Hex;
  const seed = BigInt(keccak256(combined));

  const account = privateKeyToAccount(operatorPk);
  const walletClient = createWalletClient({
    account,
    chain: hardhatLocal,
    transport: http(RPC_URL),
  });
  const txHash = await walletClient.writeContract({
    address: vrf,
    abi: mockVrfAbi,
    functionName: 'fulfillRandomSeed',
    args: [vault, reqHash, seed],
  });
  await publicClient.waitForTransactionReceipt({ hash: txHash });
  return { seed, txHash };
}

/**
 * Polls the chain for a `DuelResolved` event matching the given duelId.
 * Returns the event args when found, or throws on timeout.
 *
 * @param fromBlock Block number to start scanning from. Pass the block of the
 *   `createDuel` tx (or earlier) — otherwise the event may already have been
 *   emitted by the time this function runs and the scan misses it.
 */
export async function waitForDuelResolved(
  duelId: bigint,
  fromBlock: bigint,
  timeoutMs = 15_000,
): Promise<{ winner: Address; prize: bigint; fee: bigint; seed: bigint }> {
  const { vault } = getAddresses();
  const deadline = Date.now() + timeoutMs;

  // Polling loop: each iteration scans the chain for the resolution event and
  // bails out as soon as a matching log appears. Parallelising every poll
  // up-front defeats the point — we want one query, one short sleep, repeat
  // until the event arrives or the deadline expires.
  while (Date.now() < deadline) {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    // Bounded scan: `fromBlock..latest` is what a provider refuses past 200 blocks,
    // and this loop waits on a resolution that can legitimately arrive 300 blocks
    // after creation. Going direct meant a slow VRF callback was invisible to the
    // test — the same limit that broke the browser flow, in our own harness.
    const logs = await fetchContractEventsChunks<DuelResolvedEventLog>(
      publicClient,
      { address: vault, abi: vaultDuelAbi, eventName: 'DuelResolved' },
      fromBlock,
      'latest',
    );
    // Each poll iteration fetches a small `logs` array (typically 1-3 entries)
    // from the chain. `js-index-maps` flags this as O(n*m), but here `m` (the
    // inner array per iteration) is bounded by the time slice between polls,
    // and `n` is the bounded retry count. Building a Map per iteration would
    // cost O(m) construction for a single O(m) lookup — net loss.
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
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`DuelResolved for duelId=${duelId} not seen within ${timeoutMs}ms`);
}

/**
 * Polls the chain for a `SkillDuelResolved` or `SkillDuelDraw` event matching
 * the given duelId. Returns when found, or throws on timeout.
 *
 * Mirrors `waitForDuelResolved` but for skill games, which emit
 * `SkillDuelResolved(duelId, winner, replayHash, gameType, prize, fee)` or
 * `SkillDuelDraw(duelId, replayHash, gameType)` instead of `DuelResolved`.
 *
 * The `draw` property is true when the duel ended in a draw. In that case
 * `winner` is `null` and `prize`/`fee` are `0n`.
 *
 * @param fromBlock Block number to start scanning from. Pass the block of the
 *   `createDuel` tx (or earlier) to guarantee the event is not missed.
 */
export async function waitForSkillDuelResolved(
  duelId: bigint,
  fromBlock: bigint,
  timeoutMs = 30_000,
): Promise<
  | { draw: false; winner: Address; prize: bigint; fee: bigint }
  | { draw: true; winner: null; prize: bigint; fee: bigint }
> {
  const { vault } = getAddresses();
  const deadline = Date.now() + timeoutMs;

  // Polling loop: each iteration scans SkillDuelResolved AND SkillDuelDraw for
  // this duelId. Short-circuits as soon as either event appears. Parallelising
  // the two scans per tick is safe — neither depends on the other's result.
  while (Date.now() < deadline) {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const [resolved, draws] = await Promise.all([
      fetchContractEventsChunks<SkillDuelEventLog>(
        publicClient,
        { address: vault, abi: vaultSkillAbi, eventName: 'SkillDuelResolved' },
        fromBlock,
        'latest',
      ),
      fetchContractEventsChunks<SkillDuelEventLog>(
        publicClient,
        { address: vault, abi: vaultSkillAbi, eventName: 'SkillDuelDraw' },
        fromBlock,
        'latest',
      ),
    ]);

    // react-doctor-disable-next-line react-doctor/js-index-maps
    const matchResolved = resolved.find((l) => l.args.duelId === duelId);
    if (
      matchResolved?.args.winner &&
      matchResolved.args.prize !== undefined &&
      matchResolved.args.fee !== undefined
    ) {
      return {
        draw: false,
        winner: matchResolved.args.winner,
        prize: matchResolved.args.prize,
        fee: matchResolved.args.fee,
      };
    }

    // react-doctor-disable-next-line react-doctor/js-index-maps
    const matchDraw = draws.find((l) => l.args.duelId === duelId);
    if (matchDraw) {
      return { draw: true, winner: null, prize: 0n, fee: 0n };
    }

    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`SkillDuelResolved/Draw for duelId=${duelId} not seen within ${timeoutMs}ms`);
}
