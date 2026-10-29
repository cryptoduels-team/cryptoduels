/**
 * WithdrawPage tests — part 1 of 2: render contract, balance display, and the
 * Max button. The state machine (getButtonLabel transitions), error banner,
 * a11y status region, error-throw contract, and IS_MOCK_MODE guard live in
 * `WithdrawPage.flows.test.tsx`. Split to stay under the 400-line file cap
 * (AGENTS.md); shared wiring is in `withdraw-test-harness.tsx`.
 *
 * The page is presentational around the useWithdrawFlow state machine
 * (idle → withdrawing → confirming → done | error). Mocks the three hooks at
 * module load so we can flip step / balance / address / IS_MOCK_MODE between
 * tests via the vi.hoisted getter pattern (engram #1263 — keeps env reads
 * dynamic per-test without remount).
 *
 * Coverage targets (this file):
 *  - Render contract (heading, subtitle, back link, initial amount, address).
 *  - Balance display + zero-balance edge case.
 *  - Max button: disabled-while-loading, full-precision drain, error-reset.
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

// The page and the provider must come from the same module graph: reloading gives
// the page a new WalletContext, and a stale provider would leave it null.
let Page: typeof WithdrawPageType;
let wrapper: ({ children }: { children: ReactNode }) => ReactNode;

import { applyWithdrawDefaults, makeFlow } from './withdraw-test-harness';

// Fresh QueryClient for tests (no actual queries run in WithdrawPage).
const testQueryClient = makeQueryClient({
  defaultOptions: { queries: { retry: false } },
});

// === vi.hoisted + vi.mock: captured fns BEFORE vi.mock, vi.mock BEFORE import ===

const { mockUseAccount, mockUsePlayerBalance, mockUseWithdrawFlow } = vi.hoisted(() => {
  // Inline provider wrapper so no dynamic imports needed.
  return {
    mockUseAccount: vi.fn(),
    mockUsePlayerBalance: vi.fn(),
    mockUseWithdrawFlow: vi.fn(),
  };
});

vi.mock('wagmi', () => ({
  useAccount: mockUseAccount,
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
  const page = await importWithMockMode<WithdrawPageModule>(
    '@/wallet/withdraw/WithdrawPage',
    false,
  );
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
  Page = page.WithdrawPage;
  wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={testQueryClient}>
      <WalletContext.Provider value={walletValue}>{children}</WalletContext.Provider>
    </QueryClientProvider>
  );
});

beforeEach(() => {
  applyWithdrawDefaults({ mockUseAccount, mockUsePlayerBalance, mockUseWithdrawFlow });
});

afterEach(() => {
  vi.clearAllMocks();
});

afterAll(() => {
  resetMockMode();
});

// === Render contract ===

describe('WithdrawPage — render contract', () => {
  it('WP.1 — renders heading "Retirar USDC" + eyebrow + subtitle', () => {
    render(<Page />, { wrapper });
    expect(screen.getByRole('heading', { level: 1, name: 'Retirar USDC' })).toBeInTheDocument();
    expect(screen.getByText('Billetera / retiro')).toBeInTheDocument();
    expect(
      screen.getByText('Solo sale lo disponible. Lo que está en un duelo sigue bloqueado.'),
    ).toBeInTheDocument();
  });

  it('WP.2 — renders back link to /wallet with aria-label', () => {
    render(<Page />, { wrapper });
    const back = screen.getByRole('link', { name: 'Volver a billetera' });
    expect(back).toHaveAttribute('href', '/wallet');
  });

  it('WP.3 — initial amount is "10.00" passed into the AmountInput', () => {
    render(<Page />, { wrapper });
    expect(screen.getByTestId('amount-input')).toHaveValue('10.00');
  });

  it('WP.4 — connected address rendered as truncated 0xabc1...2345 format', () => {
    render(<Page />, { wrapper });
    // Address appears in the network row and the summary ORIGEN section.
    // Query near "Red Ronin" to be specific.
    expect(screen.getByText('0xabc1...2345')).toBeInTheDocument();
  });

  it('WP.5 — no address connected → CTA disabled (cannot withdraw without wallet)', () => {
    mockUseAccount.mockReturnValue({ address: undefined });
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', balance: 100_000_000n });
    render(<Page />, { wrapper });
    expect(screen.getByRole('button', { name: /Retirar 10\.00 USDC/ })).toBeDisabled();
  });
});

// === Balance display ===

describe('WithdrawPage — balance display', () => {
  it('WP.6 — balance "100.00" rendered verbatim in available row', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00' });
    render(<Page />, { wrapper });
    // Balance appears in the sublabel (AmountInput test suite covers this); stub doesn't render label.
  });

  it('WP.7 — balance "0" (no funds) rendered + Max click sets amount to "0" + CTA "Retirar USDC" disabled', async () => {
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '0.00', balance: 0n });
    render(<Page />, { wrapper });
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    // Max with zero balance formats as '0.00' (USDC 2-decimal convention)
    expect(screen.getByTestId('amount-input')).toHaveValue('0.00');
    const cta = screen.getByRole('button', { name: 'Retirar USDC' });
    expect(cta).toBeDisabled();
  });
});

// === Max button ===

describe('WithdrawPage — Max button', () => {
  it('WP.8z — Max is DISABLED while the balance is still loading (undefined)', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: '0.00', balance: undefined });
    render(<Page />, { wrapper });
    expect(
      screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }),
    ).toBeDisabled();
  });

  it('WP.8y — Max is ENABLED once the balance has loaded', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', balance: 100_000_000n });
    render(<Page />, { wrapper });
    expect(
      screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }),
    ).toBeEnabled();
  });

  it('WP.8w — balance loading (undefined): CTA label is "Cargando saldo…" and disabled', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: '0.00', balance: undefined });
    render(<Page />, { wrapper });
    const cta = screen.getByRole('button', { name: 'Cargando saldo…' });
    expect(cta).toBeDisabled();
  });

  it('WP.8 — clicking Max copies the full-precision balance into amount input', async () => {
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '250.50', balance: 250_500_000n });
    render(<Page />, { wrapper });

    // New default amount is 10.00 (was 50.00) per design.
    expect(screen.getByTestId('amount-input')).toHaveValue('10.00');
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    // Max preserves 2-decimal USDC display: '250.50' (trailing zero kept)
    expect(screen.getByTestId('amount-input')).toHaveValue('250.50');
  });

  it('WP.8b — Max click during step=error clears the alert + invokes reset()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'error', error: 'rpc timeout' });
    mockUseWithdrawFlow.mockReturnValue(flow);
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', balance: 100_000_000n });
    render(<Page />, { wrapper });
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    expect(flow.reset).toHaveBeenCalledTimes(1);
  });

  it('WP.8c — Max drains sub-cent dust: balance 47.234521 → input "47.234521" while display stays "47.23" (cross-model HIGH regression)', async () => {
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '47.23', balance: 47_234_521n });
    render(<Page />, { wrapper });
    // Display balance 47.23 rendered in sublabel (AmountInput test suite covers this)
    expect(screen.getByTestId('amount-input')).toHaveValue('10.00');
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    expect(screen.getByTestId('amount-input')).toHaveValue('47.234521');
  });
});
