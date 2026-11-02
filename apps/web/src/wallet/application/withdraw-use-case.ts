/**
 * Withdraw flow use case.
 *
 * The decision of whether the flow may start lives here, not in the hook: the
 * hook keeps wagmi, the reducer and the effects, which is what an adapter is.
 */

import { type VaultPreflight, vaultPreflight } from './preflight';

/** Everything the withdraw flow needs before it may touch the chain. */
export type WithdrawPreflight<Client> = VaultPreflight<Client>;

/**
 * Decide whether the withdraw flow may proceed.
 *
 * Withdrawing needs nothing beyond the shared vault preconditions: the contract
 * enforces the balance, and asking the wallet to sign is the honest way to learn
 * whether it will succeed.
 */
export function preflightGuard<Client>(facts: {
  address: `0x${string}` | undefined;
  publicClient: Client | undefined;
  vaultAddress: `0x${string}` | undefined;
}): WithdrawPreflight<Client> {
  return vaultPreflight(facts);
}
