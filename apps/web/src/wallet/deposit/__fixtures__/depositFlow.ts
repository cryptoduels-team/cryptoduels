/**
 * Shared test fixture for `useDepositFlow` hook return-shape mocking.
 *
 * Co-located with DepositPage tests today, intentionally a `__fixtures__` folder
 * so future deposit-area tests (e.g. component variants, e2e helpers) can reuse
 * the same factory without duplicating the `FlowState` type or mock defaults.
 */

import { vi } from 'vitest';
import { BUSY_STEPS } from '@/wallet/hooks/useDepositFlow';

export type DepositStep =
  | 'idle'
  | 'checking'
  | 'approving'
  | 'approve-confirming'
  | 'depositing'
  | 'deposit-confirming'
  | 'done'
  | 'error';

export interface FlowState {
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

// Hardhat #0 — default "connected" wallet for tests; pass `address: undefined` to simulate a disconnect.
export const CONNECTED_ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const;

export function makeFlow(overrides: Partial<FlowState> = {}): FlowState {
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
