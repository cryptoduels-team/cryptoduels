import { ronin, saigon } from 'viem/chains';

/**
 * Explorer URL for a transaction, chosen by the chain that holds it.
 *
 * Why the chain is an argument and not read from config here: a presentational
 * component that builds a network URL from a module-level constant cannot be
 * tested for the other network without stubbing the module, which
 * `docs/testing/TESTING-GUIDELINES.md` T1 forbids. Passing the chain makes the
 * wrong-network case a test instead of a production incident.
 *
 * Why the host comes from `viem/chains` instead of our own constant: viem is the
 * dependency we bump and review every week, and it already carries both
 * explorers (Ronin docs, 2026-05-12). A second copy of the same vendor fact can
 * only drift.
 */
const EXPLORER_BASE_BY_CHAIN: Readonly<Record<number, string | undefined>> = {
  [saigon.id]: saigon.blockExplorers?.default.url,
  [ronin.id]: ronin.blockExplorers?.default.url,
};

const TX_HASH = /^0x[\da-fA-F]{64}$/;

/**
 * Returns the explorer link, or `undefined` when there is nothing honest to link.
 *
 * An unknown chain and a malformed hash both fail closed: a link to the wrong
 * network is worse than no link, because it asserts a settlement on a chain
 * where it never happened.
 */
export function explorerTxUrl(chainId: number, txHash: string): string | undefined {
  const base = EXPLORER_BASE_BY_CHAIN[chainId];

  if (!base || !TX_HASH.test(txHash)) return undefined;

  return `${base}/tx/${txHash}`;
}
