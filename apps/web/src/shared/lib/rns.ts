/**
 * Ronin Name Service (RNS) resolver — single source of truth.
 *
 * Both the read (address → name, batch) and the reverse lookup
 * (name → address, input) paths must use the SAME resolver address and ABI.
 * Duplicating them in two hooks silently drifts when the resolver is
 * upgraded on-chain, so they live here and are imported.
 *
 * Resolver addresses come from the canonical SSOT
 * (`@cryptoduels/shared/constants/addresses`): the previous hardcoded value
 * (0xa4cb3a48...) has no code on Ronin mainnet or Saigon (eth_getCode → 0x)
 * and silently drove every lookup into the truncated-address fallback.
 */

import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import type { Address } from 'viem';

/** RNS Public Resolver per chain: Ronin Mainnet (2020) and Saigon (202601).
 * Read directly from the canonical SSOT (`@cryptoduels/shared`); a chainId
 * that is not one of the two has no entry — a miss is `undefined`, never an
 * `Address` (the consumers disable their read on a miss). */
export const RNS_RESOLVER_ADDRESSES: Record<number, Address | undefined> = {
  [ADDRESSES.mainnet.chainId]: ADDRESSES.mainnet.rnsResolver,
  [ADDRESSES.saigon.chainId]: ADDRESSES.saigon.rnsResolver,
};

/** Resolver `name(bytes32)` — reverse lookup (address → .ron name). */
export const RNS_NAME_ABI = [
  {
    inputs: [{ internalType: 'bytes32', name: 'node', type: 'bytes32' }],
    name: 'name',
    outputs: [{ internalType: 'string', name: '', type: 'string' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

/** Resolver `addr(bytes32)` — forward lookup (.ron name → address). */
export const RNS_ADDR_ABI = [
  {
    inputs: [{ internalType: 'bytes32', name: 'node', type: 'bytes32' }],
    name: 'addr',
    outputs: [{ internalType: 'address', name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;
