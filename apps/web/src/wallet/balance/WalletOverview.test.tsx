/**
 * WalletOverview tests — IS_MOCK_MODE branches + composition.
 *
 * The component switches `displayBalance` based on IS_MOCK_MODE (mock → static
 * '250.00', real → hook formatted value, guaranteed '0.00' for zero/undefined
 * by the hook). Both branches tested via a mutable hoisted mock holder so
 * per-test toggling works.
 *
 * NOTE: WalletOverviewInner does NOT call useWallet(), so it does NOT need
 * MockWalletProvider. It only needs wagmi (useAccount) which is mocked here.
 * A QueryClientProvider is needed by wagmi's internals.
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeQueryClient } from '@/shared/lib/query-client';

// Fresh QueryClient for tests (no actual queries run in WalletOverviewInner).
const testQueryClient = makeQueryClient({
  defaultOptions: { queries: { retry: false } },
});

// Mutable holders for per-test toggling. vi.hoisted lifts above auto-hoisted vi.mock.
const { mockEnv, mockHookReturn } = vi.hoisted(() => ({
  mockEnv: { IS_MOCK_MODE: true },
  mockHookReturn: { formatted: '0.00' as string },
}));

vi.mock('@/shared/lib/env', async (importOriginal) => ({
  // Spread the real module so every export it gains stays available to the
  // component under test. Enumerating only the exports this test overrides is
  // what let a new export (assertMockMode) break unrelated suites silently.
  ...(await importOriginal<typeof import('@/shared/lib/env')>()),
  get IS_MOCK_MODE() {
    return mockEnv.IS_MOCK_MODE;
  },
}));

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as const }),
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  usePlayerBalance: () => ({
    formatted: mockHookReturn.formatted,
    balance: undefined,
    isLoading: false,
    error: null,
    refetch: () => Promise.resolve(),
    queryClient: undefined,
  }),
  isPlayerBalanceQuery: () => true,
  isUsdcBalanceQuery: () => true,
  isAllowanceQuery: () => true,
}));

// Stub TransactionList children-rendering deps to keep this test focused on WalletOverview's logic.
vi.mock('@/wallet/balance/TransactionList', () => ({
  TransactionList: ({ transactions }: { transactions: unknown[] }) => (
    <div data-testid="tx-list" data-tx-count={transactions.length} />
  ),
}));

import { WalletOverviewInner } from '@/wallet/balance/WalletOverviewInner';

// Synchronous wrapper: QueryClientProvider for wagmi internals.
// WalletOverviewInner only calls useAccount (mocked), not useWallet().
function testWrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={testQueryClient}>{children}</QueryClientProvider>;
}

describe('WalletOverview', () => {
  beforeEach(() => {
    // Reset to default (mock mode) before each test
    mockEnv.IS_MOCK_MODE = true;
    mockHookReturn.formatted = '0.00';
  });

  it('WO.1 — mock mode shows static "250.00" balance regardless of hook value', () => {
    mockEnv.IS_MOCK_MODE = true;
    mockHookReturn.formatted = '999.99'; // hook would return this in real mode
    render(<WalletOverviewInner />, { wrapper: testWrapper });

    // 250.00 appears in the BalanceCard. (Note: a "0.00" also appears in EscrowCard;
    // we assert the specific mock balance is rendered.)
    expect(screen.getByText('250.00')).toBeInTheDocument();
  });

  it('WO.2 — real mode uses hook formatted balance', () => {
    mockEnv.IS_MOCK_MODE = false;
    mockHookReturn.formatted = '42.50';
    render(<WalletOverviewInner />, { wrapper: testWrapper });

    expect(screen.getByText('42.50')).toBeInTheDocument();
  });

  it('WO.3 — real mode with "0.00" hook value renders consistent zero balance', () => {
    mockEnv.IS_MOCK_MODE = false;
    mockHookReturn.formatted = '0.00';
    render(<WalletOverviewInner />, { wrapper: testWrapper });

    // The hook now guarantees '0.00' for zero/undefined balances (formatUSDC
    // unifies the display contract across WalletOverview, EscrowCard, and
    // MockWalletProvider). Closes engram tech-debt/wallet-balance-zero-display.
    expect(screen.getByText(/≈ \$0\.00 USD/)).toBeInTheDocument();
  });

  it('WO.4 — renders the EyebrowBadge "Tu billetera" label', () => {
    render(<WalletOverviewInner />, { wrapper: testWrapper });
    expect(screen.getByText('Tu billetera')).toBeInTheDocument();
  });

  it('WO.5 — renders Balance heading h1', () => {
    render(<WalletOverviewInner />, { wrapper: testWrapper });
    expect(screen.getByRole('heading', { level: 1, name: 'Balance' })).toBeInTheDocument();
  });

  it('WO.6 — composes BalanceCard + EscrowCard + TransactionList (mock mode shows 8 txs, production shows empty state)', () => {
    // Architectural decision (R3 cross-model HIGH 92%): WalletOverviewInner.tsx:46
    // passes MOCK_TRANSACTIONS when IS_MOCK_MODE (mock mode surfaces 8 mock txs so
    // developers see activity during local dev). Production mode passes [] (empty
    // state with "Ver todo el historial" link to /history).
    render(<WalletOverviewInner />, { wrapper: testWrapper });

    // EscrowCard is rendered (its "En escrow" label appears)
    expect(screen.getByText('En escrow')).toBeInTheDocument();

    // TransactionList stub receives MOCK_TRANSACTIONS (8 items) in mock mode
    const txList = screen.getByTestId('tx-list');
    expect(txList).toBeInTheDocument();
    expect(txList).toHaveAttribute('data-tx-count', '8');
  });
});
