/**
 * WithdrawPage tests — part 2 of 2: the getButtonLabel state machine, error
 * banner, a11y status live region, error-throw contract, and the IS_MOCK_MODE
 * production-leak guard. Render contract, balance display, and the Max button
 * live in `WithdrawPage.test.tsx`. Split to stay under the 400-line file cap
 * (AGENTS.md); shared wiring is in `withdraw-test-harness.tsx`.
 *
 * Coverage targets (this file):
 *  - getButtonLabel ternary chain (idle / hasAmount / exceedsBalance / done /
 *    error / withdrawing / confirming).
 *  - reset() when the CTA is clicked at step=done; withdraw() re-triggered
 *    at step=error (C3 retry, not just a reset).
 *  - withdrawError → role=alert; status live region (WCAG 2.2).
 *  - error-throw defensive boundary (Error + non-Error branches).
 *  - IS_MOCK_MODE=true short-circuits withdraw() — production-leak contract.
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeQueryClient } from '@/shared/lib/query-client';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';
import type { WalletContextValue } from '@/wallet/context/WalletContext';
import type { WithdrawPage as WithdrawPageType } from '@/wallet/withdraw/WithdrawPage';

type WithdrawPageModule = { WithdrawPage: typeof WithdrawPageType };

// Loaded once for the whole file: the mode never changes here, and reloading the
// module graph per test is the expensive part of this suite.
let Page: typeof WithdrawPageType;
let wrapper: ({ children }: { children: ReactNode }) => ReactNode;

/**
 * Load the page bound to the real IS_MOCK_MODE, plus a wrapper whose provider
 * comes from the SAME module graph. Reloading to switch mode gives the page a new
 * WalletContext, so a wrapper built from the pre-reload module would leave the
 * context null and useWallet would throw.
 */
async function loadPage(mockMode: boolean) {
  const page = await importWithMockMode<WithdrawPageModule>(
    '@/wallet/withdraw/WithdrawPage',
    mockMode,
  );
  // MockWalletProvider is mock-mode only (it imports mock-transactions, whose
  // module-scope assertMockMode guard refuses to load in live mode). Supplying the
  // real context is the seam the production providers fill, and it works in both
  // branches.
  const { WalletContext } = await import('@/wallet/context/WalletContext');
  const walletValue: WalletContextValue = {
    address: '0xabc1234567890abcdef1234567890abcdef12345',
    isConnected: true,
    balance: '100.00',
    escrowBalance: '0.00',
    transactions: [],
    isConnecting: false,
    connect: async () => {},
    disconnect: () => {},
    openConnectModal: () => {},
    closeConnectModal: () => {},
    isConnectModalOpen: false,
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={testQueryClient}>
      <WalletContext.Provider value={walletValue}>{children}</WalletContext.Provider>
    </QueryClientProvider>
  );
  return { WithdrawPage: page.WithdrawPage, wrapper };
}

import { makeFlow } from './withdraw-test-harness';

const testQueryClient = makeQueryClient({
  defaultOptions: { queries: { retry: false } },
});

// vi.hoisted to capture fns, then inline the provider wrapper.
const { mockUsePlayerBalance, mockUseWithdrawFlow } = vi.hoisted(() => {
  return {
    mockUsePlayerBalance: vi.fn(),
    mockUseWithdrawFlow: vi.fn(),
  };
});

vi.mock('wagmi', () => ({
  useConnect: () => ({ connectors: [] }),
  useDisconnect: () => ({ disconnect: () => {} }),
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  usePlayerBalance: mockUsePlayerBalance,
}));

vi.mock('@/wallet/hooks/useWithdrawFlow', () => ({
  useWithdrawFlow: mockUseWithdrawFlow,
}));

vi.mock('@/wallet/ui/AmountInput', async () => {
  const { AmountInputStub } = await import('./withdraw-test-harness');
  return { AmountInput: AmountInputStub };
});

vi.mock('@/wallet/ui/QuickAmountPills', async () => {
  const { QuickAmountPillsStub } = await import('./withdraw-test-harness');
  return { QuickAmountPills: QuickAmountPillsStub };
});

beforeAll(async () => {
  ({ WithdrawPage: Page, wrapper } = await loadPage(false));
});

beforeEach(() => {
  // mockUseAccount is no longer needed — address comes from WalletContext.
  // Only set the mocks that the page still calls.
  mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', balance: 100_000_000n });
  mockUseWithdrawFlow.mockReturnValue(makeFlow());
});

afterEach(() => {
  vi.clearAllMocks();
});

afterAll(() => {
  resetMockMode();
});

// === getButtonLabel state machine ===

