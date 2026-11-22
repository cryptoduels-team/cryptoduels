/**
 * DepositPage tests — approve + deposit 2-step USDC flow. The page wraps the
 * useDepositFlow state machine (idle → checking → approving → approve-confirming
 * → depositing → deposit-confirming → done | error from any step) and the
 * StepIndicator visual progress. Tests cover:
 *
 *  - Render contract (heading, subtitle, back link, AmountInput sublabel).
 *  - walletBalanceDisplay formatting (usdcBalance → "X USDC" | undefined → "--").
 *  - visualStep mapping (1 for idle/approve, 2 for deposit/done).
 *  - StepBadge inline progress visibility (only when isBusy).
 *  - getButtonLabel chain across the 8 steps.
 *  - CTA disabled gate (!hasAmount || (isBusy && step !== 'done' && step !== 'error')).
 *  - reset() at step=done; deposit() re-triggered at step=error (C3) and at idle.
 *  - IS_MOCK_MODE production-leak guard (engram pattern).
 *  - depositError → role=alert.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';
import { makeFlow } from '@/wallet/deposit/__fixtures__/depositFlow';
import type { DepositPageInner as DepositPageInnerType } from '@/wallet/deposit/DepositPageInner';

type DepositPageInnerModule = { DepositPageInner: typeof DepositPageInnerType };

// Loaded once: the mode is live for almost every test, and reloading the module
// graph per test is the expensive part of this suite.
let DepositPageInnerLive: typeof DepositPageInnerType;

// === Mocks ===

const { mockUseDepositFlow } = vi.hoisted(() => ({
  mockUseDepositFlow: vi.fn(),
}));

vi.mock('@/wallet/hooks/useDepositFlow', async (orig) => {
  // Re-export the actual `DepositStep` type via the real module so the page's
  // imports type-check correctly; only the hook itself is mocked.
  const real = (await orig()) as { useDepositFlow: unknown };
  return { ...real, useDepositFlow: mockUseDepositFlow };
});

// R3 cross-model HIGH (H3): NO sub-component stubs. AmountInput and
// QuickAmountPills are pure presentational components (no hooks, no IO, no
// async) tested at 100% in their own files. Rendering them for real in the
// page test gives us:
//   - the real <label htmlFor> / <input id> a11y association
//   - the real aria-label="Monto en USDC" on the input
//   - the real `disabled` propagation when isBusy
// This closes the integration-contract gap the stubs were hiding (WCAG 2.2
// integration, not just leaf compliance).

// Factory + types live in `./__fixtures__/depositFlow.ts` — shared across deposit tests.

beforeAll(async () => {
  ({ DepositPageInner: DepositPageInnerLive } = await importWithMockMode<DepositPageInnerModule>(
    '@/wallet/deposit/DepositPageInner',
    false,
  ));
});

beforeEach(() => {
  mockUseDepositFlow.mockReturnValue(makeFlow());
});

afterEach(() => {
  vi.clearAllMocks();
});

afterAll(() => {
  resetMockMode();
});

// === Render contract ===

describe('DepositPage — render contract', () => {
  it('DP.1 — renders heading "Depositar USDC" + subtitle', async () => {
    render(<DepositPageInnerLive />);
    expect(screen.getByRole('heading', { level: 1, name: 'Depositar USDC' })).toBeInTheDocument();
    expect(screen.getByText('Dos pasos: aprueba y luego deposita')).toBeInTheDocument();
  });

  it('DP.2 — renders back link to /wallet with aria-label', async () => {
    render(<DepositPageInnerLive />);
    expect(screen.getByRole('link', { name: 'Volver a billetera' })).toHaveAttribute(
      'href',
      '/wallet',
    );
  });

  it('DP.3 — initial amount "50.00" rendered in the real AmountInput (aria-label="Monto en USDC")', async () => {
    render(<DepositPageInnerLive />);
    expect(screen.getByLabelText('Monto en USDC')).toHaveValue('50.00');
  });

  it('DP.4 — AmountInput renders label "Cantidad" with htmlFor association to the input', async () => {
    render(<DepositPageInnerLive />);
    // The real AmountInput uses <label htmlFor="amount-input"> + <input id="amount-input">.
    // Asserting via byText AND via the labelable association catches a future
    // regression that drops either side of the wiring.
    expect(screen.getByText('Cantidad')).toBeInTheDocument();
    // The id="amount-input" is the default in AmountInput.
    const label = screen.getByText('Cantidad') as HTMLLabelElement;
    expect(label.htmlFor).toBe('amount-input');
  });
});

// === walletBalanceDisplay formatting ===

describe('DepositPage — walletBalanceDisplay', () => {
  it('DP.5 — usdcBalance defined → sublabel shows formatted "X.YY USDC" (2-decimal fixed)', async () => {
    // 100 USDC = 100_000_000n with 6 decimals
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: 100_000_000n }));
    render(<DepositPageInnerLive />);
    expect(screen.getByText('Balance billetera: 100.00 USDC')).toBeInTheDocument();
  });

  it('DP.6 — usdcBalance undefined → sublabel shows "--" fallback', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: undefined }));
    render(<DepositPageInnerLive />);
    expect(screen.getByText('Balance billetera: --')).toBeInTheDocument();
  });

  it('DP.6b — usdcBalance=0n (no funds) → sublabel "0.00 USDC" (consistent 2-decimal display)', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: 0n }));
    render(<DepositPageInnerLive />);
    expect(screen.getByText('Balance billetera: 0.00 USDC')).toBeInTheDocument();
  });

  it('DP.6c — usdcBalance=1n (1 micro-USDC dust) → "0.00 USDC" (formatUSDC truncates sub-cent to safe zero)', async () => {
    // formatUSDC truncates to 2 decimals (NOT rounds). 1n micro-USDC is below
    // 2-decimal precision → displayed as "0.00". This is intentional: showing
    // dust precision in the deposit CTA adds noise (user cannot deposit 1
    // micro-USDC anyway). Consistent with the conservative-truncation contract
    // documented in shared/lib/format.ts formatUSDC JSDoc.
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: 1n }));
    render(<DepositPageInnerLive />);
    expect(screen.getByText('Balance billetera: 0.00 USDC')).toBeInTheDocument();
  });
});

// === StepIndicator visualStep ===

describe('DepositPage — StepIndicator visualStep', () => {
  it('DP.7 — step=idle: StepIndicator currentStep=1 (only first step aria-current)', async () => {
    render(<DepositPageInnerLive />);
    const indicator = screen.getByRole('list', { name: 'Pasos del depósito' });
    const items = indicator.querySelectorAll('li[aria-current="step"]');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent('Aprobar');
  });

  it('DP.8 — step=approving: still visualStep=1', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPageInnerLive />);
    const items = screen
      .getByRole('list', { name: 'Pasos del depósito' })
      .querySelectorAll('li[aria-current="step"]');
    expect(items[0]).toHaveTextContent('Aprobar');
  });

  it('DP.9 — step=depositing: visualStep=2 (second step aria-current)', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'depositing' }));
    render(<DepositPageInnerLive />);
    const items = screen
      .getByRole('list', { name: 'Pasos del depósito' })
      .querySelectorAll('li[aria-current="step"]');
    expect(items[0]).toHaveTextContent('Depositar');
  });

  it('DP.10 — step=done: visualStep=2', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'done' }));
    render(<DepositPageInnerLive />);
    const items = screen
      .getByRole('list', { name: 'Pasos del depósito' })
      .querySelectorAll('li[aria-current="step"]');
    expect(items[0]).toHaveTextContent('Depositar');
  });
});

// === Inline progress badges (only when isBusy) ===

describe('DepositPage — inline progress badges', () => {
  it('DP.11 — !isBusy (step=idle): inline progress NOT rendered', async () => {
    render(<DepositPageInnerLive />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('DP.12 — step=approving: progress visible, "1. Aprobar" active', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPageInnerLive />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('1. Aprobar');
    expect(status).toHaveTextContent('2. Depositar');
  });

  it('DP.13 — step=depositing: badge 1 has data-state="done", badge 2 has data-state="active"', async () => {
    // R3 cross-model MEDIUM: query the semantic data-state attribute on the
    // StepBadge spans inside the inline progress (role=status), NOT the
    // StepIndicator connector which also exposes a data-state.
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'depositing' }));
    render(<DepositPageInnerLive />);
    const status = screen.getByRole('status');
    const badges = status.querySelectorAll('[data-state]');
    expect(badges).toHaveLength(2);
    expect(badges[0]).toHaveAttribute('data-state', 'done');
    expect(badges[0]).toHaveTextContent('1. Aprobar');
    expect(badges[1]).toHaveAttribute('data-state', 'active');
    expect(badges[1]).toHaveTextContent('2. Depositar');
  });
});

// === getButtonLabel state machine ===

describe('DepositPage — getButtonLabel state machine', () => {
  it('DP.14 — idle hasAmount: label "Aprobar 50.00 USDC"', async () => {
    render(<DepositPageInnerLive />);
    expect(screen.getByRole('button', { name: /Aprobar 50\.00 USDC/ })).toBeInTheDocument();
  });

  it('DP.15 — empty amount: label "Aprobar USDC" + CTA disabled', async () => {
    const user = userEvent.setup();
    render(<DepositPageInnerLive />);
    await user.clear(screen.getByLabelText('Monto en USDC'));
    const cta = screen.getByRole('button', { name: 'Aprobar USDC' });
    expect(cta).toBeDisabled();
  });

  it('DP.15b — step=approving (busy) + cleared amount: label still STEP_LABELS.approving, amount input DISABLED (no desync)', async () => {
    // R3 cross-model HIGH (H2): during busy the displayed amount MUST NOT
    // diverge from the on-chain commitment. AmountInput is now passed
    // `disabled={isBusy}` so the user cannot edit mid-flow. Label still
    // shows the busy step copy regardless of `amount` state because the
    // ternary chain checks isBusy BEFORE hasAmount.
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPageInnerLive />);
    const input = screen.getByLabelText('Monto en USDC');
    expect(input).toBeDisabled();
    // CTA label is from STEP_LABELS, independent of amount.
    expect(screen.getByRole('button', { name: /Confirma en billetera/ })).toBeInTheDocument();
  });

  it('DP.16 — step=approving (busy): label STEP_LABELS.approving "Confirma en billetera…"', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPageInnerLive />);
    const cta = screen.getByRole('button', { name: /Confirma en billetera/ });
    expect(cta).toHaveAttribute('aria-busy', 'true');
  });

  it('DP.17 — step=approve-confirming: label "Confirmando aprobación…"', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approve-confirming' }));
    render(<DepositPageInnerLive />);
    expect(screen.getByRole('button', { name: /Confirmando aprobación/ })).toBeInTheDocument();
  });

  it('DP.18 — step=depositing: label "Confirma depósito…"', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'depositing' }));
    render(<DepositPageInnerLive />);
    expect(screen.getByRole('button', { name: /Confirma depósito/ })).toBeInTheDocument();
  });

  it('DP.19 — step=deposit-confirming: label "Confirmando depósito…"', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'deposit-confirming' }));
    render(<DepositPageInnerLive />);
    expect(screen.getByRole('button', { name: /Confirmando depósito/ })).toBeInTheDocument();
  });

  it('DP.20 — step=checking (busy): label STEP_LABELS.checking "Verificando..."', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'checking' }));
    render(<DepositPageInnerLive />);
    expect(screen.getByRole('button', { name: /Verificando/ })).toBeInTheDocument();
  });

  it('DP.21 — step=done: CTA "Depositado" is NOT disabled + aria-busy=false; click invokes reset()', async () => {
    // R3 cross-model HIGH (H1): the disable gate carves out done/error
    // explicitly so the user can dismiss. Assert the carve-out DIRECTLY,
    // not just transitively via the reset() side effect — otherwise a future
    // refactor that drops the carve-out (`disabled = !hasAmount || isBusy`)
    // could pass via implementation-detail luck of userEvent.click on a
    // disabled button being a no-op.
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'done' });
    mockUseDepositFlow.mockReturnValue(flow);
    render(<DepositPageInnerLive />);
    const cta = screen.getByRole('button', { name: 'Depositado' });
    expect(cta).not.toBeDisabled();
    expect(cta).toHaveAttribute('aria-busy', 'false');
    await user.click(cta);
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.deposit).not.toHaveBeenCalled();
  });

  it('DP.22 — step=error: CTA "Reintentar" is NOT disabled + aria-busy=false; click re-triggers the SAME mutation deposit(amount) (C3)', async () => {
    // R3 cross-model HIGH (H1): same carve-out as DP.21 for the error path.
    // Cashier C3: "Reintentar" must retry the failed mutation with the same
    // amount, not merely reset() and leave the user to re-tap the original CTA.
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'error', error: 'rpc failed' });
    mockUseDepositFlow.mockReturnValue(flow);
    render(<DepositPageInnerLive />);
    const cta = screen.getByRole('button', { name: 'Reintentar' });
    expect(cta).not.toBeDisabled();
    expect(cta).toHaveAttribute('aria-busy', 'false');
    await user.click(cta);
    expect(flow.deposit).toHaveBeenCalledTimes(1);
    expect(flow.deposit).toHaveBeenCalledWith('50.00');
    expect(flow.reset).not.toHaveBeenCalled();
  });
});

// === Error banner ===

describe('DepositPage — error banner', () => {
  it('DP.23 — depositError set: role=alert with message', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'error', error: 'Insufficient gas' }));
    render(<DepositPageInnerLive />);
    expect(screen.getByRole('alert')).toHaveTextContent('Insufficient gas');
  });

  it('DP.24 — depositError null: no alert rendered', async () => {
    render(<DepositPageInnerLive />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// === Deposit crediting rule (cashier C2) ===

describe('DepositPage — crediting rule disclosure (C2)', () => {
  it('DP.31 — declares when the balance becomes playable: on network confirmation (worker margin: latest − 2 blocks)', async () => {
    // Wording sourced from the worker: apps/worker/src/events/listener-recovery-strategy.ts
    // DEFAULT_CONFIRMATION_MARGIN = 2 — the event listener only credits blocks at
    // `latest − 2` (reorg buffer), so "confirmed on the network" with a 2-block margin.
    render(<DepositPageInnerLive />);
    expect(
      screen.getByText(/saldo se actualiza cuando tu depósito se confirma en la red/),
    ).toBeInTheDocument();
  });
});

// === Wallet-disconnect guard (engram #1640 follow-up) ===

describe('DepositPage — wallet-disconnect guard', () => {
  it('DP.27 — step=idle + address=undefined: CTA "Conectar billetera primero" disabled, click is a no-op', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ address: undefined });
    mockUseDepositFlow.mockReturnValue(flow);
    render(<DepositPageInnerLive />);
    const cta = screen.getByRole('button', { name: 'Conectar billetera primero' });
    expect(cta).toBeDisabled();
    await user.click(cta);
    expect(flow.deposit).not.toHaveBeenCalled();
    expect(flow.reset).not.toHaveBeenCalled();
  });

  // Cross-model R1 MEDIUM (90%): done/error must stay dismissable when wagmi
  // oscillates back to undefined post-success — deposit is already on-chain,
  // the click resets (done) or re-triggers the mutation (error: the hook's
  // preflight re-dispatches the cause). Without the carve-out the user is trapped.
  it.each([
    ['done' as const, 'Depositado', null],
    ['error' as const, 'Reintentar', 'rpc failed'],
  ])(
    'DP.28 — step=%s + address=undefined: CTA enabled, click re-triggers the flow',
    async (step, label, error) => {
      const user = userEvent.setup();
      const flow = makeFlow({ step, error, address: undefined });
      mockUseDepositFlow.mockReturnValue(flow);
      render(<DepositPageInnerLive />);
      const cta = screen.getByRole('button', { name: label });
      expect(cta).not.toBeDisabled();
      await user.click(cta);
      if (step === 'done') {
        expect(flow.reset).toHaveBeenCalledTimes(1);
        expect(flow.deposit).not.toHaveBeenCalled();
      } else {
        // C3: error → the retry re-triggers the same mutation even when the
        // wallet has dropped; the hook's preflight surfaces the cause again.
        expect(flow.deposit).toHaveBeenCalledTimes(1);
        expect(flow.deposit).toHaveBeenCalledWith('50.00');
        expect(flow.reset).not.toHaveBeenCalled();
      }
    },
  );
});

// === IS_MOCK_MODE production-leak guard ===

describe('DepositPage — IS_MOCK_MODE branch', () => {
  it('DP.25 — IS_MOCK_MODE=false, idle, hasAmount: CTA click calls deposit(amount)', async () => {
    const user = userEvent.setup();
    const flow = makeFlow();
    mockUseDepositFlow.mockReturnValue(flow);
    render(<DepositPageInnerLive />);
    await user.click(screen.getByRole('button', { name: /Aprobar 50\.00 USDC/ }));
    expect(flow.deposit).toHaveBeenCalledWith('50.00');
  });

  it('DP.26 — IS_MOCK_MODE=true, idle: CTA click does NOT invoke deposit()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow();
    mockUseDepositFlow.mockReturnValue(flow);
    const { DepositPageInner: DepositPageInnerMock } =
      await importWithMockMode<DepositPageInnerModule>('@/wallet/deposit/DepositPageInner', true);
    render(<DepositPageInnerMock />);
    await user.click(screen.getByRole('button', { name: /Aprobar 50\.00 USDC/ }));
    expect(flow.deposit).not.toHaveBeenCalled();
    expect(flow.reset).not.toHaveBeenCalled();
  });
});

// === WCAG 4.1.3: aria-live on status region ===

describe('DepositPage — aria-live on status', () => {
  it('DP.29 — step=approving: status region has aria-live="polite" for screen reader announcements', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPageInnerLive />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
  });

  it('DP.30 — step=approving: status region has aria-atomic="true" for complete announcements', async () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPageInnerLive />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-atomic', 'true');
  });
});
