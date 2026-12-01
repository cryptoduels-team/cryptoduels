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

import { render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WalletContextValue } from '@/wallet/context/WalletContext';

// Mutable holders for per-test toggling. vi.hoisted lifts above auto-hoisted vi.mock.
const { mockHookReturn } = vi.hoisted(() => ({
  mockHookReturn: { formatted: '0.00' as string },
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

import { importWithMockMode, resetMockMode } from '@/test/mock-mode';
import { loadWalletWrapper } from '@/test/wallet-context';
import type { WalletOverviewInner as WalletOverviewInnerType } from '@/wallet/balance/WalletOverviewInner';

type WalletOverviewInnerModule = { WalletOverviewInner: typeof WalletOverviewInnerType };

// Synchronous wrapper: QueryClientProvider for wagmi internals + WalletContext
// for useWallet() reads (address, isConnected, etc.).
// NOTE: importWithMockMode reloads the module, so the WalletContext is
// obtained AFTER the reload — see loadWalletWrapper below.
const testWalletValue: WalletContextValue = {
  address: '0xabc1234567890abcdef1234567890abcdef12345',
  isConnected: true,
  balance: '0.00',
  escrowBalance: '0.00',
  transactions: [],
  isConnecting: false,
  connect: async () => {},
  disconnect: () => {},
  openConnectModal: () => {},
  closeConnectModal: () => {},
  isConnectModalOpen: false,
};
describe('WalletOverview', () => {
  beforeEach(() => {
    // Reset to default (mock mode) before each test
    mockHookReturn.formatted = '0.00';
  });

  it('WO.1 — mock mode shows static "250.00" balance regardless of hook value', async () => {
    mockHookReturn.formatted = '999.99'; // hook would return this in real mode
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    const walletWrapper = await loadWalletWrapper({
      address: testWalletValue.address,
      isConnected: true,
    });
    render(<WalletOverviewInnerMock />, { wrapper: walletWrapper });

    // 250.00 appears in the BalanceCard. (Note: a "0.00" also appears in EscrowCard;
    // we assert the specific mock balance is rendered.)
    expect(screen.getByText('250.00')).toBeInTheDocument();
  }, 20_000);

  it('WO.2 — real mode uses hook formatted balance', async () => {
    mockHookReturn.formatted = '42.50';
    const { WalletOverviewInner: WalletOverviewInnerLive } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        false,
      );
    const walletWrapper = await loadWalletWrapper({
      address: testWalletValue.address,
      isConnected: true,
    });
    render(<WalletOverviewInnerLive />, { wrapper: walletWrapper });

    expect(screen.getByText('42.50')).toBeInTheDocument();
  }, 20_000);

  it('WO.3 — real mode with "0.00" hook value renders consistent zero balance', async () => {
    mockHookReturn.formatted = '0.00';
    const { WalletOverviewInner: WalletOverviewInnerLive } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        false,
      );
    const walletWrapper = await loadWalletWrapper({
      address: testWalletValue.address,
      isConnected: true,
    });
    render(<WalletOverviewInnerLive />, { wrapper: walletWrapper });

    // The hook now guarantees '0.00' for zero/undefined balances (formatUSDC
    // unifies the display contract across WalletOverview, EscrowCard, and
    // MockWalletProvider). Closes engram tech-debt/wallet-balance-zero-display.
    expect(screen.getByText(/≈ \$0\.00 USD/)).toBeInTheDocument();
  }, 20_000);

  it('WO.4 — no kicker above the Balance h1 (eyebrow ban: heading speaks)', async () => {
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    const walletWrapper = await loadWalletWrapper({
      address: testWalletValue.address,
      isConnected: true,
    });
    render(<WalletOverviewInnerMock />, { wrapper: walletWrapper });
    expect(screen.queryByText('Tu billetera')).not.toBeInTheDocument();
  }, 20_000);

  it('WO.5 — renders Balance heading h1', async () => {
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    const walletWrapper = await loadWalletWrapper({
      address: testWalletValue.address,
      isConnected: true,
    });
    render(<WalletOverviewInnerMock />, { wrapper: walletWrapper });
    expect(screen.getByRole('heading', { level: 1, name: 'Balance' })).toBeInTheDocument();
  }, 20_000);

  it('WO.6 — composes BalanceCard + EscrowCard + TransactionList (mock mode shows 8 txs, production shows empty state)', async () => {
    // Architectural decision (R3 cross-model HIGH 92%): WalletOverviewInner passes
    // the mock transactions when IS_MOCK_MODE (8 mock txs so developers see
    // activity during local dev). Production mode passes [] (empty state with
    // "Ver todo el historial" link to /history).
    //
    // Security note (production console fix): the mock module carries an
    // assertMockMode() module-scope guard, so it MUST be loaded lazily via
    // dynamic import — the transactions arrive one microtask after mount.
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    const walletWrapper = await loadWalletWrapper({
      address: testWalletValue.address,
      isConnected: true,
    });
    render(<WalletOverviewInnerMock />, { wrapper: walletWrapper });

    // EscrowCard is rendered (its "En escrow" label appears)
    expect(screen.getByText('En escrow')).toBeInTheDocument();

    // TransactionList stub receives the lazily-loaded mock txs (8 items)
    await waitFor(() =>
      expect(screen.getByTestId('tx-list')).toHaveAttribute('data-tx-count', '8'),
    );
  }, 20_000);
});

afterAll(() => {
  resetMockMode();
});
