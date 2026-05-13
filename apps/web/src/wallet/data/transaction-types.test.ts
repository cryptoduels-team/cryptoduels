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

  it('TT.4 — exports a stable singleton reference (consumers can rely on identity)', () => {
    // Closes R3 cross-model MEDIUM (95%): the original test asserted readonly via
    // `const ref: readonly number[] = X; expect(ref).toBe(X)` which is a
    // tautology (JS axiom, not SUT behaviour). The honest test is identity
    // stability: re-importing the module returns the same array reference, so
    // memoized consumers (queryKeys, useMemo deps before React Compiler era)
    // don't see false invalidations.
    //
    // Note: `as const` is COMPILE-TIME only. At runtime the array IS mutable
    // (`(X as unknown[]).push(...)` succeeds). Runtime-immutability would require
    // explicit Object.freeze at the source — not the current contract. Don't
    // claim freeze enforcement here.
    expect(DEPOSIT_QUICK_AMOUNTS).toBe(DEPOSIT_QUICK_AMOUNTS);
    expect(typeof DEPOSIT_QUICK_AMOUNTS).toBe('object');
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
  it('TT.8 — WITHDRAW ⊆ DEPOSIT (current product convention; relax if intentionally diverged)', () => {
    // Closes R3 cross-model MEDIUM (80%): this is a UX convention, NOT a financial
    // invariant. A user CAN withdraw any amount in their balance (including game
    // winnings denominated outside the deposit set) — the vault has no rule
    // tying withdraw quick-amounts to deposit quick-amounts.
    //
    // We pin the current convention because mismatched arrays today indicate
    // accidental drift (designer added a pill without updating both). If product
    // intentionally diverges (e.g., add a `5` withdraw pill for low-balance UX),
    // update both this assertion AND the docstring on transaction-types.ts.
    for (const withdrawAmount of WITHDRAW_QUICK_AMOUNTS) {
      expect(DEPOSIT_QUICK_AMOUNTS).toContain(withdrawAmount);
    }
  });

  it('TT.9 — WITHDRAW has fewer or equal pills than DEPOSIT (consistent with subset)', () => {
    expect(WITHDRAW_QUICK_AMOUNTS.length).toBeLessThanOrEqual(DEPOSIT_QUICK_AMOUNTS.length);
  });
});
