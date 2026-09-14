/**
 * WalletOverview tests — IS_MOCK_MODE branches + composition.
 *
 * The component switches `displayBalance` based on IS_MOCK_MODE (mock → static
 * '250.00', real → hook formatted value, guaranteed '0.00' for zero/undefined
 * by the hook). Both branches tested via a mutable hoisted mock holder so
 * per-test toggling works.
 */

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mutable holders for per-test toggling. vi.hoisted lifts above auto-hoisted vi.mock.
const { mockEnv, mockHookReturn } = vi.hoisted(() => ({
  mockEnv: { IS_MOCK_MODE: true },
  mockHookReturn: { formatted: '0.00' as string },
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

import { WalletOverviewInner } from '@/wallet/balance/WalletOverviewInner';

describe('WalletOverview', () => {
  beforeEach(() => {
    // Reset to default (mock mode) before each test
    mockEnv.IS_MOCK_MODE = true;
    mockHookReturn.formatted = '0.00';
  });

  it('WO.1 — mock mode shows static "250.00" balance regardless of hook value', () => {
    mockEnv.IS_MOCK_MODE = true;
    mockHookReturn.formatted = '999.99'; // hook would return this in real mode
    render(<WalletOverviewInner />);

    // 250.00 appears in the BalanceCard. (Note: a "0.00" also appears in EscrowCard;
    // we assert the specific mock balance is rendered.)
    expect(screen.getByText('250.00')).toBeInTheDocument();
  });

  it('WO.2 — real mode uses hook formatted balance', () => {
    mockEnv.IS_MOCK_MODE = false;
    mockHookReturn.formatted = '42.50';
    render(<WalletOverviewInner />);

    expect(screen.getByText('42.50')).toBeInTheDocument();
  });

  it('WO.3 — real mode with "0.00" hook value renders consistent zero balance', () => {
    mockEnv.IS_MOCK_MODE = false;
    mockHookReturn.formatted = '0.00';
    render(<WalletOverviewInner />);

    // The hook now guarantees '0.00' for zero/undefined balances (formatUSDC
    // unifies the display contract across WalletOverview, EscrowCard, and
    // MockWalletProvider). Closes engram tech-debt/wallet-balance-zero-display.
    expect(screen.getByText(/≈ \$0\.00 USD/)).toBeInTheDocument();
  });

  it('WO.4 — renders the EyebrowBadge "Tu billetera" label', () => {
    render(<WalletOverviewInner />);
    expect(screen.getByText('Tu billetera')).toBeInTheDocument();
  });

  it('WO.5 — renders Balance heading h1', () => {
    render(<WalletOverviewInner />);
    expect(screen.getByRole('heading', { level: 1, name: 'Balance' })).toBeInTheDocument();
  });

  it('WO.6 — composes BalanceCard + EscrowCard + TransactionList (history lives at /history, NOT wallet page)', () => {
    // Architectural decision (R3 cross-model HIGH 92%): WalletOverview.tsx:46 passes
    // `transactions={[]}` hardcoded by DESIGN. The wallet page shows an empty state
    // with a "Ver todo el historial" link to /history (rendered by TransactionList
    // when transactions.length > 0 — empty state has its own messaging). Mock
    // transactions exist in MockWalletProvider but consume in /history, NOT here.
    //
    // This is NOT pinning a defect: the contract is "wallet page = balance +
    // escrow + empty-state transaction stub". If product changes that decision,
    // update WalletOverview to consume useWallet().transactions AND update this
    // test. Current behavior is intentional MVP.
    render(<WalletOverviewInner />);

    // EscrowCard is rendered (its "En escrow" label appears)
    expect(screen.getByText('En escrow')).toBeInTheDocument();

    // TransactionList stub receives empty array (architectural decision above)
    const txList = screen.getByTestId('tx-list');
    expect(txList).toBeInTheDocument();
    expect(txList).toHaveAttribute('data-tx-count', '0');
  });
});
