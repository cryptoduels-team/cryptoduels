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

import { type Address, createPublicClient, formatUnits, http } from 'viem';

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
