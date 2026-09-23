import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * A 'use client' component must be able to import '@/config/env'.
 *
 * The wallet, lobby and matchmaking pages all reach this module through
 * src/contracts/addresses.ts, and the browser has no `process.exit` — which is
 * precisely how the shared loadWebEnv() detects that it was bundled for the
 * client and refuses to run. Deriving the client-safe constants from it makes
 * the module unusable exactly where its own documentation says it is safe,
 * and the resulting throw is swallowed by the error boundary: the page renders
 * "Algo salió mal" with a 200 and every locator times out.
 */
describe('@/config/env is importable from client code', () => {
  const originalExit = process.exit;

  afterEach(() => {
    Object.defineProperty(process, 'exit', {
      value: originalExit,
      configurable: true,
      writable: true,
    });
    vi.resetModules();
  });

  it('evaluates its constants with no process.exit available (the browser case)', async () => {
    Reflect.deleteProperty(process, 'exit');
    vi.resetModules();

    const mod = await import('./env');

    // Client env re-exports must be usable in the browser (no process.exit).
    expect(typeof mod.CHAIN_ID).toBe('number');
    expect(typeof mod.VAULT_ADDRESS).toBe('string');
    expect(typeof mod.MOCK_MODE).toBe('boolean');
  });

  it('does not re-export the server-only validated env', async () => {
    const mod = await import('./env');
    expect(Object.keys(mod)).not.toContain('webEnv');
  });
});
