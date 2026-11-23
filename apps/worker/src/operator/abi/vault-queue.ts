/**
 * Vault queue-entry ABI — the worker's surface for the bot's on-chain entry
 * (bot-consent-settlement-fix B1): the bot signs its own enterQueue before a
 * pairing is announced, and the pre-flight reads queueEntryOf. Fragments come
 * from the shared ABI source of truth — never hand-copied
 * (check-abi-parity pins parity). Split out of operator/abi/vault.ts to keep
 * both under the 400-line cap (F3-G7).
 */

import {
  VAULT_QUEUE_READ_FRAGMENTS,
  VAULT_QUEUE_WRITE_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';

export const vaultQueueAbi = [
  ...VAULT_QUEUE_READ_FRAGMENTS,
  ...VAULT_QUEUE_WRITE_FRAGMENTS,
] as const;
