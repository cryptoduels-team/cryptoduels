/**
 * Chain helpers for F2-P0 Saigon variant.
 *
 * Mirrors `chain-helpers.ts` but targets Saigon testnet (chain ID 202601)
 * instead of hardhat local. Addresses come from `.env.integration.saigon`
 * which `global-setup.saigon.ts` writes from `contracts/deployments/saigon/`
 * before any spec runs.
 *
 * @scope Phase A — exports the minimum surface for the smoke spec
 *   (`01-stack-up.saigon`): publicClient and getSaigonAddresses. Phase B will
 *   extend this with wallet client builders, deposit/withdraw helpers, and the
 *   outcome-independent invariant assertion suite documented in engram
 *   `sdd/saigon-f2-p0-variant/proposal`.
 */

import { type Address, createPublicClient, http } from 'viem';

/** Saigon RPC. Public RPC is rate-limited (~10 req/s); override via env when needed. */
const SAIGON_RPC_URL = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const SAIGON_CHAIN_ID = 202601;

/**
 * Saigon chain definition WITHOUT multicall3.
 *
 * After Ronin's OP Stack migration (Feb 2026, block 55,577,490), Saigon's
 * standard Multicall3 contract is not deployed at the canonical address.
 * Wagmi/viem default to multicall for batched reads; without this override,
 * every `readContract` would fail with "Failed to fetch". Mirrors the same
 * decision in `apps/web/src/lib/wagmi.ts`.
 */
const saigonChain = {
  id: SAIGON_CHAIN_ID,
  name: 'Ronin Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [SAIGON_RPC_URL] } },
} as const;

export const saigonPublicClient = createPublicClient({
  chain: saigonChain,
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
