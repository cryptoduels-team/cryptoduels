/**
 * Chain helpers (reads + chain config) for F2-P0 Saigon variant.
 *
 * Pairs with `saigon-actions.ts` which holds the writes + invariants. The split
 * keeps each file under the 400-LoC ceiling and separates concerns: reads are
 * idempotent and cheap, writes mutate chain state and require careful sequencing.
 *
 * Key differences vs the hardhat variant:
 *   - NO multicall3 on `saigonChain` (Saigon's post-OP-Stack canonical Multicall3
 *     is not deployed at the standard address — mirrors `apps/web/src/lib/wagmi.ts`).
 *   - Fee receivers come from the deployed Vault contract (public getters), NOT
 *     from env vars — env is not authoritative for Saigon; the contract is.
 *
 * @scope Phase B — adds fee receiver reading + USDC balance reads + Vault balance
 *   reads + the chain config exports needed by saigon-actions.ts.
 */

import { type Address, createPublicClient, http, type PublicClient } from 'viem';
import { erc20Abi, vaultBalancesAbi } from './chain-abis';

export const SAIGON_RPC_URL =
  process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const SAIGON_CHAIN_ID = 202601;

/**
 * Saigon chain definition WITHOUT multicall3.
 *
 * After Ronin's OP Stack migration (Feb 2026, block 55,577,490), Saigon's
 * standard Multicall3 contract is not deployed at the canonical address.
 * Wagmi/viem default to multicall for batched reads; without this override,
 * every batched `readContract` fails. Exported so saigon-actions.ts can build
 * wallet clients against the same chain definition (avoids the alternative
 * "two chain consts can drift" failure mode).
 */
export const SAIGON_CHAIN_DEF = {
  id: SAIGON_CHAIN_ID,
  name: 'Ronin Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [SAIGON_RPC_URL] } },
} as const;

export const saigonPublicClient: PublicClient = createPublicClient({
  chain: SAIGON_CHAIN_DEF,
  transport: http(SAIGON_RPC_URL),
});

/**
 * Returns the contract addresses required for Saigon E2E tests.
 *
 * Fails loud if any expected env var is missing. globalSetup writes them from
 * `contracts/deployments/saigon/{CryptoDuelsVault,GameResolver}.json` plus the
 * official Saigon USDC address (constant, not deployed per-run).
 */
export function getSaigonAddresses(): {
  vault: Address;
  usdc: Address;
  resolver: Address;
} {
  const required = ['SAIGON_VAULT_ADDRESS', 'SAIGON_USDC_ADDRESS', 'SAIGON_RESOLVER_ADDRESS'];
  for (const name of required) {
    if (!process.env[name]) {
      throw new Error(
        `Missing ${name} — globalSetup.saigon must write .env.integration.saigon before tests run`,
      );
    }
  }
  return {
    vault: process.env.SAIGON_VAULT_ADDRESS as Address,
    usdc: process.env.SAIGON_USDC_ADDRESS as Address,
    resolver: process.env.SAIGON_RESOLVER_ADDRESS as Address,
  };
}

/** Vault fee-receiver getters. Inlined here (3 entries) instead of shipping a separate ABI file. */
const vaultFeeReceiversAbi = [
  {
    inputs: [],
    name: 'feeReceiverRON',
    outputs: [{ name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'feeReceiverTreasury',
    outputs: [{ name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'feeReceiverOps',
    outputs: [{ name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

/**
 * Reads the three fee receiver addresses directly from the deployed Vault.
 *
 * On Saigon there is no `.env.integration.saigon` entry for fee receivers — the
 * deployed Vault is the single source of truth. Reading from the contract also
 * doubles as a sanity check that the Vault initialization populated all three
 * receivers (non-zero per `initialize`).
 *
 * Cached for the lifetime of the test process — fee receivers are immutable
 * (RON/Treasury) or rarely changed (Ops). Re-reading on every invariant
 * assertion would burn RPC quota for no semantic gain.
 */
let cachedFeeReceivers: readonly Address[] | null = null;
export async function getFeeReceiversFromVault(): Promise<readonly Address[]> {
  if (cachedFeeReceivers) return cachedFeeReceivers;
  const { vault } = getSaigonAddresses();
  const [ron, treasury, ops] = await Promise.all([
    saigonPublicClient.readContract({
      address: vault,
      abi: vaultFeeReceiversAbi,
      functionName: 'feeReceiverRON',
    }),
    saigonPublicClient.readContract({
      address: vault,
      abi: vaultFeeReceiversAbi,
      functionName: 'feeReceiverTreasury',
    }),
    saigonPublicClient.readContract({
      address: vault,
      abi: vaultFeeReceiversAbi,
      functionName: 'feeReceiverOps',
    }),
  ]);
  cachedFeeReceivers = [ron, treasury, ops] as const;
  return cachedFeeReceivers;
}

/**
 * Reads `vault.balances[player]`. Pass `blockNumber` to pin the read to a
 * specific block height — required for idempotent assertions when external
 * VRF callbacks may mutate balance between wall-clock reads.
 *
 * @example
 *   const { blockNumber } = await depositAsPlayerSaigon(pk, amount);
 *   const before = await getSaigonVaultBalance(player, blockNumber - 1n);
 *   const after  = await getSaigonVaultBalance(player, blockNumber);
 *   // after - before == amount exactly, regardless of concurrent callbacks.
 */
export async function getSaigonVaultBalance(
  player: Address,
  blockNumber?: bigint,
): Promise<bigint> {
  const { vault } = getSaigonAddresses();
  return saigonPublicClient.readContract({
    address: vault,
    abi: vaultBalancesAbi,
    functionName: 'balances',
    args: [player],
    ...(blockNumber !== undefined ? { blockNumber } : {}),
  });
}

export async function getSaigonUsdcBalance(
  account: Address,
  blockNumber?: bigint,
): Promise<bigint> {
  const { usdc } = getSaigonAddresses();
  return saigonPublicClient.readContract({
    address: usdc,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account],
    ...(blockNumber !== undefined ? { blockNumber } : {}),
  });
}
