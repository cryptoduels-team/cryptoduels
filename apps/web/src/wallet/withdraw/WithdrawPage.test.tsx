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

// AmountInput + QuickAmountPills are pure presentational and tested in their
// own files. Mock them as observable stubs so we can simulate value changes
// without driving the heavy DOM.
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
  mockUsePlayerBalance.mockReturnValue({ formatted: '100.00' });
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

  it('WP.5 — no address connected → fallback "0x0000...0000" rendered', () => {
    mockUseAccount.mockReturnValue({ address: undefined });
    render(<WithdrawPage />);
    expect(screen.getByText('0x0000...0000')).toBeInTheDocument();
  });
});

// === Balance display + fallback ===

describe('WithdrawPage — balance display', () => {
  it('WP.6 — usePlayerBalance.formatted=undefined → "0" fallback rendered', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: undefined });
    render(<WithdrawPage />);
    // The available row uses the same '0' fallback shown in the balance figure.
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('WP.7 — balance "100.00" rendered verbatim in available row', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00' });
    render(<WithdrawPage />);
    expect(screen.getByText('100.00')).toBeInTheDocument();
  });
});

// === Max button ===

describe('WithdrawPage — Max button', () => {
  it('WP.8 — clicking Max copies displayBalance into amount input', async () => {
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '250.50' });
    render(<WithdrawPage />);

    expect(screen.getByTestId('amount-input')).toHaveValue('50.00');
    await user.click(screen.getByRole('button', { name: 'Seleccionar monto máximo disponible' }));
    expect(screen.getByTestId('amount-input')).toHaveValue('250.50');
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
    mockUsePlayerBalance.mockReturnValue({ formatted: '10.00' });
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
