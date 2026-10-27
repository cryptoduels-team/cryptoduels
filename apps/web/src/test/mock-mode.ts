/**
 * Load a module with a chosen `NEXT_PUBLIC_MOCK_MODE`.
 *
 * `IS_MOCK_MODE` is a module-level constant read from the environment, so a test
 * that wants the other branch cannot flip a variable — it has to change the env
 * and load a fresh copy of the module graph. That is the point: the branch under
 * test is the production one, not a value the test injected.
 *
 * Before this helper, seventeen suites each mocked `@/shared/lib/env` with a
 * getter over a mutable ref. Those mocks asserted the fake; a real change to how
 * mock mode is resolved would have failed no test at all.
 *
 * ```ts
 * const { DuelContent } = await importWithMockMode('@/duels/ui/DuelContent', false);
 * ```
 *
 * The env is restored and the registry reset afterwards, so a suite that uses
 * this cannot leak its mode into the next file.
 */
import { vi } from 'vitest';

/** Restore the environment and the module registry — call from `afterEach`. */
export function resetMockMode(): void {
  vi.unstubAllEnvs();
  vi.resetModules();
}

/**
 * Import `modulePath` with `NEXT_PUBLIC_MOCK_MODE` set to `mockMode`.
 *
 * @param modulePath the module specifier, e.g. `'@/duels/ui/DuelContent'`
 * @param mockMode whether the module should load in mock mode
 */
export async function importWithMockMode<T>(modulePath: string, mockMode: boolean): Promise<T> {
  vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', String(mockMode));
  vi.resetModules();
  return (await import(/* @vite-ignore */ modulePath)) as T;
}
