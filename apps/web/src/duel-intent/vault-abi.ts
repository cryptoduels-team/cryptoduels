/**
 * Vault ABI fragments for the duel-intent feature.
 *
 * Re-exported from the shared package on purpose: those fragments are the ones
 * `scripts/check-abi-parity.ts` verifies against the compiled contract, so a
 * local copy here would drift silently — exactly the failure the shared module
 * was created to end (see the header of packages/shared/src/constants/vault-abi.ts).
 */
export {
  VAULT_DUEL_CREATED_FRAGMENT,
  VAULT_INTENT_CREATED_EVENT_FRAGMENT,
  VAULT_INTENT_EVENT_FRAGMENT,
  VAULT_INTENT_READ_FRAGMENTS,
  VAULT_INTENT_WRITE_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';

import {
  VAULT_DUEL_CREATED_FRAGMENT,
  VAULT_INTENT_CREATED_EVENT_FRAGMENT,
  VAULT_INTENT_EVENT_FRAGMENT,
  VAULT_INTENT_READ_FRAGMENTS,
  VAULT_INTENT_WRITE_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';

/** Flat ABI for a viem client that only talks to the intent surface. */
export const VAULT_INTENT_ABI = [
  ...VAULT_INTENT_READ_FRAGMENTS,
  ...VAULT_INTENT_WRITE_FRAGMENTS,
  VAULT_INTENT_EVENT_FRAGMENT,
  VAULT_INTENT_CREATED_EVENT_FRAGMENT,
  VAULT_DUEL_CREATED_FRAGMENT,
] as const;
