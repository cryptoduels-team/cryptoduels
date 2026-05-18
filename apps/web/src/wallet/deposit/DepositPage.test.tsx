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
 *  - reset() called at step=done | step=error; deposit() at idle.
 *  - IS_MOCK_MODE production-leak guard (engram pattern).
 *  - depositError → role=alert.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DepositPage } from '@/wallet/deposit/DepositPage';
import { BUSY_STEPS } from '@/wallet/hooks/useDepositFlow';

// === Mocks ===

const { mockUseDepositFlow, mockEnv } = vi.hoisted(() => ({
  mockUseDepositFlow: vi.fn(),
  mockEnv: { IS_MOCK_MODE: false },
}));

vi.mock('@/wallet/hooks/useDepositFlow', async (orig) => {
  // Re-export the actual `DepositStep` type via the real module so the page's
  // imports type-check correctly; only the hook itself is mocked.
  const real = (await orig()) as { useDepositFlow: unknown };
  return { ...real, useDepositFlow: mockUseDepositFlow };
});

vi.mock('@/shared/lib/env', () => ({
  get IS_MOCK_MODE() {
    return mockEnv.IS_MOCK_MODE;
  },
}));

// R3 cross-model HIGH (H3): NO sub-component stubs. AmountInput and
// QuickAmountPills are pure presentational components (no hooks, no IO, no
// async) tested at 100% in their own files. Rendering them for real in the
// page test gives us:
//   - the real <label htmlFor> / <input id> a11y association
//   - the real aria-label="Monto en USDC" on the input
//   - the real `disabled` propagation when isBusy
// This closes the integration-contract gap the stubs were hiding (WCAG 2.2
// integration, not just leaf compliance).

// === Factories ===

type DepositStep =
  | 'idle'
  | 'checking'
  | 'approving'
  | 'approve-confirming'
  | 'depositing'
  | 'deposit-confirming'
  | 'done'
  | 'error';

// Connected hardhat #0 address — the test default represents a wallet that is
// connected. Tests covering the disconnected state pass `address: undefined`.
const CONNECTED_ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const;

interface FlowState {
  step: DepositStep;
  error: string | null;
  approveTxHash: undefined;
  depositTxHash: undefined;
  confirmedAmount: undefined;
  isBusy: boolean;
  deposit: ReturnType<typeof vi.fn>;
  reset: ReturnType<typeof vi.fn>;
  currentAllowance: bigint | undefined;
  usdcBalance: bigint | undefined;
  address: `0x${string}` | undefined;
}

function makeFlow(overrides: Partial<FlowState> = {}): FlowState {
  const step = overrides.step ?? 'idle';
  return {
    step,
    error: null,
    approveTxHash: undefined,
    depositTxHash: undefined,
    confirmedAmount: undefined,
    isBusy: BUSY_STEPS.has(step),
    deposit: vi.fn().mockResolvedValue(undefined),
    reset: vi.fn(),
    currentAllowance: undefined,
    usdcBalance: undefined,
    address: CONNECTED_ADDRESS,
    ...overrides,
    // Re-derive isBusy if overrides didn't set it explicitly.
    ...(overrides.isBusy === undefined ? { isBusy: BUSY_STEPS.has(step) } : {}),
  };
}

beforeEach(() => {
  mockUseDepositFlow.mockReturnValue(makeFlow());
  mockEnv.IS_MOCK_MODE = false;
});

afterEach(() => {
  vi.clearAllMocks();
});

// === Render contract ===

