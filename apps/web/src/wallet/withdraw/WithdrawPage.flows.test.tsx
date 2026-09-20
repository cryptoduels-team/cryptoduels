/**
 * WithdrawPage tests — part 2 of 2: the getButtonLabel state machine, error
 * banner, a11y status live region, error-throw contract, and the IS_MOCK_MODE
 * production-leak guard. Render contract, balance display, and the Max button
 * live in `WithdrawPage.test.tsx`. Split to stay under the 400-line file cap
 * (AGENTS.md); shared wiring is in `withdraw-test-harness.tsx`.
 *
 * Coverage targets (this file):
 *  - getButtonLabel ternary chain (idle / hasAmount / exceedsBalance / done /
 *    error / withdrawing / confirming).
 *  - reset() called when CTA clicked at step=done or step=error.
 *  - withdrawError → role=alert; status live region (WCAG 2.2).
 *  - error-throw defensive boundary (Error + non-Error branches).
 *  - IS_MOCK_MODE=true short-circuits withdraw() — production-leak contract.
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeQueryClient } from '@/shared/lib/query-client';
import { WithdrawPage } from '@/wallet/withdraw/WithdrawPage';
import { applyWithdrawDefaults, makeFlow } from './withdraw-test-harness';

const testQueryClient = makeQueryClient({
  defaultOptions: { queries: { retry: false } },
});

// vi.hoisted to capture fns, then inline the provider wrapper.
const { mockUseAccount, mockUsePlayerBalance, mockUseWithdrawFlow, mockEnv, wrapperFn } =
  vi.hoisted(() => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={testQueryClient}>
        {/* MockWalletProvider provides WalletContext for useWallet() in WithdrawPage */}
        <MockWalletProvider>{children}</MockWalletProvider>
      </QueryClientProvider>
    );
    return {
      mockUseAccount: vi.fn(),
      mockUsePlayerBalance: vi.fn(),
      mockUseWithdrawFlow: vi.fn(),
      mockEnv: { IS_MOCK_MODE: false },
      wrapperFn: wrapper,
    };
  });

vi.mock('wagmi', () => ({
  useAccount: mockUseAccount,
  useConnect: () => ({ connectors: [] }),
  useDisconnect: () => ({ disconnect: () => {} }),
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  usePlayerBalance: mockUsePlayerBalance,
}));

vi.mock('@/wallet/hooks/useWithdrawFlow', () => ({
  useWithdrawFlow: mockUseWithdrawFlow,
}));

vi.mock('@/shared/lib/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/env')>()),
  get IS_MOCK_MODE() {
    return mockEnv.IS_MOCK_MODE;
  },
}));

// Now import MockWalletProvider.
import { MockWalletProvider } from '@/wallet/context/MockWalletProvider';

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

// === getButtonLabel state machine ===

describe('WithdrawPage — getButtonLabel state machine', () => {
  it('WP.9 — step=idle, hasAmount && !exceedsBalance: label "Retirar 50.00 USDC"', () => {
    render(<WithdrawPage />, { wrapper: wrapperFn });
    expect(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ })).toBeInTheDocument();
  });

  it('WP.10 — empty amount: label collapses to "Retirar USDC" (no figure)', async () => {
    const user = userEvent.setup();
    render(<WithdrawPage />, { wrapper: wrapperFn });
    const input = screen.getByTestId('amount-input');
    await user.clear(input);
    expect(screen.getByRole('button', { name: 'Retirar USDC' })).toBeInTheDocument();
  });

  it('WP.11 — exceedsBalance: label "Saldo insuficiente" and CTA disabled', async () => {
    const user = userEvent.setup();
    mockUsePlayerBalance.mockReturnValue({ formatted: '10.00', balance: 10_000_000n });
    render(<WithdrawPage />, { wrapper: wrapperFn });
    const input = screen.getByTestId('amount-input');
    await user.clear(input);
    await user.type(input, '500.00');
    const cta = screen.getByRole('button', { name: 'Saldo insuficiente' });
    expect(cta).toBeDisabled();
  });

  it('WP.12 — step=withdrawing: label "Confirma en billetera…" + spinner + aria-busy', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'withdrawing', isBusy: true }));
    render(<WithdrawPage />, { wrapper: wrapperFn });
    const cta = screen.getByRole('button', { name: /Confirma en billetera/ });
    expect(cta).toHaveAttribute('aria-busy', 'true');
    expect(cta).toBeDisabled();
  });

  it('WP.13 — step=confirming: label "Confirmando retiro..." + aria-busy', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'confirming', isBusy: true }));
    render(<WithdrawPage />, { wrapper: wrapperFn });
    const cta = screen.getByRole('button', { name: /Confirmando retiro/ });
    expect(cta).toHaveAttribute('aria-busy', 'true');
  });

  it('WP.14 — step=done: label "Retirado", clicking CTA invokes reset()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'done' });
    mockUseWithdrawFlow.mockReturnValue(flow);
    render(<WithdrawPage />, { wrapper: wrapperFn });
    await user.click(screen.getByRole('button', { name: 'Retirado' }));
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.withdraw).not.toHaveBeenCalled();
  });

  it('WP.15 — step=error: label "Reintentar", clicking CTA invokes reset()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({ step: 'error', error: 'rpc timeout' });
    mockUseWithdrawFlow.mockReturnValue(flow);
    render(<WithdrawPage />, { wrapper: wrapperFn });
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(flow.reset).toHaveBeenCalledTimes(1);
    expect(flow.withdraw).not.toHaveBeenCalled();
  });
});

