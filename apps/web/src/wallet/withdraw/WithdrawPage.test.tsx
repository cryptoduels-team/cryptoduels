/**
 * WithdrawPage tests — wallet → bank exit flow. The page is presentational
 * around the useWithdrawFlow state machine (idle → withdrawing → confirming →
 * done | error). Mocks the three hooks at module load so we can flip step /
 * balance / address / IS_MOCK_MODE between tests via the vi.hoisted getter
 * pattern (engram #1263 — keeps env reads dynamic per-test without remount).
 *
 * Coverage targets:
 *  - Render contract (heading, subtitle, back link, initial amount, address).
 *  - Balance fallback (null → '0').
 *  - Max button copies balance into amount.
 *  - getButtonLabel ternary chain (idle / hasAmount / exceedsBalance / done /
 *    error / withdrawing / confirming).
 *  - CTA disabled gate (!hasAmount || exceedsBalance || isBusy).
 *  - reset() called when CTA clicked at step=done or step=error.
 *  - IS_MOCK_MODE=true short-circuits withdraw() — guards production-leak
 *    contract.
 *  - withdrawError → role=alert.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WithdrawPage } from '@/wallet/withdraw/WithdrawPage';

// === Mocks (vi.hoisted so factories see the captured fns) ===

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

// AmountInput + QuickAmountPills are pure presentational and tested at 100%
// in their own files (AmountInput.test.tsx WO.1-WO.14, QuickAmountPills.test.tsx
// QP.1-QP.10). Mock them as observable stubs so the page-level test can
// isolate the page logic from the sub-component DOM.
//
// CONTRACT GAP (R3 cross-model MEDIUM): the integration between the page and
// these sub-components (does AmountInput.onChange flow into setAmount; does
// QuickAmountPills.onSelect fire setAmount) is NOT verified here. The risk
// is that a future API change to AmountInput (e.g., adding a second arg to
// onChange) would not surface at this level. Integration is covered by
// Playwright E2E `connect → deposit → duel → withdraw` flow.
vi.mock('@/wallet/ui/AmountInput', () => ({
  AmountInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input
      data-testid="amount-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('@/wallet/ui/QuickAmountPills', () => ({
  QuickAmountPills: ({
    amounts,
    onSelect,
  }: {
    amounts: readonly string[];
    onSelect: (v: string) => void;
  }) => (
    <div data-testid="quick-pills">
      {amounts.map((a) => (
        <button key={a} type="button" onClick={() => onSelect(a)}>
          pill-{a}
        </button>
      ))}
    </div>
  ),
}));

// === Factories ===

interface FlowState {
  step: 'idle' | 'withdrawing' | 'confirming' | 'done' | 'error';
  error: string | null;
  txHash: undefined;
  confirmedAmount: undefined;
  isBusy: boolean;
  withdraw: ReturnType<typeof vi.fn>;
  reset: ReturnType<typeof vi.fn>;
}

function makeFlow(overrides: Partial<FlowState> = {}): FlowState {
  return {
    step: 'idle',
    error: null,
    txHash: undefined,
    confirmedAmount: undefined,
    isBusy: false,
    withdraw: vi.fn().mockResolvedValue(undefined),
    reset: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  mockUseAccount.mockReturnValue({ address: '0xabc1234567890abcdef1234567890abcdef12345' });
  mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', balance: 100_000_000n });
  mockUseWithdrawFlow.mockReturnValue(makeFlow());
  mockEnv.IS_MOCK_MODE = false;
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

// === getButtonLabel state machine ===

describe('WithdrawPage — getButtonLabel state machine', () => {
  it('WP.9 — step=idle, hasAmount && !exceedsBalance: label "Retirar 50.00 USDC"', () => {
    render(<WithdrawPage />);
    expect(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ })).toBeInTheDocument();
  });

  it('WP.10 — empty amount: label collapses to "Retirar USDC" (no figure)', async () => {
    const user = userEvent.setup();
    render(<WithdrawPage />);
    const input = screen.getByTestId('amount-input');
    await user.clear(input);
    expect(screen.getByRole('button', { name: 'Retirar USDC' })).toBeInTheDocument();
  });

  it('WP.11 — exceedsBalance: label "Saldo insuficiente" and CTA disabled', async () => {
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '10.00', balance: 10_000_000n });
    render(<WithdrawPage />);
    const input = screen.getByTestId('amount-input');
    await user.clear(input);
    await user.type(input, '500.00');
    const cta = screen.getByRole('button', { name: 'Saldo insuficiente' });
    expect(cta).toBeDisabled();
  });

  it('WP.12 — step=withdrawing: label "Confirma en billetera…" + spinner + aria-busy', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'withdrawing', isBusy: true }));
    render(<WithdrawPage />);
    const cta = screen.getByRole('button', { name: /Confirma en billetera/ });
    expect(cta).toHaveAttribute('aria-busy', 'true');
    expect(cta).toBeDisabled();
  });

  it('WP.13 — step=confirming: label "Confirmando retiro..." + aria-busy', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'confirming', isBusy: true }));
    render(<WithdrawPage />);
    const cta = screen.getByRole('button', { name: /Confirmando retiro/ });
    expect(cta).toHaveAttribute('aria-busy', 'true');
  });

  it('WP.14 — step=done: label "Retirado", clicking CTA invokes reset()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'done' });
    mockUseWithdrawFlow.mockReturnValue(flow);
    render(<WithdrawPage />);
    await user.click(screen.getByRole('button', { name: 'Retirado' }));
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.withdraw).not.toHaveBeenCalled();
  });

  it('WP.15 — step=error: label "Reintentar", clicking CTA invokes reset()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'error', error: 'rpc timeout' });
    mockUseWithdrawFlow.mockReturnValue(flow);
    render(<WithdrawPage />);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.withdraw).not.toHaveBeenCalled();
  });
});

// === Error banner ===

describe('WithdrawPage — error banner', () => {
  it('WP.16 — withdrawError set: role=alert with the message rendered', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ error: 'Insufficient gas', step: 'error' }));
    render(<WithdrawPage />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Insufficient gas');
  });

  it('WP.17 — withdrawError null: no alert rendered', () => {
    render(<WithdrawPage />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// === Accessibility: withdraw progress live region (WCAG 2.2) ===

describe('WithdrawPage — status live region', () => {
  it('WP.17e — step=withdrawing announces progress via a polite status region', () => {
    // GGA mandatory a11y: button-label transitions are not announced by a
    // screen reader. A role="status" aria-live="polite" region mirrors the step.
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'withdrawing', isBusy: true }));
    render(<WithdrawPage />);
    expect(screen.getByRole('status')).toHaveTextContent('Confirma el retiro en tu billetera.');
  });

  it('WP.17f — step=done announces completion via the status region', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'done' }));
    render(<WithdrawPage />);
    expect(screen.getByRole('status')).toHaveTextContent('Retiro completado.');
  });

  it('WP.17g — step=error is NOT echoed by the polite region (role=alert owns it)', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'error', error: 'rpc timeout' }));
    render(<WithdrawPage />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});

// === Double-submit guard (handler-level defense-in-depth) ===

// NOTE: the handler-level `if (isBusy) return;` guard (PR #347 R3 cross-model
// HIGH H2) is test-unreachable from a React user-event simulation: React
// honors the `disabled` DOM attribute in both userEvent AND fireEvent.click
// synthetic dispatch, so the handler never fires when isBusy=true (CTA always
// disabled in that state). The guard remains as defense-in-depth against a
// future refactor that drops the DOM disabled gate, but its branch coverage
// remains uncovered honestly. Documented in engram tech-debt/withdraw-isbusy-
// handler-guard-unreachable. Honest coverage policy: NEVER inflate via stubs
// (engram #1276 — same pattern that caused the CRITICAL on PR #347 WP.6).

// === Error-throw contract (low-severity defensive boundary) ===

describe('WithdrawPage — error-throw contract', () => {
  it('WP.17c — withdraw() rejects with Error: page does NOT crash; structured log uses err.message (unwrapped)', async () => {
    // R3 cross-model LOW: lock the contract that errors are surfaced via
    // state (step: 'error'), never via promise rejection from withdraw().
    // If a future hook refactor changes this, the test catches the page-
    // level crash before users hit it.
    const user = userEvent.setup();
    const flow = makeFlow({
      withdraw: vi.fn().mockRejectedValue(new Error('hook should not throw')),
    });
    mockUseWithdrawFlow.mockReturnValue(flow);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<WithdrawPage />);
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    // Page still rendered, no React crash boundary triggered.
    expect(
      screen.getByRole('heading', { level: 1, name: 'Retirar USDC' }),
    ).toBeInTheDocument();
    // Defense-in-depth catch emitted a structured log line (engram pattern).
    const logged = errorSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"action":"withdraw_page_handler_caught"');
    // err.message branch (instanceof Error → true): 'hook should not throw', NO 'Error:' prefix.
    expect(logged).toContain('"error":"hook should not throw"');
    expect(logged).not.toContain('"error":"Error: hook should not throw"');
    errorSpy.mockRestore();
  });

  it('WP.17d — withdraw() rejects with NON-Error: structured log uses String(err) fallback branch', async () => {
    // R3 follow-up (engram tech-debt closed during PR feature/mock-wallet-
    // context-coverage): WP.17c only covered the `err instanceof Error` true
    // branch. This test rejects with a plain string to exercise the falsy
    // branch (String(err) fallback) so the ternary is fully covered.
    const user = userEvent.setup();
    const flow = makeFlow({
      withdraw: vi.fn().mockRejectedValue('plain-string-error'),
    });
    mockUseWithdrawFlow.mockReturnValue(flow);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<WithdrawPage />);
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    const logged = errorSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"action":"withdraw_page_handler_caught"');
    // String('plain-string-error') === 'plain-string-error' (no 'Error:' prefix);
    // distinguishes the falsy branch from the Error-instance branch.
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
    mockEnv.IS_MOCK_MODE = false;
    render(<WithdrawPage />);
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    expect(flow.withdraw).toHaveBeenCalledWith('50.00');
  });

  it('WP.19 — IS_MOCK_MODE=true, step=idle: CTA click does NOT invoke withdraw()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow();
    mockUseWithdrawFlow.mockReturnValue(flow);
    mockEnv.IS_MOCK_MODE = true;
    render(<WithdrawPage />);
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    expect(flow.withdraw).not.toHaveBeenCalled();
    expect(flow.reset).not.toHaveBeenCalled();
  });
});