describe('WithdrawPage — getButtonLabel state machine', () => {
  it('WP.9 — step=idle, hasAmount && !exceedsBalance: label "Retirar 50.00 USDC"', async () => {
    render(<Page />, { wrapper });
    expect(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ })).toBeInTheDocument();
  });

  it('WP.10 — empty amount: label collapses to "Retirar USDC" (no figure)', async () => {
    const user = userEvent.setup();
    render(<Page />, { wrapper });
    const input = screen.getByTestId('amount-input');
    await user.clear(input);
    expect(screen.getByRole('button', { name: 'Retirar USDC' })).toBeInTheDocument();
  });

  it('WP.11 — exceedsBalance: label "Saldo insuficiente" and CTA disabled', async () => {
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '10.00', balance: 10_000_000n });
    render(<Page />, { wrapper });
    const input = screen.getByTestId('amount-input');
    await user.clear(input);
    await user.type(input, '500.00');
    const cta = screen.getByRole('button', { name: 'Saldo insuficiente' });
    expect(cta).toBeDisabled();
  });

  it('WP.12 — step=withdrawing: label "Confirma en billetera…" + spinner + aria-busy', async () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'withdrawing', isBusy: true }));
    render(<Page />, { wrapper });
    const cta = screen.getByRole('button', { name: /Confirma en billetera/ });
    expect(cta).toHaveAttribute('aria-busy', 'true');
    expect(cta).toBeDisabled();
  });

  it('WP.13 — step=confirming: label "Confirmando retiro..." + aria-busy', async () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'confirming', isBusy: true }));
    render(<Page />, { wrapper });
    const cta = screen.getByRole('button', { name: /Confirmando retiro/ });
    expect(cta).toHaveAttribute('aria-busy', 'true');
  });

  it('WP.14 — step=done: label "Retirado", clicking CTA invokes reset()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'done' });
    mockUseWithdrawFlow.mockReturnValue(flow);
    render(<Page />, { wrapper });
    await user.click(screen.getByRole('button', { name: 'Retirado' }));
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.withdraw).not.toHaveBeenCalled();
  });

  it('WP.15 — step=error: label "Reintentar", clicking CTA re-triggers the SAME mutation withdraw(amount) (C3)', async () => {
    // Cashier C3: the error CTA must retry, not just clear state. A retry that
    // only reset() would force the user to re-tap the original CTA with no
    // feedback that the previous attempt is what is being repeated.
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'error', error: 'rpc timeout' });
    mockUseWithdrawFlow.mockReturnValue(flow);
    render(<Page />, { wrapper });
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(flow.withdraw).toHaveBeenCalledTimes(1);
    expect(flow.withdraw).toHaveBeenCalledWith('50.00');
    expect(flow.reset).not.toHaveBeenCalled();
  });
});

// === Error banner ===

describe('WithdrawPage — error banner', () => {
  it('WP.16 — withdrawError set: role=alert with the message rendered', async () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ error: 'Insufficient gas', step: 'error' }));
    render(<Page />, { wrapper });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Insufficient gas');
  });

  it('WP.17 — withdrawError null: no alert rendered', async () => {
    render(<Page />, { wrapper });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// === Accessibility: withdraw progress live region (WCAG 2.2) ===

describe('WithdrawPage — status live region', () => {
  it('WP.17e — step=withdrawing announces progress via a polite status region', async () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'withdrawing', isBusy: true }));
    render(<Page />, { wrapper });
    expect(screen.getByRole('status')).toHaveTextContent('Confirma el retiro en tu billetera.');
  });

  it('WP.17f — step=done announces completion via the status region', async () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'done' }));
    render(<Page />, { wrapper });
    expect(screen.getByRole('status')).toHaveTextContent('Retiro completado.');
  });

  it('WP.17g — step=error is NOT echoed by the polite region (role=alert owns it)', async () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'error', error: 'rpc timeout' }));
    render(<Page />, { wrapper });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});

// === Double-submit guard (handler-level defense-in-depth) ===

describe('WithdrawPage — error-throw contract', () => {
  it('WP.17c — withdraw() rejects with Error: page does NOT crash; structured log uses err.message (unwrapped)', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({
      withdraw: vi.fn().mockRejectedValue(new Error('hook should not throw')),
    });
    mockUseWithdrawFlow.mockReturnValue(flow);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Page />, { wrapper });
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Retirar USDC' })).toBeInTheDocument();
    const logged = errorSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"action":"withdraw_page_handler_caught"');
    expect(logged).toContain('"error":"hook should not throw"');
    expect(logged).not.toContain('"error":"Error: hook should not throw"');
    errorSpy.mockRestore();
  });

  it('WP.17d — withdraw() rejects with NON-Error: structured log uses String(err) fallback branch', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({
      withdraw: vi.fn().mockRejectedValue('plain-string-error'),
    });
    mockUseWithdrawFlow.mockReturnValue(flow);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Page />, { wrapper });
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    const logged = errorSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"action":"withdraw_page_handler_caught"');
    expect(logged).toContain('"error":"plain-string-error"');
    errorSpy.mockRestore();
  });
});

// === IS_MOCK_MODE production-leak guard ===

describe('WithdrawPage — IS_MOCK_MODE branch (production-leak guard)', () => {
  it('WP.18 — IS_MOCK_MODE=false, step=idle, hasAmount: CTA click calls withdraw(amount)', async () => {
    const user = userEvent.setup();
    const flow = makeFlow();
    mockUseWithdrawFlow.mockReturnValue(flow);
    render(<Page />, { wrapper });
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    expect(flow.withdraw).toHaveBeenCalledWith('50.00');
  });

  it('WP.19 — IS_MOCK_MODE=true, step=idle: CTA click does NOT invoke withdraw()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow();
    mockUseWithdrawFlow.mockReturnValue(flow);
    const { WithdrawPage: MockPage, wrapper: mockWrapper } = await loadPage(true);
    render(<MockPage />, { wrapper: mockWrapper });
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    expect(flow.withdraw).not.toHaveBeenCalled();
    expect(flow.reset).not.toHaveBeenCalled();
  });
});
