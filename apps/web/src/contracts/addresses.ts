/**
 * Contract addresses resolved from environment variables.
 *
 * In mock mode, these may be empty strings. Hooks that consume them
 * MUST guard with `enabled: !!VAULT_ADDRESS && !!address`.
 *
 * @security NEVER hardcode addresses per-environment in component code.
 * Set via NEXT_PUBLIC_* env vars in .env.local (dev) and Vercel (prod).
 */

export const USDC_ADDRESS = (process.env.NEXT_PUBLIC_USDC_ADDRESS ?? '') as `0x${string}`;
export const VAULT_ADDRESS = (process.env.NEXT_PUBLIC_VAULT_ADDRESS ?? '') as `0x${string}`;
export const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? '2020');

/** USDC uses 6 decimals on Ronin (CCIP Bridged) */
export const USDC_DECIMALS = 6;
