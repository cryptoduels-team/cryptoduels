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

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WithdrawPage } from '@/wallet/withdraw/WithdrawPage';
import { applyWithdrawDefaults, makeFlow } from './withdraw-test-harness';

// === Mocks (vi.hoisted so factories see the captured fns; per-file by design —
// Vitest hoists vi.mock per module, so this wiring cannot move to the harness) ===

const { mockUseAccount, mockUsePlayerBalance, mockUseWithdrawFlow, mockEnv } = vi.hoisted(() => ({
  mockUseAccount: vi.fn(),
  mockUsePlayerBalance: vi.fn(),
  mockUseWithdrawFlow: vi.fn(),
  mockEnv: { IS_MOCK_MODE: false },
}));

vi.mock('wagmi', () => ({
  useAccount: mockUseAccount,
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  usePlayerBalance: mockUsePlayerBalance,
}));

vi.mock('@/wallet/hooks/useWithdrawFlow', () => ({
  useWithdrawFlow: mockUseWithdrawFlow,
}));

vi.mock('@/shared/lib/env', () => ({
  get IS_MOCK_MODE() {
    return mockEnv.IS_MOCK_MODE;
  },
}));

// Async factory + dynamic import is the hoisting-safe way to reference the
// shared stubs from the harness inside a vi.mock factory (the factory runs
// after module init, so the import resolves cleanly).
vi.mock('@/wallet/ui/AmountInput', async () => {
  const { AmountInputStub } = await import('./withdraw-test-harness');
  return { AmountInput: AmountInputStub };
});

vi.mock('@/wallet/ui/QuickAmountPills', async () => {
  const { QuickAmountPillsStub } = await import('./withdraw-test-harness');
  return { QuickAmountPills: QuickAmountPillsStub };
});

beforeEach(() => {
  applyWithdrawDefaults({ mockUseAccount, mockUsePlayerBalance, mockUseWithdrawFlow, mockEnv });
});

afterEach(() => {
  vi.clearAllMocks();
});

// === Render contract ===

describe('WithdrawPage — render contract', () => {
  it('WP.1 — renders heading "Retirar USDC" + subtitle', () => {
    render(<WithdrawPage />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Retirar USDC' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Fondos enviados directamente a tu billetera')).toBeInTheDocument();
  });

  it('WP.2 — renders back link to /wallet with aria-label', () => {
    render(<WithdrawPage />);
    const back = screen.getByRole('link', { name: 'Volver a billetera' });
    expect(back).toHaveAttribute('href', '/wallet');
  });

  it('WP.3 — initial amount is "50.00" passed into the AmountInput', () => {
    render(<WithdrawPage />);
    expect(screen.getByTestId('amount-input')).toHaveValue('50.00');
  });

  it('WP.4 — connected address rendered as truncated 0xabcd…2345 format', () => {
    render(<WithdrawPage />);
    // truncateAddress collapses middle hex chars; the truncated form contains
    // the address prefix and a tail.
    expect(screen.getByText(/0xabc1/)).toBeInTheDocument();
  });

  it('WP.5 — no address connected → "Sin billetera conectada" + helper text + CTA disabled', () => {
    // R3 cross-model HIGH (magic-string fallback): production no longer
    // renders the fake "0x0000...0000" placeholder which could be mistaken
    // for a real zero-address destination. Renders human-readable Spanish
    // text + the CTA is disabled to prevent a disconnected user from
    // submitting (which would error downstream in the hook anyway).
    mockUseAccount.mockReturnValue({ address: undefined });
    render(<WithdrawPage />);
    expect(screen.getByText('Sin billetera conectada')).toBeInTheDocument();
    expect(screen.getByText('Conecta tu billetera para retirar')).toBeInTheDocument();
    expect(screen.queryByText('0x0000...0000')).not.toBeInTheDocument();
    // CTA is disabled when address is undefined (engram bugfix gate).
    expect(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ })).toBeDisabled();
  });
});

// === Balance display ===

