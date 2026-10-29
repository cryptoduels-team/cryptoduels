/**
 * Shared test fixture for `useDepositFlow` hook return-shape mocking.
 *
 * Co-located with DepositPage tests today, intentionally a `__fixtures__` folder
 * so future deposit-area tests (e.g. component variants, e2e helpers) can reuse
 * the same factory without duplicating the `FlowState` type or mock defaults.
 */

import { vi } from 'vitest';
// Same type object the hook uses - importing it means fixtures can never
// drift from production steps.
import type { DepositStep } from '@/wallet/hooks/useDepositFlow';
import { BUSY_STEPS } from '@/wallet/hooks/useDepositFlow';

// Same shape as the hook's state - DepositStep is re-exported by the hook so
// fixtures can never drift from production steps.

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
const CONNECTED_ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const;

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
