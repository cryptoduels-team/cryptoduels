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

const erc20Abi = [
  {
    inputs: [{ name: 'account', type: 'address' }],
    name: 'balanceOf',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    name: 'approve',
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

const vaultDepositAbi = [
  {
    inputs: [{ name: 'amount', type: 'uint256' }],
    name: 'deposit',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

const vaultDuelAbi = [
  {
    inputs: [
      { name: 'p1', type: 'address' },
      { name: 'p2', type: 'address' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tierId', type: 'uint8' },
    ],
    name: 'createDuel',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'uint256' }],
    name: 'duels',
    outputs: [
      { name: 'player1', type: 'address' },
      { name: 'player2', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tier', type: 'uint8' },
      { name: 'status', type: 'uint8' },
      { name: 'createdBlock', type: 'uint256' },
      { name: 'vrfRequestHash', type: 'bytes32' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    // Signature must match the contract exactly — order matters for the
    // event topic hash, otherwise getContractEvents finds no matches.
    // CryptoDuelsVault.sol:
    //   event DuelResolved(uint256 indexed duelId, address indexed winner,
    //                       uint256 seed, uint8 gameType, uint256 prize, uint256 fee);
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: true, name: 'winner', type: 'address' },
      { indexed: false, name: 'seed', type: 'uint256' },
      { indexed: false, name: 'gameType', type: 'uint8' },
      { indexed: false, name: 'prize', type: 'uint256' },
      { indexed: false, name: 'fee', type: 'uint256' },
    ],
    name: 'DuelResolved',
    type: 'event',
  },
  {
    // Contract signature uses `player1`/`player2` (not `p1`/`p2`).
    // viem's parseEventLogs surfaces args by their declared name.
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: true, name: 'player1', type: 'address' },
      { indexed: true, name: 'player2', type: 'address' },
      { indexed: false, name: 'gameType', type: 'uint8' },
      { indexed: false, name: 'tier', type: 'uint8' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
    name: 'DuelCreated',
    type: 'event',
  },
] as const;

const vaultAbi = [
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'balances',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'totalEscrow',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'accumulatedFees',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

export async function getVaultBalance(player: Address): Promise<bigint> {
  const { vault } = getAddresses();
  return publicClient.readContract({
    address: vault,
    abi: vaultAbi,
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
 * Returns the deposit tx receipt block number for sequencing assertions.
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
 * Idempotent across retries — same input → same seed → same outcome.
 */
const VRF_BOT_SALT: Hex =
  '0xcd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00';

const mockVrfAbi = [
  {
    inputs: [
      { name: 'consumer', type: 'address' },
      { name: 'reqHash', type: 'bytes32' },
      { name: 'randomSeed', type: 'uint256' },
    ],
    name: 'fulfillRandomSeed',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

export async function fulfillVrfForDuel(duelId: bigint): Promise<{ seed: bigint; txHash: Hex }> {
  const { vault, vrf } = getAddresses();
  const operatorPk = process.env.OPERATOR_PRIVATE_KEY as Hex | undefined;
  if (!operatorPk) {
    throw new Error('OPERATOR_PRIVATE_KEY missing — globalSetup must export it');
  }

  // Read the VRF request hash from the duel struct.
  const duel = (await publicClient.readContract({
    address: vault,
    abi: vaultDuelAbi,
    functionName: 'duels',
    args: [duelId],
  })) as readonly [Address, Address, bigint, number, number, number, bigint, Hex];
  const reqHash = duel[7];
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

  while (Date.now() < deadline) {
    const logs = await publicClient.getContractEvents({
      address: vault,
      abi: vaultDuelAbi,
      eventName: 'DuelResolved',
      fromBlock,
      toBlock: 'latest',
    });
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
      abi: vaultAbi,
      functionName: 'totalEscrow',
    }),
    ...players.map((p) =>
      publicClient.readContract({
        address: vault,
        abi: vaultAbi,
        functionName: 'balances',
        args: [p],
      }),
    ),
    ...feeReceivers.map((f) =>
      publicClient.readContract({
        address: vault,
        abi: vaultAbi,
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
