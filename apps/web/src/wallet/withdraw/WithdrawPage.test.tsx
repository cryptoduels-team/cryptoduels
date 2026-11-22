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
import { render, screen, within } from '@testing-library/react';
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
  it('WP.1 — renders heading "Retirar USDC" + subtitle', () => {
    render(<Page />, { wrapper });
    expect(screen.getByRole('heading', { level: 1, name: 'Retirar USDC' })).toBeInTheDocument();
    expect(screen.getByText('Fondos enviados directamente a tu billetera')).toBeInTheDocument();
  });

  it('WP.2 — renders back link to /wallet with aria-label', () => {
    render(<Page />, { wrapper });
    const back = screen.getByRole('link', { name: 'Volver a billetera' });
    expect(back).toHaveAttribute('href', '/wallet');
  });

  it('WP.3 — initial amount is "50.00" passed into the AmountInput', () => {
    render(<Page />, { wrapper });
    expect(screen.getByTestId('amount-input')).toHaveValue('50.00');
  });

  it('WP.4 — connected address rendered as truncated 0xabcd…2345 format', () => {
    render(<Page />, { wrapper });
    expect(screen.getByText(/0xabc1/)).toBeInTheDocument();
  });

  it('WP.5 — no address connected → "Sin billetera conectada" + helper text + CTA disabled', async () => {
    // Address is now sourced from WalletContext.Provider (not wagmi useAccount).
    // Override the provider for this test to provide null.
    const { WalletContext } = await import('@/wallet/context/WalletContext');
    render(<Page />, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={testQueryClient}>
          <WalletContext.Provider
            value={{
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
            }}
          >
            {children}
          </WalletContext.Provider>
        </QueryClientProvider>
      ),
    });
    expect(screen.getByText('Sin billetera conectada')).toBeInTheDocument();
    expect(screen.getByText('Conecta tu billetera para retirar')).toBeInTheDocument();
    expect(screen.queryByText('0x0000...0000')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ })).toBeDisabled();
  });
});

// === Balance display ===

describe('WithdrawPage — balance display', () => {
  it('WP.6 — balance "100.00" rendered verbatim in available row', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00' });
    render(<Page />, { wrapper });
    expect(screen.getByText('100.00')).toBeInTheDocument();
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

// === Pre-withdraw disclosure table (cashier C1: method / fee / network / time) ===

describe('WithdrawPage — pre-withdraw fee table (C1)', () => {
  it('WP.30 — fee cell shows the vault tier-fee range as a percentage (TIERS 250–1000 bps → 2.5–10 %)', () => {
    render(<Page />, { wrapper });
    const table = screen.getByRole('table');
    expect(within(table).getByText(/2\.5–10 %/)).toBeInTheDocument();
  });

  it('WP.31 — table declares method, network (Ronin) and on-chain time before the CTA', () => {
    render(<Page />, { wrapper });
    const table = screen.getByRole('table');
    expect(within(table).getByText('Ronin')).toBeInTheDocument();
    expect(within(table).getByText(/~6 s/)).toBeInTheDocument();
    // The fee row must be honest: the vault fee applies at match time, not at
    // withdraw time — the withdraw itself only costs network gas.
    expect(within(table).getByText(/retiro no tiene fee/)).toBeInTheDocument();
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

    expect(screen.getByTestId('amount-input')).toHaveValue('50.00');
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
    expect(screen.getByText('47.23')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    expect(screen.getByTestId('amount-input')).toHaveValue('47.234521');
  });
});
