/**
 * Worker bridge step factory.
 *
 * Wraps async worker calls in try-catch with structured error
 * reporting. Step definitions created through this factory
 * automatically handle errors without crashing the scenario.
 *
 * Usage:
 *   const bridge = createWorkerBridge(state, () => workerInstance);
 *   bridge.defWhen(/se intenta emparejar$/, async () => { ... });
 */

import { When, Given, Then } from '@cucumber/cucumber';

/**
 * Create a step definition that bridges to an async worker call.
 *
 * @param state - The scenario state object (for error logging)
 * @param _workerGetter - Function that returns the worker instance
 * @returns A factory for registering When/Given/Then/And steps
 */
export function createWorkerBridge(
  state: { wsMessages: Array<{ type: string; payload: Record<string, unknown> }> },
  _workerGetter: () => unknown,
): {
  defWhen: (
    regex: RegExp,
    fn: (this: unknown) => Promise<void>,
  ) => void;
  defGiven: (
    regex: RegExp,
    fn: (this: unknown) => Promise<void>,
  ) => void;
  defThen: (
    regex: RegExp,
    fn: (this: unknown) => Promise<void>,
  ) => void;
  defAnd: (
    regex: RegExp,
    fn: (this: unknown) => Promise<void>,
  ) => void;
} {
  const makeHandler = (
    fn: (this: unknown) => Promise<void>,
  ): ((this: unknown, ...args: string[]) => Promise<void>) => {
    return async function (this: unknown, ..._args: string[]) {
      try {
        await fn.call(this);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        state.wsMessages.push({
          type: 'worker:error',
          payload: { step: fn.name || '(anonymous)', error: msg },
        });
      }
    };
  };

  return {
    defWhen(regex: RegExp, fn: (this: unknown) => Promise<void>) {
      When(regex, makeHandler(fn));
    },
    defGiven(regex: RegExp, fn: (this: unknown) => Promise<void>) {
      Given(regex, makeHandler(fn));
    },
    defThen(_regex: RegExp, fn: (this: unknown) => Promise<void>) {
      // Then steps are assertions — do NOT swallow errors.
      // Use defWhen/defGiven for error-absorbing action steps.
      When(_regex, fn);
    },
    defAnd(_regex: RegExp, fn: (this: unknown) => Promise<void>) {
      Then(_regex, fn);
    },
  };
}