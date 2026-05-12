/**
 * Chain helpers for F2-P0 integration tests.
 *
 * All reads go through a viem `publicClient` pointing at the local hardhat
 * node started by globalSetup. Addresses come from `.env.integration` (also
 * written by globalSetup).
 *
 * @security The invariant verified at the close of every lifecycle test is
 *   `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`. CLAUDE.md marks
 *   this as the runtime verification of fund safety.
 */

import {
  type Address,
  createPublicClient,
  createWalletClient,
  formatUnits,
  type Hex,
  http,
  keccak256,
  parseEventLogs,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { VRF_BOT_SALT } from '../../../../scripts/e2e-integration/lib/vrf-constants';
import {
  erc20Abi,
  mockVrfAbi,
  vaultBalancesAbi,
  vaultDepositAbi,
  vaultDuelAbi,
  vaultWithdrawAbi,
} from './chain-abis';

const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? 'http://localhost:8545';

const hardhatLocal = {
  id: 31337,
  name: 'Hardhat Local',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
} as const;

export const publicClient = createPublicClient({
  chain: hardhatLocal,
  transport: http(RPC_URL),
});

export function getAddresses(): { vault: Address; usdc: Address; vrf: Address; resolver: Address } {
  const required = ['VAULT_ADDRESS', 'USDC_ADDRESS', 'VRF_ADDRESS', 'RESOLVER_ADDRESS'];
  for (const name of required) {
    if (!process.env[name]) {
      throw new Error(
        `Missing ${name} — globalSetup must write .env.integration before tests run`,
      );
    }
  }
  return {
    vault: process.env.VAULT_ADDRESS as Address,
    usdc: process.env.USDC_ADDRESS as Address,
    vrf: process.env.VRF_ADDRESS as Address,
    resolver: process.env.RESOLVER_ADDRESS as Address,
  };
}

/**
 * Returns the three fee receiver addresses written by globalSetup. Throws
 * fail-loud if any is missing — silently filtering them out would weaken
 * the fund-safety invariant by excluding fee balances from the LHS of
 * `sum(balances) + escrows + fees == USDC.balanceOf(vault)`. A duel that
 * routes fees to a missing-but-real address would pass an invariant that
 * doesn't account for them.
 */
export function getFeeReceivers(): readonly Address[] {
  const keys = ['FEE_RON_ADDRESS', 'FEE_TREASURY_ADDRESS', 'FEE_OPS_ADDRESS'] as const;
  const out: Address[] = [];
  for (const key of keys) {
    const value = process.env[key];
    if (!value) {
      throw new Error(
        `Missing ${key} — globalSetup must export it before tests assert vault invariant`,
      );
    }
    out.push(value as Address);
  }
  return out;
}


export async function getVaultBalance(player: Address): Promise<bigint> {
  const { vault } = getAddresses();
  return publicClient.readContract({
    address: vault,
    abi: vaultBalancesAbi,
    functionName: 'balances',
    args: [player],
  });
}

export async function getUsdcBalance(account: Address): Promise<bigint> {
  const { usdc } = getAddresses();
  return publicClient.readContract({
    address: usdc,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account],
  });
}

/**
 * Executes the on-chain `approve(vault, amount)` + `deposit(amount)` sequence
 * for the given player, signed with their hardhat private key.
 *
 * Bypasses the UI deliberately (RED-2/3/4 verify on-chain effect, not the
 * Next 16 + wagmi 2 + StrictMode connect cycle which has its own bug surface
 * tracked separately). RED-1 covers the UI connect flow.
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
 * @security `withdraw()` is NEVER paused (CLAUDE.md / AGENTS.md). Tests that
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
    const logs = await publicClient.getContractEvents({
      address: vault,
      abi: vaultDuelAbi,
      eventName: 'DuelResolved',
      fromBlock,
      toBlock: 'latest',
    });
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
 * The fund-safety invariant. CLAUDE.md:
 *   sum(balances) + sum(escrows) == USDC.balanceOf(contract)
 *
 * For F2-P0 we verify the invariant against the players involved in the
 * scenario plus the global escrow pool. Accumulated fees are USDC held by
 * the vault that no player can claim — included on the LHS so the equation
 * balances against the raw USDC balance of the contract.
 *
 * @param players addresses participating in the test
 * @param feeReceivers fee wallets (RON, treasury, ops)
 */
export async function assertVaultInvariant(
  players: readonly Address[],
  feeReceivers: readonly Address[],
): Promise<void> {
  const { vault, usdc } = getAddresses();

  const [vaultUsdcBalance, totalEscrow, ...rest] = await Promise.all([
    publicClient.readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [vault],
    }),
    publicClient.readContract({
      address: vault,
      abi: vaultBalancesAbi,
      functionName: 'totalEscrow',
    }),
    ...players.map((p) =>
      publicClient.readContract({
        address: vault,
        abi: vaultBalancesAbi,
        functionName: 'balances',
        args: [p],
      }),
    ),
    ...feeReceivers.map((f) =>
      publicClient.readContract({
        address: vault,
        abi: vaultBalancesAbi,
        functionName: 'accumulatedFees',
        args: [f],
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
      `INVARIANT BROKEN: sum(balances) + sum(escrows) + sum(fees) = ${formatUnits(lhs, 6)} ` +
        `!= USDC.balanceOf(vault) = ${formatUnits(vaultUsdcBalance, 6)} ` +
        `(diff: ${formatUnits(diff, 6)} USDC)`,
    );
  }
}
