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
import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeQueryClient } from '@/shared/lib/query-client';

// Fresh QueryClient for tests (no actual queries run in WalletOverviewInner).
const testQueryClient = makeQueryClient({
  defaultOptions: { queries: { retry: false } },
});

// Mutable holders for per-test toggling. vi.hoisted lifts above auto-hoisted vi.mock.
const { mockHookReturn } = vi.hoisted(() => ({
  mockHookReturn: { formatted: '0.00' as string },
}));

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as const }),
  useBlockNumber: () => ({ data: undefined, isLoading: false }),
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
import type { WalletOverviewInner as WalletOverviewInnerType } from '@/wallet/balance/WalletOverviewInner';

type WalletOverviewInnerModule = { WalletOverviewInner: typeof WalletOverviewInnerType };

// Synchronous wrapper: QueryClientProvider for wagmi internals.
// WalletOverviewInner only calls useAccount (mocked), not useWallet().
function testWrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={testQueryClient}>{children}</QueryClientProvider>;
}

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
    render(<WalletOverviewInnerMock />, { wrapper: testWrapper });

    // 250.00 appears in the BalanceCard (total + the DISPONIBLE tile
    // that mirrors the same read while escrow stays unwired).
    expect(screen.getAllByText('250.00').length).toBeGreaterThanOrEqual(1);
  }, 20_000);

  it('WO.2 — real mode uses hook formatted balance', async () => {
    mockHookReturn.formatted = '42.50';
    const { WalletOverviewInner: WalletOverviewInnerLive } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        false,
      );
    render(<WalletOverviewInnerLive />, { wrapper: testWrapper });

    // Total + DISPONIBLE mirror the same read
    expect(screen.getAllByText('42.50').length).toBeGreaterThanOrEqual(1);
  }, 20_000);

  it('WO.3 — real mode with "0.00" hook value renders consistent zero balance', async () => {
    mockHookReturn.formatted = '0.00';
    const { WalletOverviewInner: WalletOverviewInnerLive } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        false,
      );
    render(<WalletOverviewInnerLive />, { wrapper: testWrapper });

    // The hook now guarantees '0.00' for zero/undefined balances (formatUSDC
    // unifies the display contract across WalletOverview, EscrowCard, and
    // MockWalletProvider). Closes engram tech-debt/wallet-balance-zero-display.
    expect(screen.getByText(/≈ \$0\.00 USD/)).toBeInTheDocument();
  }, 20_000);

  it('WO.4 — renders the eyebrow "Billetera · Ronin" label', async () => {
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    render(<WalletOverviewInnerMock />, { wrapper: testWrapper });
    expect(screen.getByText('Billetera · Ronin')).toBeInTheDocument();
  }, 20_000);

  it('WO.5 — renders heading h1', async () => {
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    render(<WalletOverviewInnerMock />, { wrapper: testWrapper });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Tu saldo, sin letra pequeña.' }),
    ).toBeInTheDocument();
  }, 20_000);

  it('WO.5b — renders subtitle under h1', async () => {
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    render(<WalletOverviewInnerMock />, { wrapper: testWrapper });
    expect(
      screen.getByText('El saldo vive en el contrato. El backend solo lo muestra.'),
    ).toBeInTheDocument();
  }, 20_000);

  it('WO.5c — renders the trust note about on-chain withdrawal', async () => {
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    render(<WalletOverviewInnerMock />, { wrapper: testWrapper });
    expect(
      screen.getByText(
        'Puedes retirar aunque el backend esté caído: la función withdraw del contrato no depende de nosotros.',
      ),
    ).toBeInTheDocument();
  }, 20_000);

  it('WO.5d — renders the Ticker with "En juego" and "En retiro" labels', async () => {
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    render(<WalletOverviewInnerMock />, { wrapper: testWrapper });
    expect(screen.getByText(/En juego/)).toBeInTheDocument();
    expect(screen.getByText('En retiro')).toBeInTheDocument();
  }, 20_000);

  it('WO.6 — composes BalanceCard + StatsCard + TransactionList (mock mode shows 8 txs, production shows empty state)', async () => {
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
    render(<WalletOverviewInnerMock />, { wrapper: testWrapper });

    // BalanceCard renders "SALDO TOTAL" and the total balance
    expect(screen.getByText('SALDO TOTAL')).toBeInTheDocument();

    // BalanceCard renders internal breakdown tiles
    expect(screen.getByText('DISPONIBLE')).toBeInTheDocument();
    // Tiles without a real source are OMITTED (S5): no fabricated zeros next
    // to a real total.
    expect(screen.queryByText('EN JUEGO (CUSTODIA)')).not.toBeInTheDocument();
    expect(screen.queryByText('EN RETIRO')).not.toBeInTheDocument();

    // StatsCard renders the 30-day stats header
    expect(screen.getByText('Últimos 30 días')).toBeInTheDocument();

    // TransactionList stub receives the lazily-loaded mock txs (8 items)
    await waitFor(() =>
      expect(screen.getByTestId('tx-list')).toHaveAttribute('data-tx-count', '8'),
    );
  }, 20_000);
});

describe('WalletOverview — frame 07 body geometry', () => {
  it('WO.6b — gap 18 and padding [26, 64] as the frame demands', async () => {
    const { WalletOverviewInner: WalletOverviewInnerMock } =
      await importWithMockMode<WalletOverviewInnerModule>(
        '@/wallet/balance/WalletOverviewInner',
        true,
      );
    const { container } = render(<WalletOverviewInnerMock />, { wrapper: testWrapper });
    const body = container.querySelector('[class*="max-w-[1280px]"]');
    // Frame 07 Body: gap 18, padding 26 vertical and 64 horizontal at large
    // widths; phones keep their compact padding (frame 19). jsdom does no
    // layout, so the classes carry the contract (spec S6).
    expect(body).not.toBeNull();
    expect(body).toHaveClass('gap-[18px]', 'py-[26px]', 'lg:px-16');
  }, 20_000);
});

afterAll(() => {
  resetMockMode();
});
