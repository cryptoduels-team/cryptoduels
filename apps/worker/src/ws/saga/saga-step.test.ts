/**
 * Saga step engine tests — verify ordering, step tracking, error propagation.
 *
 * The engine runs steps forward and throws on failure.
 * Compensation is handled by the caller (saga), not the engine.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSagaEngine, type SagaStep } from './saga-step.js';

// ── Helpers ───────────────────────────────────────────────────────────

interface TestContext {
  currentStep: number;
  status:
    | 'running'
    | 'compensating'
    | 'completed'
    | 'compensated'
    | 'failed'
    | 'failed-needs-manual';
  data: Record<string, unknown>;
  sagaId?: string;
  error?: string;
  executedSteps: string[];
  _pastIrreversibleBoundary?: boolean;
}

function makeContext(sagaId?: string): TestContext {
  return {
    currentStep: -1,
    status: 'running',
    data: {},
    sagaId,
    executedSteps: [],
  };
}

function makeStep(
  name: string,
  execute: (ctx: TestContext) => Promise<void>,
  canRollback = true,
): SagaStep<TestContext> {
  return {
    name,
    execute: async (ctx) => {
      ctx.executedSteps.push(name);
      await execute(ctx);
    },
    canRollback,
  };
}

/** Persist mock — tracks calls. */
function makePersist(): {
  calls: Array<{ step: number; status: string }>;
  fn: (ctx: TestContext) => Promise<void>;
} {
  const calls: Array<{ step: number; status: string }> = [];
  const fn = async (ctx: TestContext) => {
    calls.push({ step: ctx.currentStep, status: ctx.status });
  };
  return { calls, fn };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('createSagaEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  describe('step execution order', () => {
    it('executes steps in order 0..N', async () => {
      const steps: SagaStep<TestContext>[] = [
        makeStep('step-a', async () => {}),
        makeStep('step-b', async () => {}),
        makeStep('step-c', async () => {}),
      ];

      const ctx = makeContext();
      const result = await createSagaEngine(steps, ctx);

      expect(result.executedSteps).toEqual(['step-a', 'step-b', 'step-c']);
      expect(result.status).toBe('completed');
    });

    it('persists saga state after each step', async () => {
      const steps: SagaStep<TestContext>[] = [
        makeStep('step-a', async () => {}),
        makeStep('step-b', async () => {}),
      ];

      const ctx = makeContext();
      const persist = makePersist();

      await createSagaEngine(steps, ctx, persist.fn);

      // Should have persisted at step 0 and step 1
      expect(persist.calls.length).toBeGreaterThanOrEqual(2);
      expect(persist.calls[0].step).toBe(0);
      expect(persist.calls[0].status).toBe('running');
      expect(persist.calls[1].step).toBe(1);
      expect(persist.calls[1].status).toBe('running');
    });

    it('throws on step failure with error message', async () => {
      const steps: SagaStep<TestContext>[] = [
        makeStep('step-a', async () => {}),
        makeStep('step-b', async () => {
          throw new Error('step-b failed');
        }),
        makeStep('step-c', async () => {}),
      ];

      const ctx = makeContext();

      await expect(createSagaEngine(steps, ctx)).rejects.toThrow('step-b failed');

      // step-a executed, step-b attempted, step-c did NOT execute
      expect(ctx.executedSteps).toContain('step-a');
      expect(ctx.executedSteps).toContain('step-b');
      expect(ctx.executedSteps).not.toContain('step-c');
    });

    it('no steps execute when first step fails', async () => {
      const steps: SagaStep<TestContext>[] = [
        makeStep('step-a', async () => {
          throw new Error('first step fails');
        }),
        makeStep('step-b', async () => {}),
      ];

      const ctx = makeContext();

      await expect(createSagaEngine(steps, ctx)).rejects.toThrow('first step fails');

      expect(ctx.executedSteps).toContain('step-a');
      expect(ctx.executedSteps).not.toContain('step-b');
    });
  });

  describe('error propagation', () => {
    it('throws with the step error message', async () => {
      const steps: SagaStep<TestContext>[] = [
        makeStep('step-a', async () => {}),
        makeStep('step-b', async () => {
          throw new Error('specific error message');
        }),
      ];

      const ctx = makeContext();

      await expect(createSagaEngine(steps, ctx)).rejects.toThrow('specific error message');
    });

    it('handles non-Error throws', async () => {
      const steps: SagaStep<TestContext>[] = [
        makeStep('step-a', async () => {
          throw 'string error';
        }),
      ];

      const ctx = makeContext();

      await expect(createSagaEngine(steps, ctx)).rejects.toBe('string error');
    });
  });

  describe('canRollback flag', () => {
    it('tracks succeeded steps for caller compensation', async () => {
      const steps: SagaStep<TestContext>[] = [
        makeStep('step-a', async () => {}, true),
        makeStep('step-b', async () => {}, false),
        makeStep(
          'step-c',
          async () => {
            throw new Error('fail');
          },
          true,
        ),
      ];

      const ctx = makeContext();

      try {
        await createSagaEngine(steps, ctx);
      } catch {
        // Expected
      }

      // step-a and step-b executed (step-c failed after being added)
      expect(ctx.executedSteps).toContain('step-a');
      expect(ctx.executedSteps).toContain('step-b');
      expect(ctx.executedSteps).toContain('step-c');
    });
  });

  describe('irreversibleBoundaryIndex', () => {
    function makeStepWithBoundary(
      name: string,
      execute: (ctx: TestContext) => Promise<void>,
      canRollback = true,
      boundaryIndex?: number,
    ): SagaStep<TestContext> {
      return {
        name,
        execute: async (ctx) => {
          ctx.executedSteps.push(name);
          await execute(ctx);
        },
        canRollback,
        irreversibleBoundaryIndex: boundaryIndex,
      };
    }

    it('sets _pastIrreversibleBoundary when execution crosses boundary', async () => {
      const boundaryIndex = 2; // resolveDuel is at index 2
      const steps: SagaStep<TestContext>[] = [
        makeStepWithBoundary('step-0', async () => {}, true, boundaryIndex),
        makeStepWithBoundary('step-1', async () => {}, true, boundaryIndex),
        makeStepWithBoundary('resolveDuel', async () => {}, false, boundaryIndex),
        makeStepWithBoundary('step-3', async () => {}, true, boundaryIndex),
      ];

      const ctx = makeContext();

      // All steps succeed — boundary should be crossed
      await createSagaEngine(steps, ctx);

      expect(ctx._pastIrreversibleBoundary).toBe(true);
      expect(ctx.executedSteps).toEqual(['step-0', 'step-1', 'resolveDuel', 'step-3']);
    });

    it('step after boundary fails → _pastIrreversibleBoundary is true', async () => {
      // Spec Scenario: R3 — saga at step 5 (adjustBalances), after resolveDuel succeeded
      const boundaryIndex = 3; // resolveDuel at index 3
      const steps: SagaStep<TestContext>[] = [
        makeStepWithBoundary('lockPlayers', async () => {}, true, boundaryIndex),
        makeStepWithBoundary('createDuel', async () => {}, true, boundaryIndex),
        makeStepWithBoundary('waitVrf', async () => {}, true, boundaryIndex),
        makeStepWithBoundary('resolveDuel', async () => {}, false, boundaryIndex),
        makeStepWithBoundary(
          'adjustBalances',
          async () => {
            throw new Error('Redis error');
          },
          true,
          boundaryIndex,
        ),
      ];

      const ctx = makeContext('duel-abc');

      try {
        await createSagaEngine(steps, ctx);
        throw new Error('should have thrown');
      } catch {
        // Expected — step 4 (adjustBalances) failed
      }

      // Boundary was crossed (resolveDuel at index 3 succeeded)
      expect(ctx._pastIrreversibleBoundary).toBe(true);

      // 4 steps executed (lockPlayers through resolveDuel, plus adjustBalances attempt)
      expect(ctx.executedSteps).toEqual([
        'lockPlayers',
        'createDuel',
        'waitVrf',
        'resolveDuel',
        'adjustBalances',
      ]);
    });

    it('no _pastIrreversibleBoundary when failure is before boundary', async () => {
      const boundaryIndex = 3;
      const steps: SagaStep<TestContext>[] = [
        makeStepWithBoundary('step-0', async () => {}, true, boundaryIndex),
        makeStepWithBoundary(
          'step-1',
          async () => {
            throw new Error('fail early');
          },
          true,
          boundaryIndex,
        ),
      ];

      const ctx = makeContext();

      try {
        await createSagaEngine(steps, ctx);
        throw new Error('should have thrown');
      } catch {
        // Expected — step 1 failed before boundary
      }

      // Should NOT have crossed boundary
      expect(ctx._pastIrreversibleBoundary).toBeUndefined();
      expect(ctx.executedSteps).toEqual(['step-0', 'step-1']);
    });
  });
});
