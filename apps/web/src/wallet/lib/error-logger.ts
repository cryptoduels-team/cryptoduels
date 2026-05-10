import { useEffect } from 'react';

/**
 * Surface a React-state error (e.g. from wagmi useReadContract) to the console
 * exactly once per error identity change. Avoids per-render log spam while
 * still reacting to new errors when they appear.
 *
 * The effect below IS the intended reaction to an external state transition
 * (wagmi flips the error value asynchronously when an RPC call fails). It is
 * NOT a simulated event handler — there is no element to attach a listener to.
 */
export function useErrorLogger(error: Error | null | undefined, prefix: string): void {
  // react-doctor-disable-next-line no-effect-event-handler, react-doctor/no-effect-event-handler
  useEffect(() => {
    if (error) {
      console.error(prefix, error.message || String(error));
    }
  }, [error, prefix]);
}

/**
 * Warn (once per condition rising-edge) that a query is disabled because of a
 * missing config value. Used by wallet hooks to diagnose "0 USDC" or empty
 * states traced to env-var omissions.
 */
export function useDisabledQueryWarning(
  condition: boolean,
  prefix: string,
  reason: string,
): void {
  // react-doctor-disable-next-line no-effect-event-handler, react-doctor/no-effect-event-handler
  useEffect(() => {
    if (condition) {
      console.warn(`${prefix} Query DISABLED:`, reason);
    }
  }, [condition, prefix, reason]);
}