describe('WithdrawPage — balance display', () => {
  // NOTE: usePlayerBalance.formatted is guaranteed string by hook contract
  // (apps/web/src/wallet/hooks/usePlayerBalance.ts:147 — the `?? '0'` lives
  // inside the hook). The previous WP.6 test mocked `formatted: undefined`
  // which exercised a defensive branch that was unreachable from production.
  // Removed in R3 — cross-model CRITICAL.

  it('WP.6 — balance "100.00" rendered verbatim in available row', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00' });
    render(<WithdrawPage />);
    expect(screen.getByText('100.00')).toBeInTheDocument();
  });

  it('WP.7 — balance "0" (no funds) rendered + Max click sets amount to "0" + CTA "Retirar USDC" disabled', async () => {
    // R3 cross-model MEDIUM (zero-balance Max edge case): user with no funds
    // clicks Max — input shows "0", hasAmount evaluates false (isPositiveUSDC),
    // CTA falls back to the "Retirar USDC" label without a figure AND is
    // disabled. Locks the empty-balance UX contract.
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '0.00', balance: 0n });
    render(<WithdrawPage />);
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    expect(screen.getByTestId('amount-input')).toHaveValue('0');
    const cta = screen.getByRole('button', { name: 'Retirar USDC' });
    expect(cta).toBeDisabled();
  });
});

// === Max button ===

describe('WithdrawPage — Max button', () => {
  it('WP.8z — Max is DISABLED while the balance is still loading (undefined)', () => {
    // usePlayerBalance returns balance=undefined while the on-chain read is in
    // flight. Clicking Max then would set the amount to "0" (maxBalance falls
    // back to '0'), disabling the withdraw CTA until the user re-enters an
    // amount. Disabling Max during load prevents that footgun AND makes the
    // E2E withdraw step wait for balance before clicking (Playwright .click
    // waits for enabled). Engram bugfix/withdraw-max-during-balance-load.
    mockUsePlayerBalance.mockReturnValue({ formatted: '0.00', balance: undefined });
    render(<WithdrawPage />);
    expect(
      screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }),
    ).toBeDisabled();
  });

  it('WP.8y — Max is ENABLED once the balance has loaded', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', balance: 100_000_000n });
    render(<WithdrawPage />);
    expect(
      screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }),
    ).toBeEnabled();
  });

  it('WP.8w — balance loading (undefined): CTA label is "Cargando saldo…" and disabled', () => {
    // While the on-chain balance read is in flight (balance===undefined),
    // maxBalance falls back to '0', so the default 50.00 amount evaluates as
    // exceedsBalance — which previously surfaced a misleading "Saldo
    // insuficiente" label on the CTA. The CTA must instead show "Cargando
    // saldo…" and stay disabled until the balance resolves. The disabled gate
    // also lists balanceLoading explicitly so the contract survives a future
    // change to the exceedsBalance logic. Engram tech-debt/wallet/withdraw-page-polish.
    mockUsePlayerBalance.mockReturnValue({ formatted: '0.00', balance: undefined });
    render(<WithdrawPage />);
    const cta = screen.getByRole('button', { name: 'Cargando saldo…' });
    expect(cta).toBeDisabled();
  });

  it('WP.8 — clicking Max copies the full-precision balance into amount input', async () => {
    // Max sources the raw bigint balance (full 6-decimal precision via
    // formatUnits), NOT the truncated 2-decimal display string. For a clean
    // 250.5 balance the trailing zeros are trimmed → "250.5".
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '250.50', balance: 250_500_000n });
    render(<WithdrawPage />);

    expect(screen.getByTestId('amount-input')).toHaveValue('50.00');
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    expect(screen.getByTestId('amount-input')).toHaveValue('250.5');
  });

  it('WP.8b — Max click during step=error clears the alert + invokes reset()', async () => {
    // R3 cross-model MEDIUM (handleMax error-reset): if the user clicks Max
    // after a failed withdraw, the stale alert + "Reintentar" label confuse
    // them while they choose a new amount. Production now calls reset() when
    // step === 'error', dismissing the error and putting CTA back to idle.
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'error', error: 'rpc timeout' });
    mockUseWithdrawFlow.mockReturnValue(flow);
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', balance: 100_000_000n });
    render(<WithdrawPage />);
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    expect(flow.reset).toHaveBeenCalledTimes(1);
  });

  it('WP.8c — Max drains sub-cent dust: balance 47.234521 → input "47.234521" while display stays "47.23" (cross-model HIGH regression)', async () => {
    // engram tech-debt/wallet-balance-zero-display follow-up: usePlayerBalance.formatted
    // is now truncated to 2 decimals for a clean headline. The Max button must
    // still drain the FULL vault balance including sub-cent dust (e.g. duel-payout
    // remainders), so it sources the raw bigint via formatUnits — NOT the 2-decimal
    // display. This pins the separation: headline truncated, Max full-precision.
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '47.23', balance: 47_234_521n });
    render(<WithdrawPage />);
    // Headline available row shows the clean truncated value.
    expect(screen.getByText('47.23')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    // Max copies the exact withdrawable amount, dust included.
    expect(screen.getByTestId('amount-input')).toHaveValue('47.234521');
  });
});