describe('DepositPage — render contract', () => {
  it('DP.1 — renders heading "Depositar USDC" + subtitle', () => {
    render(<DepositPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Depositar USDC' })).toBeInTheDocument();
    expect(screen.getByText('Dos pasos: aprueba y luego deposita')).toBeInTheDocument();
  });

  it('DP.2 — renders back link to /wallet with aria-label', () => {
    render(<DepositPage />);
    expect(screen.getByRole('link', { name: 'Volver a billetera' })).toHaveAttribute(
      'href',
      '/wallet',
    );
  });

  it('DP.3 — initial amount "50.00" rendered in the real AmountInput (aria-label="Monto en USDC")', () => {
    render(<DepositPage />);
    expect(screen.getByLabelText('Monto en USDC')).toHaveValue('50.00');
  });

  it('DP.4 — AmountInput renders label "Cantidad" with htmlFor association to the input', () => {
    render(<DepositPage />);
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
  it('DP.5 — usdcBalance defined → sublabel shows formatted "X USDC"', () => {
    // 100 USDC = 100_000_000n with 6 decimals
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: 100_000_000n }));
    render(<DepositPage />);
    expect(screen.getByText('Balance billetera: 100 USDC')).toBeInTheDocument();
  });

  it('DP.6 — usdcBalance undefined → sublabel shows "--" fallback', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: undefined }));
    render(<DepositPage />);
    expect(screen.getByText('Balance billetera: --')).toBeInTheDocument();
  });

  it('DP.6b — usdcBalance=0n (no funds) → sublabel "0 USDC" (R3 cross-model MEDIUM: zero-balance state)', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: 0n }));
    render(<DepositPage />);
    expect(screen.getByText('Balance billetera: 0 USDC')).toBeInTheDocument();
  });

  it('DP.6c — usdcBalance=1n (1 micro-USDC dust) → sublabel "0.000001 USDC"', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: 1n }));
    render(<DepositPage />);
    expect(screen.getByText('Balance billetera: 0.000001 USDC')).toBeInTheDocument();
  });
});

// === StepIndicator visualStep ===

describe('DepositPage — StepIndicator visualStep', () => {
  it('DP.7 — step=idle: StepIndicator currentStep=1 (only first step aria-current)', () => {
    render(<DepositPage />);
    const indicator = screen.getByRole('list', { name: 'Pasos del depósito' });
    const items = indicator.querySelectorAll('li[aria-current="step"]');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent('Aprobar');
  });

  it('DP.8 — step=approving: still visualStep=1', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPage />);
    const items = screen
      .getByRole('list', { name: 'Pasos del depósito' })
      .querySelectorAll('li[aria-current="step"]');
    expect(items[0]).toHaveTextContent('Aprobar');
  });

  it('DP.9 — step=depositing: visualStep=2 (second step aria-current)', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'depositing' }));
    render(<DepositPage />);
    const items = screen
      .getByRole('list', { name: 'Pasos del depósito' })
      .querySelectorAll('li[aria-current="step"]');
    expect(items[0]).toHaveTextContent('Depositar');
  });

  it('DP.10 — step=done: visualStep=2', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'done' }));
    render(<DepositPage />);
    const items = screen
      .getByRole('list', { name: 'Pasos del depósito' })
      .querySelectorAll('li[aria-current="step"]');
    expect(items[0]).toHaveTextContent('Depositar');
  });
});

// === Inline progress badges (only when isBusy) ===

