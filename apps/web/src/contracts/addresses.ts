/**
 * Contract addresses resolved from environment variables, with cross-chain
 * coherence validation to prevent the classic config bug:
 * `NEXT_PUBLIC_CHAIN_ID=2020` (mainnet) + `NEXT_PUBLIC_USDC_ADDRESS` pointing
 * to Saigon's USDC. The app would happily read balances from the wrong USDC,
 * route deposits to a non-existent contract on mainnet, and quietly burn user
 * funds. AGENTS.md flags this as a top-tier fund-loss risk.
 *
 * Strategy:
 *   - The exported constants stay the same (consumers in apps/web import these).
 *   - On module load, `validateAddressConfig` runs against the resolved env
 *     vars and the canonical SSOT (`@cryptoduels/shared`). On mismatch, we
 *     `console.error` with a precise message so the dev sees it in the browser
 *     console at app boot. We do NOT throw — that would render the app
 *     completely broken in mock/dev mode where some env vars are deliberately
 *     empty. Throwing belongs in production runtime checks tied to the
 *     wallet-connect flow (out of scope for F2-P3.1).
 *
 * @security NEVER hardcode addresses per-environment in component code. Set
 *   via NEXT_PUBLIC_* env vars in .env.local (dev) and Vercel (prod).
 */

import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import {
  CHAIN_ID as PUBLIC_CHAIN_ID,
  USDC_ADDRESS as PUBLIC_USDC_ADDRESS,
  VAULT_ADDRESS as PUBLIC_VAULT_ADDRESS,
} from '@/config/env';

// Derive from the validated module (C3 fix) — single source of truth for chain config.
export const USDC_ADDRESS = PUBLIC_USDC_ADDRESS as `0x${string}`;
export const VAULT_ADDRESS = PUBLIC_VAULT_ADDRESS as `0x${string}`;
export const CHAIN_ID = PUBLIC_CHAIN_ID;

/**
 * RNS Public Resolver for the active chain — typed mirror of the canonical
 * SSOT (`packages/shared/src/constants/addresses`). The full per-chainId
 * lookup table consumed by the RNS lib lives in `src/shared/lib/rns.ts`.
 */
export const RNS_RESOLVER_ADDRESS = (
  CHAIN_ID === ADDRESSES.saigon.chainId ? ADDRESSES.saigon : ADDRESSES.mainnet
).rnsResolver;

/** USDC uses 6 decimals on Ronin (CCIP Bridged) */
export const USDC_DECIMALS = 6;

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

/**
 * Input shape for `validateAddressConfig`. USDC and vault are
 * `0x${string}` when configured; empty string `''` represents "not set"
 * (mock mode or pre-deploy chain). Empty strings are legitimate input —
 * the function accepts them as "skip cross-chain check for that field".
 */
export interface AddressConfig {
  chainId: number;
  usdc: `0x${string}` | '';
  vault: `0x${string}` | '';
}

export type ValidationResult = { ok: true } | { ok: false; errors: readonly string[] };

/**
 * Pure function. Validates that `chainId` is a known Ronin chain and that the
 * resolved USDC address matches the canonical address for that chain. Empty
 * strings are accepted as "not set yet" (mock mode / pre-deploy).
 *
 * Returns a discriminated union — callers handle ok=true vs ok=false explicitly.
 */
export function validateAddressConfig(config: AddressConfig): ValidationResult {
  const errors: string[] = [];

  // 1. Chain ID must be in the canonical Ronin set.
  const canonical = chainIdToCanonical(config.chainId);
  if (!canonical) {
    errors.push(
      `Unsupported chainId ${config.chainId} — expected 2020 (mainnet) or 202601 (saigon)`,
    );
    return { ok: false, errors };
  }

  // 2. Address shape (skip empty strings — handled as "not set yet").
  if (config.usdc !== '' && !ADDRESS_RE.test(config.usdc)) {
    errors.push(`Malformed USDC address: ${config.usdc}`);
  }
  if (config.vault !== '' && !ADDRESS_RE.test(config.vault)) {
    errors.push(`Malformed VAULT address: ${config.vault}`);
  }

  // 3. Cross-chain typo: USDC must match the canonical for this chainId.
  if (config.usdc !== '' && ADDRESS_RE.test(config.usdc)) {
    if (config.usdc.toLowerCase() !== canonical.usdc.toLowerCase()) {
      errors.push(
        `USDC address ${config.usdc} does not match canonical USDC for chainId ${config.chainId} (expected ${canonical.usdc}). ` +
          `This is the classic mainnet↔Saigon typo — verify NEXT_PUBLIC_USDC_ADDRESS matches NEXT_PUBLIC_CHAIN_ID.`,
      );
    }
  }

  // Vault: we only know the saigon vault canonically. A custom vault on a
  // local fork is legitimate, so we don't enforce equality — only shape.

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

function chainIdToCanonical(chainId: number):
  | {
      usdc: `0x${string}`;
      vault: `0x${string}` | undefined;
    }
  | undefined {
  if (chainId === ADDRESSES.mainnet.chainId) {
    return { usdc: ADDRESSES.mainnet.usdc, vault: ADDRESSES.mainnet.vault };
  }
  if (chainId === ADDRESSES.saigon.chainId) {
    return { usdc: ADDRESSES.saigon.usdc, vault: ADDRESSES.saigon.vault };
  }
  return undefined;
}

// ─── Module-load runtime validation ────────────────────────────────────
// Runs once on first import. Reports config drift loud and clearly so
// devs catch the typo before the wallet-connect flow.
if (typeof window !== 'undefined') {
  if (!USDC_ADDRESS) {
    console.error(
      JSON.stringify({
        action: 'addresses:missing-env',
        variable: 'NEXT_PUBLIC_USDC_ADDRESS',
        impact: 'USDC balance reads and approvals disabled',
      }),
    );
  }
  if (!VAULT_ADDRESS) {
    console.error(
      JSON.stringify({
        action: 'addresses:missing-env',
        variable: 'NEXT_PUBLIC_VAULT_ADDRESS',
        impact: 'Vault balance reads, deposits and withdrawals disabled',
      }),
    );
  }

  const result = validateAddressConfig({
    chainId: CHAIN_ID,
    usdc: USDC_ADDRESS,
    vault: VAULT_ADDRESS,
  });
  if (!result.ok) {
    for (const err of result.errors) {
      console.error(`[CryptoDuels] Address config error: ${err}`);
    }
  }
}
