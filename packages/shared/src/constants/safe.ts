/**
 * Safe (Gnosis Safe) v1.3.0 contract addresses on Ronin.
 *
 * These are the CANONICAL addresses deployed on Ronin mainnet (chainId 2020)
 * by the Safe Foundation / Den. They are the only Safe version supported on
 * Ronin as of 2026-06. v1.4.1 and v1.5.0 are NOT deployed on Ronin.
 *
 * Source: https://github.com/safe-global/safe-deployments (v1.3.0 registry)
 * Verified: 2026-06-18
 *
 * @security Using wrong version (e.g. v1.4.1 default from protocol-kit v7)
 * causes "contract not deployed" errors. ALWAYS pass `safeVersion: '1.3.0'`
 * to `Safe.init()`.
 */

export interface RoninSafeAddresses {
  safeSingletonAddress: `0x${string}`;
  safeProxyFactoryAddress: `0x${string}`;
  multiSendAddress: `0x${string}`;
  multiSendCallOnlyAddress: `0x${string}`;
  fallbackHandlerAddress: `0x${string}`;
  signMessageLibAddress: `0x${string}`;
  createCallAddress: `0x${string}`;
  simulateTxAccessorAddress: `0x${string}`;
}

/**
 * Chain IDs where Safe v1.3.0 is canonically deployed on Ronin.
 *
 * Only mainnet (2020) has Safe. Saigon (202601) does NOT — Safe contracts
 * are not in the safe-deployments registry for that chain.
 */
export type SafeChainId = 2020;

/**
 * Safe v1.3.0 canonical addresses on Ronin mainnet (chainId 2020).
 *
 * @security MANDATORY: pass `contractNetworks: RONIN_CONTRACT_NETWORKS` to
 * `Safe.init()` — protocol-kit does NOT auto-detect Ronin.
 */
export const RONIN_CONTRACT_NETWORKS: Record<SafeChainId, RoninSafeAddresses> = {
  [2020]: {
    // mainnet
    safeSingletonAddress: '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552',
    safeProxyFactoryAddress: '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2',
    multiSendAddress: '0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761',
    multiSendCallOnlyAddress: '0x40A2aCCbd92BCA938b02010E17A5b8929b49130D',
    fallbackHandlerAddress: '0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4',
    signMessageLibAddress: '0xA65387F16B013cf2Af4605Ad8aA5ec25a2cbA3a2',
    createCallAddress: '0x7cbB62EaA69F79e6873cD1ecB2392971036cFAa4',
    simulateTxAccessorAddress: '0x59AD6735bCd8152B84860Cb256dD9e96b85F69Da',
  },
} as const;

/**
 * Supported Ronin chain IDs.
 *
 * - 2020: Mainnet (L2 post-hardfork 12 may 2026)
 * - 202601: Saigon testnet (L2 since 5 feb 2026)
 *
 * Legacy L1 chainId 2021 is NOT included (retired).
 */
export const RONIN_CHAIN_IDS = [2020, 202601] as const;

/**
 * Safe Transaction Service URL for Ronin.
 *
 * @note Den-operated. The old `multisig.roninchain.com` 301-redirects here.
 */
export const SAFE_TX_SERVICE_URL = 'https://transaction.multisig.roninchain.com';

/**
 * Safe UI URL for Ronin (canonical since May 2026).
 *
 * @note Old URL `multisig.roninchain.com` 301-redirects to this.
 */
export const SAFE_UI_URL = 'https://ronin.safe.onchainden.com';
