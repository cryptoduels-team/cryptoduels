import { z } from 'zod';

/**
 * Disables Zod's JIT schema compilation for the current runtime.
 *
 * Zod 4 probes eval availability by calling `new Function("")` once before
 * the first parse. Under the strict Content-Security-Policy this app ships
 * in production (`script-src` without `'unsafe-eval'`), the browser reports
 * that swallowed probe as a `securitypolicyviolation` in DevTools — even
 * though Zod catches the throw and falls back to the interpreted parser.
 * Setting `jitless` skips the probe entirely, so no violation is reported
 * and Zod uses the interpreted parser from the start.
 *
 * Apply in the browser runtime only: the Node.js worker has no CSP and
 * keeps the JIT parsing speedup.
 */
export function configureZodJitless(): void {
  z.config({ jitless: true });
}
