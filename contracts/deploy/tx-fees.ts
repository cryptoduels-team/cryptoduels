/**
 * Explicit EIP-1559 fees for Ronin deploys.
 *
 * WHY: rocketh builds its own viem client and does not inherit the network's
 * `gasPrice` from hardhat.config.ts. Without explicit fees Saigon rejects the
 * transaction with `transaction underpriced` (post-L2 hardfork it will not take
 * the 2 gwei viem estimates). These values match what the operational scripts
 * use and are deliberately generous: a deploy is one transaction, and a stuck
 * one costs far more in time than the few cents of headroom.
 */
export const RONIN_TX_FEES = {
  maxFeePerGas: 150_000_000_000n,
  maxPriorityFeePerGas: 40_000_000_000n,
} as const;
