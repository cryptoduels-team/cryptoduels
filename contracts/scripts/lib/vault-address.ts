import type { Address } from 'viem';

/**
 * The vault a script may touch, read from the environment.
 *
 * No default on purpose. A baked-in address is how tiers once landed on a
 * retired vault and how a health check spent weeks reassuring the wrong one:
 * the script keeps working, against the wrong contract, silently. Failing here
 * costs one environment variable; failing silently costs a deployment.
 */
export function requireVaultAddress(): Address {
  const value = process.env.VAULT_ADDRESS;
  if (!value || !/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error('missing or invalid VAULT_ADDRESS - point it at the vault you mean');
  }
  return value as Address;
}
