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

  it('WO.3 — real mode with undefined balance falls back to "0" (tech-debt: inconsistent vs "0.00" elsewhere)', () => {
    mockEnv.IS_MOCK_MODE = false;
    mockHookReturn.formatted = undefined;
    render(<WalletOverview />);

    // The fallback path: `displayBalance = balance ?? '0'`. The "0" (no decimals)
    // visually diverges from "0.00" used by EscrowCard and MockWalletProvider.
    // R3 cross-model HIGH (88% confidence) flagged this as inconsistency.
    //
    // Root-cause fix is in usePlayerBalance.ts (hook should return '0.00' via
    // formatUnits(0n, 6) consistently when balance reads as 0). Deferred to a
    // dedicated PR to avoid scope creep here. This test pins the CURRENT contract
    // honestly — when the fix lands, update this expectation to '≈ $0.00 USD'.
    // See engram tech-debt/wallet-balance-zero-display.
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
    render(<WalletOverview />);

    // EscrowCard is rendered (its "En escrow" label appears)
    expect(screen.getByText('En escrow')).toBeInTheDocument();

    // TransactionList stub receives empty array (architectural decision above)
    const txList = screen.getByTestId('tx-list');
    expect(txList).toBeInTheDocument();
    expect(txList).toHaveAttribute('data-tx-count', '0');
  });
});
