/**
 * Ronin Name Service (RNS) resolver — single source of truth.
 *
 * Both the read (address → name, batch) and the reverse lookup
 * (name → address, input) paths must use the SAME resolver address and ABI.
 * Duplicating them in two hooks silently drifts when the resolver is
 * upgraded on-chain, so they live here and are imported.
 *
 * Resolver address matches `@sky-mavis/tanto-widget` constants; the widget
 * does not re-export them from its main entry (TS2305), hence the local copy.
 */

import type { Address } from 'viem';

/** RNS Public Resolver per chain: Ronin Mainnet (2020) and Saigon (202601). */
export const RNS_RESOLVER_ADDRESSES: Record<number, Address> = {
  2020: '0xa4cb3a487894c9a4b52f9a464067dba5b61c574e', // Ronin Mainnet
  202601: '0xa4cb3a487894c9a4b52f9a464067dba5b61c574e', // Saigon Testnet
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
