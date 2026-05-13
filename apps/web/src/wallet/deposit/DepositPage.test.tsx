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

// AmountInput + QuickAmountPills are tested at 100% in their own files; mock
// them as observable stubs to isolate page logic from sub-component DOM.
// Integration covered by Playwright E2E (connect → deposit → duel → withdraw).
vi.mock('@/wallet/ui/AmountInput', () => ({
  AmountInput: ({
    value,
    onChange,
    label,
    sublabel,
  }: {
    value: string;
    onChange: (v: string) => void;
    label?: string;
    sublabel?: string;
  }) => (
    <div data-testid="amount-input-wrapper">
      <span data-testid="amount-label">{label}</span>
      <span data-testid="amount-sublabel">{sublabel}</span>
      <input
        data-testid="amount-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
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

type DepositStep =
  | 'idle'
  | 'checking'
  | 'approving'
  | 'approve-confirming'
  | 'depositing'
  | 'deposit-confirming'
  | 'done'
  | 'error';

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
}

const BUSY_STEPS = new Set<DepositStep>([
  'checking',
  'approving',
  'approve-confirming',
  'depositing',
  'deposit-confirming',
]);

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

  it('DP.3 — initial amount "50.00" passed into AmountInput', () => {
    render(<DepositPage />);
    expect(screen.getByTestId('amount-input')).toHaveValue('50.00');
  });

  it('DP.4 — AmountInput receives label "Cantidad"', () => {
    render(<DepositPage />);
    expect(screen.getByTestId('amount-label')).toHaveTextContent('Cantidad');
  });
});

// === walletBalanceDisplay formatting ===

describe('DepositPage — walletBalanceDisplay', () => {
  it('DP.5 — usdcBalance defined → sublabel shows formatted "X USDC"', () => {
    // 100 USDC = 100_000_000n with 6 decimals
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: 100_000_000n }));
    render(<DepositPage />);
    expect(screen.getByTestId('amount-sublabel')).toHaveTextContent('Balance billetera: 100 USDC');
  });

  it('DP.6 — usdcBalance undefined → sublabel shows "--" fallback', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ usdcBalance: undefined }));
    render(<DepositPage />);
    expect(screen.getByTestId('amount-sublabel')).toHaveTextContent('Balance billetera: --');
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

  it('DP.13 — step=depositing: "1. Aprobar" rendered with check prefix (done)', () => {
    mockUseDepositFlow.mockReturnValue(makeFlow({ step: 'depositing' }));
    render(<DepositPage />);
    const status = screen.getByRole('status');
    // The Check character is prefixed for done steps.
    expect(status.textContent).toMatch(/✓\s*1\. Aprobar/);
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
    await user.clear(screen.getByTestId('amount-input'));
    const cta = screen.getByRole('button', { name: 'Aprobar USDC' });
    expect(cta).toBeDisabled();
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

  it('DP.21 — step=done: label "Depositado", CTA click invokes reset()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'done' });
    mockUseDepositFlow.mockReturnValue(flow);
    render(<DepositPage />);
    await user.click(screen.getByRole('button', { name: 'Depositado' }));
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.deposit).not.toHaveBeenCalled();
  });

  it('DP.22 — step=error: label "Reintentar", CTA click invokes reset()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'error', error: 'rpc failed' });
    mockUseDepositFlow.mockReturnValue(flow);
    render(<DepositPage />);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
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
