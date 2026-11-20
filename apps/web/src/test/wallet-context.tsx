/**
 * A real `WalletContext.Provider` for tests.
 *
 * Ten suites used to replace `useWallet` with `vi.mock('@/wallet/context/WalletContext')`.
 * That mocked our own source: a change to what the context exposes, or to how a
 * provider fills it, failed no test. This helper supplies the context value
 * directly — the same seam both production providers (`MockWalletProvider`,
 * `Web3Provider`) fill — so the component under test runs its real code path.
 *
 * ```tsx
 * render(<Lobby />, { wrapper: walletWrapper({ isConnected: true }) });
 * ```
 *
 * `MockWalletProvider` is deliberately not used here: it imports
 * `mock-transactions`, whose module-scope `assertMockMode()` refuses to load when
 * `NEXT_PUBLIC_MOCK_MODE` is false, so it cannot serve a live-mode test.
 */
import { act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createElement } from 'react';
import { HARNESS_ADDRESS, harness, type RpcAnswers } from '@/test/wagmi-harness';
import { WalletContext, type WalletContextValue } from '@/wallet/context/WalletContext';

/** A connected wallet at the address every fixture in this repo uses. */
export const TEST_WALLET_ADDRESS = '0xabc1234567890abcdef1234567890abcdef12345' as const;

/**
 * Build a complete `WalletContextValue`.
 *
 * Defaults describe a disconnected wallet with an empty balance, which is what a
 * component sees before the user connects. Override only the fields the test is
 * about; the rest stay deterministic.
 */
/**
 * Build a complete `WalletContextValue`.
 *
 * Defaults describe a disconnected wallet with an empty balance, which is what a
 * component sees before the user connects. Override only the fields the test is
 * about; the rest stay deterministic.
 *
 * `isConnected` follows `address` unless the test sets it explicitly: no provider
 * produces "connected with no address" or "address but disconnected", and a
 * fixture that did would exercise a branch production cannot reach.
 */
export function makeWalletValue(overrides: Partial<WalletContextValue> = {}): WalletContextValue {
  const base: WalletContextValue = {
    address: null,
    isConnected: false,
    balance: '0.00',
    escrowBalance: '0.00',
    transactions: [],
    isConnecting: false,
    connect: async () => {},
    disconnect: () => {},
    openConnectModal: () => {},
    closeConnectModal: () => {},
    isConnectModalOpen: false,
    ...overrides,
  };
  return overrides.isConnected === undefined
    ? { ...base, isConnected: base.address !== null }
    : base;
}

/**
 * Overrides for the wrapper: a plain object, or a function read on every render.
 *
 * The function form exists for suites that keep the address in a mutable ref and
 * change it between renders — the value has to be re-read, not captured once.
 */
export type WalletOverrides = Partial<WalletContextValue> | (() => Partial<WalletContextValue>);

function resolveOverrides(overrides: WalletOverrides): Partial<WalletContextValue> {
  return typeof overrides === 'function' ? overrides() : overrides;
}

/** A wrapper component that provides the given wallet context. */
export function walletWrapper(overrides: WalletOverrides = {}) {
  return function WalletWrapper({ children }: { children: ReactNode }) {
    return (
      <WalletContext.Provider value={makeWalletValue(resolveOverrides(overrides))}>
        {children}
      </WalletContext.Provider>
    );
  };
}

/**
 * A wrapper whose provider comes from the CURRENT module registry.
 *
 * `importWithMockMode` resets the registry, so a suite that reloads a component
 * also gets a fresh `WalletContext`. A wrapper built from the pre-reload graph
 * would provide the old context object and the component would see `null`. Call
 * this after any reload, in the same test.
 */
export async function loadWalletWrapper(overrides: WalletOverrides = {}) {
  const { WalletContext } = await import('@/wallet/context/WalletContext');
  return function ReloadedWalletWrapper({ children }: { children: ReactNode }) {
    return (
      <WalletContext.Provider value={makeWalletValue(resolveOverrides(overrides))}>
        {children}
      </WalletContext.Provider>
    );
  };
}

/**
 * The wagmi harness plus the wallet wrapper in one composition.
 *
 * Six suites re-copied the same ~15-line makeWrapper (harness + walletWrapper
 * + act-wrapped settle); the copy is what this export replaces. Each suite
 * keeps its own scripted answers; `sentTransactions` is passed through since
 * several suites assert the payload that travelled the wire.
 */
export function makeWalletWrapper(
  answers: RpcAnswers,
  address: `0x${string}` | null = HARNESS_ADDRESS,
) {
  const h = harness(answers);
  const WalletCtx = walletWrapper({ address });
  const Wrapper = function WalletHarness({ children }: { children: ReactNode }) {
    const walletElement = WalletCtx({ children });
    return createElement(h.Wrapper, null, walletElement);
  };
  return {
    Wrapper,
    settle: async () => {
      await act(async () => {
        await h.settle();
      });
    },
    sentTransactions: h.sentTransactions,
  };
}
