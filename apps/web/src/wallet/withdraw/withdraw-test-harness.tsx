/**
 * Shared test harness for the WithdrawPage suite.
 *
 * WithdrawPage's tests were split by concern across two files to stay under the
 * 400-line file cap (CLAUDE.md): render/balance/Max in `WithdrawPage.test.tsx`,
 * the state machine + guards in `WithdrawPage.flows.test.tsx`. The per-file
 * `vi.hoisted` + `vi.mock` wiring cannot be shared (Vitest hoists it per
 * module), but the pure reusable pieces — the flow factory, the sub-component
 * stubs, and the default mock values — live here to avoid duplication.
 *
 * This is intentionally NOT a `*.test.tsx` file, so Vitest does not collect it
 * as a suite (discovery glob is `src/**\/*.test.{ts,tsx}`). It is excluded from
 * coverage via `vitest.config.ts` (`**\/*-test-harness.{ts,tsx}`) because it is
 * test infrastructure, not production code.
 */

import { vi } from 'vitest';

export interface FlowState {
  step: 'idle' | 'withdrawing' | 'confirming' | 'done' | 'error';
  error: string | null;
  txHash: undefined;
  confirmedAmount: undefined;
  isBusy: boolean;
  withdraw: ReturnType<typeof vi.fn>;
  reset: ReturnType<typeof vi.fn>;
}

export function makeFlow(overrides: Partial<FlowState> = {}): FlowState {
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

// Observable stubs for the pure presentational sub-components (each tested at
// 100% in its own file: AmountInput.test.tsx WO.1-WO.14, QuickAmountPills.test.tsx
// QP.1-QP.10). Mocking them as stubs isolates the page logic from sub-component
// DOM. The page↔sub-component integration (onChange/onSelect wiring) is covered
// by the Playwright E2E `connect → deposit → duel → withdraw` flow.
export function AmountInputStub({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      data-testid="amount-input"
      aria-label="Cantidad"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function QuickAmountPillsStub({
  amounts,
  onSelect,
}: {
  amounts: readonly string[];
  onSelect: (v: string) => void;
}) {
  return (
    <div data-testid="quick-pills">
      {amounts.map((a) => (
        <button key={a} type="button" onClick={() => onSelect(a)}>
          pill-{a}
        </button>
      ))}
    </div>
  );
}

export interface WithdrawMocks {
  mockUseAccount: ReturnType<typeof vi.fn>;
  mockUsePlayerBalance: ReturnType<typeof vi.fn>;
  mockUseWithdrawFlow: ReturnType<typeof vi.fn>;
  mockEnv: { IS_MOCK_MODE: boolean };
}

// Default wiring shared by every WithdrawPage spec's beforeEach: a connected
// address, a loaded 100.00 balance, an idle flow, and mock mode off.
export function applyWithdrawDefaults(mocks: WithdrawMocks): void {
  mocks.mockUseAccount.mockReturnValue({ address: '0xabc1234567890abcdef1234567890abcdef12345' });
  mocks.mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', balance: 100_000_000n });
  mocks.mockUseWithdrawFlow.mockReturnValue(makeFlow());
  mocks.mockEnv.IS_MOCK_MODE = false;
}
