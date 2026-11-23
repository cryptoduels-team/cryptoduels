/**
 * Shared wrapper for the LiveMatchmaking suites: the real wagmi provider
 * (answers scripted at the transport edge) under the wallet context the queue
 * hooks read, around the WS provider. Follows makeWalletWrapper's structure;
 * exists so no suite mocks the queue module (test-hygiene own-source ban).
 *
 * `entryReverted` flips the scripted write between a confirmed receipt and a
 * transport-level revert — the case-contrary seam the ADR-0036 entry gate
 * tests assert against.
 */
import type { ReactNode } from 'react';
import { receiptWithoutEvents } from '@/test/harness-receipts';
import { harness } from '@/test/wagmi-harness';

export type MatchmakingHarness = {
  Wrapper: (props: { children: ReactNode }) => ReactNode;
  settle: () => Promise<void>;
  entryReverted: { reverted: boolean };
};

export function makeMatchmakingHarness(
  WalletProvider: (p: { children: ReactNode }) => ReactNode,
  WsProvider: (p: { children: ReactNode }) => ReactNode,
): MatchmakingHarness {
  const entryReverted = { reverted: false };
  const h = harness({
    eth_sendTransaction: () => {
      if (entryReverted.reverted) {
        throw new Error('execution reverted: InsufficientBalance');
      }
      return '0x22'.repeat(32) as `0x${string}`;
    },
    eth_getTransactionReceipt: () =>
      receiptWithoutEvents('0x7779d43095d3eee830b77aee9914e340d4253f20'),
  });

  const Wrapper = ({ children }: { children: ReactNode }) =>
    WalletProvider({ children: h.Wrapper({ children: <WsProvider>{children}</WsProvider> }) });

  return {
    Wrapper: (props) => <Wrapper {...props} />,
    settle: async () => {
      await h.settle();
    },
    entryReverted,
  };
}
