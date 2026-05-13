/**
 * WalletOverview tests — IS_MOCK_MODE branches + composition.
 *
 * The component switches `displayBalance` based on IS_MOCK_MODE (mock → static
 * '250.00', real → hook formatted value with '0' fallback). Both branches
 * tested via a mutable hoisted mock holder so per-test toggling works.
 */

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mutable holders for per-test toggling. vi.hoisted lifts above auto-hoisted vi.mock.
const { mockEnv, mockHookReturn } = vi.hoisted(() => ({
  mockEnv: { IS_MOCK_MODE: true },
  mockHookReturn: { formatted: '0' as string | undefined },
}));

vi.mock('@/shared/lib/env', () => ({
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

import { WalletOverview } from '@/wallet/balance/WalletOverview';

describe('WalletOverview', () => {
  beforeEach(() => {
    // Reset to default (mock mode) before each test
    mockEnv.IS_MOCK_MODE = true;
    mockHookReturn.formatted = '0';
  });

  it('WO.1 — mock mode shows static "250.00" balance regardless of hook value', () => {
    mockEnv.IS_MOCK_MODE = true;
    mockHookReturn.formatted = '999.99'; // hook would return this in real mode
    render(<WalletOverview />);

    // 250.00 appears in the BalanceCard. (Note: a "0.00" also appears in EscrowCard;
    // we assert the specific mock balance is rendered.)
    expect(screen.getByText('250.00')).toBeInTheDocument();
  });

  it('WO.2 — real mode uses hook formatted balance', () => {
    mockEnv.IS_MOCK_MODE = false;
    mockHookReturn.formatted = '42.50';
    render(<WalletOverview />);

    expect(screen.getByText('42.50')).toBeInTheDocument();
  });

  it('WO.3 — real mode with undefined balance falls back to "0"', () => {
    mockEnv.IS_MOCK_MODE = false;
    mockHookReturn.formatted = undefined;
    render(<WalletOverview />);

    // The fallback path: `displayBalance = balance ?? '0'`. In the BalanceCard
    // the "0" is rendered as the balance value (alongside "0.00" from EscrowCard).
    // We query both Balance + USD subtitle which includes the balance: "≈ $0 USD".
    expect(screen.getByText(/≈ \$0 USD/)).toBeInTheDocument();
  });

  it('WO.4 — renders the EyebrowBadge "Tu Billetera" label', () => {
    render(<WalletOverview />);
    expect(screen.getByText('Tu Billetera')).toBeInTheDocument();
  });

  it('WO.5 — renders Balance heading h1', () => {
    render(<WalletOverview />);
    expect(screen.getByRole('heading', { level: 1, name: 'Balance' })).toBeInTheDocument();
  });

  it('WO.6 — composes BalanceCard + EscrowCard + TransactionList with empty transactions', () => {
    render(<WalletOverview />);

    // EscrowCard is rendered (its "En escrow" label appears)
    expect(screen.getByText('En escrow')).toBeInTheDocument();

    // TransactionList is rendered with empty transactions (MVP: history not wired)
    const txList = screen.getByTestId('tx-list');
    expect(txList).toBeInTheDocument();
    expect(txList).toHaveAttribute('data-tx-count', '0');
  });
});
