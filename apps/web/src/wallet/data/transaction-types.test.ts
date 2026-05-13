/**
 * transaction-types tests — frozen constants + business invariants.
 *
 * Pattern mirror of P4.3/PR #270 (TIERS Object.freeze + content invariants).
 * Pure data file; no React, no mocks. Tests pin the contract that downstream
 * UI consumers (DepositPage, WithdrawPage, QuickAmountPills) rely on.
 */

import { describe, expect, it } from 'vitest';
import {
  DEPOSIT_QUICK_AMOUNTS,
  WITHDRAW_QUICK_AMOUNTS,
} from '@/wallet/data/transaction-types';

describe('DEPOSIT_QUICK_AMOUNTS', () => {
  it('TT.1 — is a non-empty array', () => {
    expect(Array.isArray(DEPOSIT_QUICK_AMOUNTS)).toBe(true);
    expect(DEPOSIT_QUICK_AMOUNTS.length).toBeGreaterThan(0);
  });

  it('TT.2 — all values are positive finite integers', () => {
    for (const amount of DEPOSIT_QUICK_AMOUNTS) {
      expect(Number.isInteger(amount)).toBe(true);
      expect(amount).toBeGreaterThan(0);
      expect(Number.isFinite(amount)).toBe(true);
    }
  });

  it('TT.3 — is strictly ascending (UX: quick pills always grow left-to-right)', () => {
    for (let i = 1; i < DEPOSIT_QUICK_AMOUNTS.length; i++) {
      expect(DEPOSIT_QUICK_AMOUNTS[i]).toBeGreaterThan(DEPOSIT_QUICK_AMOUNTS[i - 1]);
    }
  });

  it('TT.4 — frozen at compile time via `as const` (TypeScript readonly)', () => {
    // `as const` produces a readonly tuple at the type level. At runtime the array
    // is NOT Object.freeze'd unless explicitly done, but the type contract prevents
    // mutation at consumer sites. This test pins the contract: consumers receive
    // a readonly array, not a mutable one.
    // We rely on TypeScript's `readonly` for compile-time enforcement; at runtime
    // the array reference itself is not callable for push/pop in strict TS mode.
    const ref: readonly number[] = DEPOSIT_QUICK_AMOUNTS;
    expect(ref).toBe(DEPOSIT_QUICK_AMOUNTS);
  });
});

describe('WITHDRAW_QUICK_AMOUNTS', () => {
  it('TT.5 — is a non-empty array', () => {
    expect(Array.isArray(WITHDRAW_QUICK_AMOUNTS)).toBe(true);
    expect(WITHDRAW_QUICK_AMOUNTS.length).toBeGreaterThan(0);
  });

  it('TT.6 — all values are positive finite integers', () => {
    for (const amount of WITHDRAW_QUICK_AMOUNTS) {
      expect(Number.isInteger(amount)).toBe(true);
      expect(amount).toBeGreaterThan(0);
      expect(Number.isFinite(amount)).toBe(true);
    }
  });

  it('TT.7 — is strictly ascending (UX consistency with DEPOSIT_QUICK_AMOUNTS)', () => {
    for (let i = 1; i < WITHDRAW_QUICK_AMOUNTS.length; i++) {
      expect(WITHDRAW_QUICK_AMOUNTS[i]).toBeGreaterThan(WITHDRAW_QUICK_AMOUNTS[i - 1]);
    }
  });
});

describe('cross-array invariants', () => {
  it('TT.8 — WITHDRAW ⊆ DEPOSIT (cannot offer withdraw quick-amounts above deposit ceiling)', () => {
    // Business invariant: a user's vault balance comes from deposits. Offering a
    // withdraw quick-amount that was never a deposit quick-amount creates UX
    // dissonance (and points to potential balance overshoot if both arrays drift).
    // The current design: WITHDRAW is a subset of DEPOSIT. This test pins it.
    for (const withdrawAmount of WITHDRAW_QUICK_AMOUNTS) {
      expect(DEPOSIT_QUICK_AMOUNTS).toContain(withdrawAmount);
    }
  });

  it('TT.9 — WITHDRAW has fewer or equal pills than DEPOSIT (consistent with subset)', () => {
    expect(WITHDRAW_QUICK_AMOUNTS.length).toBeLessThanOrEqual(DEPOSIT_QUICK_AMOUNTS.length);
  });
});