// === Error banner ===

describe('WithdrawPage — error banner', () => {
  it('WP.16 — withdrawError set: role=alert with the message rendered', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ error: 'Insufficient gas', step: 'error' }));
    render(<WithdrawPage />, { wrapper: wrapperFn });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Insufficient gas');
  });

  it('WP.17 — withdrawError null: no alert rendered', () => {
    render(<WithdrawPage />, { wrapper: wrapperFn });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// === Accessibility: withdraw progress live region (WCAG 2.2) ===

describe('WithdrawPage — status live region', () => {
  it('WP.17e — step=withdrawing announces progress via a polite status region', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'withdrawing', isBusy: true }));
    render(<WithdrawPage />, { wrapper: wrapperFn });
    expect(screen.getByRole('status')).toHaveTextContent('Confirma el retiro en tu billetera.');
  });

  it('WP.17f — step=done announces completion via the status region', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'done' }));
    render(<WithdrawPage />, { wrapper: wrapperFn });
    expect(screen.getByRole('status')).toHaveTextContent('Retiro completado.');
  });

  it('WP.17g — step=error is NOT echoed by the polite region (role=alert owns it)', () => {
    mockUseWithdrawFlow.mockReturnValue(makeFlow({ step: 'error', error: 'rpc timeout' }));
    render(<WithdrawPage />, { wrapper: wrapperFn });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});

// === Double-submit guard (handler-level defense-in-depth) ===

describe('WithdrawPage — error-throw contract', () => {
  it('WP.17c — withdraw() rejects with Error: page does NOT crash; structured log uses err.message (unwrapped)', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({
      withdraw: vi.fn().mockRejectedValue(new Error('hook should not throw')),
    });
    mockUseWithdrawFlow.mockReturnValue(flow);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<WithdrawPage />, { wrapper: wrapperFn });
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Retirar USDC' })).toBeInTheDocument();
    const logged = errorSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"action":"withdraw_page_handler_caught"');
    expect(logged).toContain('"error":"hook should not throw"');
    expect(logged).not.toContain('"error":"Error: hook should not throw"');
    errorSpy.mockRestore();
  });

  it('WP.17d — withdraw() rejects with NON-Error: structured log uses String(err) fallback branch', async () => {
    const user = userEvent.setup();
    const flow = makeFlow({
      withdraw: vi.fn().mockRejectedValue('plain-string-error'),
    });
    mockUseWithdrawFlow.mockReturnValue(flow);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<WithdrawPage />, { wrapper: wrapperFn });
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    const logged = errorSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"action":"withdraw_page_handler_caught"');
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
    render(<WithdrawPage />, { wrapper: wrapperFn });
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    expect(flow.withdraw).toHaveBeenCalledWith('50.00');
  });

  it('WP.19 — IS_MOCK_MODE=true, step=idle: CTA click does NOT invoke withdraw()', async () => {
    const user = userEvent.setup();
    const flow = makeFlow();
    mockUseWithdrawFlow.mockReturnValue(flow);
    mockEnv.IS_MOCK_MODE = true;
    render(<WithdrawPage />, { wrapper: wrapperFn });
    await user.click(screen.getByRole('button', { name: /Retirar 50\.00 USDC/ }));
    expect(flow.withdraw).not.toHaveBeenCalled();
    expect(flow.reset).not.toHaveBeenCalled();
  });
});
