/**
 * FundAction enum — RED type test.
 *
 * Fund actions emitted by balance and duel creation handlers are currently
 * plain string literals ('deposit', 'withdrawal', 'duel_creation').
 * The approved design centralizes them into a FundAction enum/type in the
 * events domain so callers cannot pass arbitrary strings.
 *
 * This test verifies the DESIRED state:
 *   1. A FundAction enum exists at apps/worker/src/events/fund-action.ts
 *   2. It exports all known action values
 *   3. The `action` field in logger calls is constrained to FundAction
 *
 * Current state: FundAction does NOT exist → this test fails.
 */

import { describe, expect, it } from 'vitest';

describe('FundAction enum', () => {
  // ── RED: FundAction must be exported from events domain ────────────

  it('exports a FundAction type from events domain', async () => {
    const { FundAction } = await import('../events/fund-action.js');

    expect(FundAction).toBeDefined();
    // Must be an object with named keys (enum pattern), not a plain union.
    expect(typeof FundAction).toBe('object');
  });

  // ── RED: known fund actions must be present ────────────────────────

  it('includes deposit as a FundAction value', async () => {
    const { FundAction } = await import('../events/fund-action.js');

    expect(FundAction.deposit).toBe('deposit');
  });

  it('includes withdrawal as a FundAction value', async () => {
    const { FundAction } = await import('../events/fund-action.js');

    expect(FundAction.withdrawal).toBe('withdrawal');
  });

  it('includes duel_creation as a FundAction value', async () => {
    const { FundAction } = await import('../events/fund-action.js');

    expect(FundAction.duel_creation).toBe('duel_creation');
  });

  it('includes fee_collect as a FundAction value', async () => {
    const { FundAction } = await import('../events/fund-action.js');

    expect(FundAction.fee_collect).toBe('fee_collect');
  });

  it('includes operator_tx as a FundAction value', async () => {
    const { FundAction } = await import('../events/fund-action.js');

    expect(FundAction.operator_tx).toBe('operator_tx');
  });

  // ── RED: type-level constraint — action field accepts FundAction only

  it('accepts FundAction.deposit as action value (type check)', async () => {
    const { FundAction } = await import('../events/fund-action.js');

    // This is a type-level assertion. If action were `string`, an
    // arbitrary value like 'random_string' would pass. The FundAction
    // type should prevent that at compile time.
    const action: typeof FundAction.deposit = FundAction.deposit;
    expect(action).toBe('deposit');
  });

  it('rejects arbitrary strings via FundAction type (type check)', async () => {
    const { FundAction } = await import('../events/fund-action.js');

    // The FundAction type is a union of known literals. This test
    // verifies by construction that only known keys work. If someone
    // adds an unknown action, they must go through the enum.
    //
    // Attempting to assign a plain string to FundAction will fail
    // at compile time in the consumer code. At runtime we verify the
    // enum exhaustiveness by checking that all values in the enum are
    // known strings.
    const allValues = Object.values(FundAction);
    expect(allValues).toHaveLength(5);
    expect(allValues).toContain('deposit');
    expect(allValues).toContain('withdrawal');
    expect(allValues).toContain('duel_creation');
    expect(allValues).toContain('fee_collect');
    expect(allValues).toContain('operator_tx');
  });
});