describe('DepositPage — inline progress badges', () => {
  it('DP.11 — !isBusy (step=idle): inline progress NOT rendered', () => {
    render(<DepositPage />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('DP.12 — step=approving: progress visible, "1. Aprobar" active', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPage />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('1. Aprobar');
    expect(status).toHaveTextContent('2. Depositar');
  });

  it('DP.13 — step=depositing: badge 1 has data-state="done", badge 2 has data-state="active"', () => {
    // R3 cross-model MEDIUM: query the semantic data-state attribute on the
    // StepBadge spans inside the inline progress (role=status), NOT the
    // StepIndicator connector which also exposes a data-state.
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'depositing' }));
    render(<DepositPage />);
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
  it('DP.14 — idle hasAmount: label "Aprobar 50.00 USDC"', () => {
    render(<DepositPage />);
    expect(screen.getByRole('button', { name: /Aprobar 50\.00 USDC/ })).toBeInTheDocument();
  });

  it('DP.15 — empty amount: label "Aprobar USDC" + CTA disabled', async () => {
    const user = userEvent.setup();
    render(<DepositPage />);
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
    render(<DepositPage />);
    const input = screen.getByLabelText('Monto en USDC');
    expect(input).toBeDisabled();
    // CTA label is from STEP_LABELS, independent of amount.
    expect(screen.getByRole('button', { name: /Confirma en billetera/ })).toBeInTheDocument();
  });

  it('DP.16 — step=approving (busy): label STEP_LABELS.approving "Confirma en billetera…"', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approving' }));
    render(<DepositPage />);
    const cta = screen.getByRole('button', { name: /Confirma en billetera/ });
    expect(cta).toHaveAttribute('aria-busy', 'true');
  });

  it('DP.17 — step=approve-confirming: label "Confirmando aprobación…"', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'approve-confirming' }));
    render(<DepositPage />);
    expect(screen.getByRole('button', { name: /Confirmando aprobación/ })).toBeInTheDocument();
  });

  it('DP.18 — step=depositing: label "Confirma depósito…"', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'depositing' }));
    render(<DepositPage />);
    expect(screen.getByRole('button', { name: /Confirma depósito/ })).toBeInTheDocument();
  });

  it('DP.19 — step=deposit-confirming: label "Confirmando depósito…"', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'deposit-confirming' }));
    render(<DepositPage />);
    expect(screen.getByRole('button', { name: /Confirmando depósito/ })).toBeInTheDocument();
  });

  it('DP.20 — step=checking (busy): label STEP_LABELS.checking "Verificando..."', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'checking' }));
    render(<DepositPage />);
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
    render(<DepositPage />);
    const cta = screen.getByRole('button', { name: 'Depositado' });
    expect(cta).not.toBeDisabled();
    expect(cta).toHaveAttribute('aria-busy', 'false');
    await user.click(cta);
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.deposit).not.toHaveBeenCalled();
  });

  it('DP.22 — step=error: CTA "Reintentar" is NOT disabled + aria-busy=false; click invokes reset()', async () => {
    // R3 cross-model HIGH (H1): same carve-out as DP.21 for the error path.
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'error', error: 'rpc failed' });
    mockUseDepositFlow.mockReturnValue(flow);
    render(<DepositPage />);
    const cta = screen.getByRole('button', { name: 'Reintentar' });
    expect(cta).not.toBeDisabled();
    expect(cta).toHaveAttribute('aria-busy', 'false');
    await user.click(cta);
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.deposit).not.toHaveBeenCalled();
  });
});

// === Error banner ===

describe('DepositPage — error banner', () => {
  it('DP.23 — depositError set: role=alert with message', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'error', error: 'Insufficient gas' }));
    render(<DepositPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Insufficient gas');
  });

  it('DP.24 — depositError null: no alert rendered', () => {
    render(<DepositPage />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// === Wallet-disconnect guard (engram #1640 follow-up) ===

describe('DepositPage — wallet-disconnect guard', () => {
  it('DP.27 — address undefined: CTA label "Conectar billetera primero" + disabled', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ address: undefined }));
    render(<DepositPage />);
    const cta = screen.getByRole('button', { name: 'Conectar billetera primero' });
    expect(cta).toBeDisabled();
  });

  it('DP.28 — address undefined: click is a no-op (deposit + reset NOT called)', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ address: undefined });
    mockUseDepositFlow.mockReturnValue(flow);
    render(<DepositPage />);
    await user.click(screen.getByRole('button', { name: 'Conectar billetera primero' }));
    expect(flow.deposit).not.toHaveBeenCalled();
    expect(flow.reset).not.toHaveBeenCalled();
  });
});

// === IS_MOCK_MODE production-leak guard ===

describe('DepositPage — IS_MOCK_MODE branch', () => {
  it('DP.25 — IS_MOCK_MODE=false, idle, hasAmount: CTA click calls deposit(amount)', async () => {
    const user = userEvent.setup();
    const flow = makeFlow();
    mockUseDepositFlow.mockReturnValue(flow);
    mockEnv.IS_MOCK_MODE = false;
    render(<DepositPage />);
    await user.click(screen.getByRole('button', { name: /Aprobar 50\.00 USDC/ }));
    expect(flow.deposit).toHaveBeenCalledWith('50.00');
  });

  it('DP.26 — IS_MOCK_MODE=true, idle: CTA click does NOT invoke deposit()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow();
    mockUseDepositFlow.mockReturnValue(flow);
    mockEnv.IS_MOCK_MODE = true;
    render(<DepositPage />);
    await user.click(screen.getByRole('button', { name: /Aprobar 50\.00 USDC/ }));
    expect(flow.deposit).not.toHaveBeenCalled();
    expect(flow.reset).not.toHaveBeenCalled();
  });
});
