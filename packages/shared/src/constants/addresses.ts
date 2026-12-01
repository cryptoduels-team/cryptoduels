/**
 * Single source of truth for canonical contract addresses on Ronin.
 *
 * Type policy: addresses MUST always be either a valid `0x${string}` (deployed)
 * or `undefined` (pending deploy). The previous shape used `'' as 0x${string}`
 * which is a TypeScript lie — runtime can be empty but the compiler treats it
 * as a valid hex address. That cast was the root cause of the F2-P3.1 refactor:
 * downstream code assumed the type contract held when it didn't, opening the
 * door to "typo mainnet vs Saigon = fund loss" (AGENTS.md invariants).
 */

import type { Address } from 'viem';

/**
 * Canonical Ronin chain IDs. The L2 hardfork (12 may 2026) keeps mainnet at
 * 2020; Saigon already migrated from 2021 → 202601 in feb 2026.
 */
export type RoninChainId = 2020 | 202601;

export interface CanonicalChainAddresses {
  chainId: RoninChainId;
  /** USDC ERC-20 on this chain. Always set — no chain ships without USDC live. */
  usdc: Address;
  /** VRF coordinator. Always set — chain bootstrap requirement. */
  vrf: Address;
  /** UUPS proxy of CryptoDuelsVault. `undefined` until deployed for that chain. */
  vault: Address | undefined;
  /** GameResolver contract. `undefined` until deployed for that chain. */
  gameResolver: Address | undefined;
  /**
   * RNS Public Resolver. Ronin-ecosystem contract (not ours); always set —
   * verified with code on both chains (eth_getCode, 2026-11-19). The previous
   * web-side value (0xa4cb3a48...) has no code on either chain.
   */
  rnsResolver: Address;
}

export const ADDRESSES = Object.freeze({
  mainnet: Object.freeze<CanonicalChainAddresses>({
    chainId: 2020,
    usdc: '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc',
    vrf: '0x16a62a921e7fec5bf867ff5c805b662db757b778',
    vault: undefined, // Pending: set after CryptoDuelsVault deploy (see docs/product/PHASES.md)
    gameResolver: undefined, // Pending: set after GameResolver deploy
    rnsResolver: '0xadb077d236d9e81fb24b96ae9cb8089ab9942d48',
  }),
  saigon: Object.freeze<CanonicalChainAddresses>({
    chainId: 202601,
    usdc: '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77',
    // ADR-0034: our own ECVRF coordinator, not Ronin's testnet one. Ronin's
    // oracle network stopped serving Saigon (0 fulfilments in 4.6 days) and
    // randomness is now served by our keeper. Mainnet still points at Ronin's.
    // Redeployed 2026-11-21 with current source (ZeroRefundAddress guard);
    // vault rebound via UUPS v12 (impl 0x03ba…1d54, block 58012042).
    vrf: '0x68c8ff697d99317a2f62ef96c4d33a8ab39e5776',
    vault: '0x7779d43095d3eee830b77aee9914e340d4253f20',
    gameResolver: '0xced36bca3fcd83e8ac518726721f22a028a9e8d7',
    rnsResolver: '0x803c459dcb8771e5354d1fc567ecc6885a9fd5e6',
  }),
} as const);
