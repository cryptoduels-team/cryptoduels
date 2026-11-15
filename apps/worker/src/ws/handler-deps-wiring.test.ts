/**
 * Wiring gate for `HandlerDeps` optional fields.
 *
 * `HandlerDeps` declares several dependencies as optional so tests can build a
 * partial object. That convenience has a production cost: if `bootstrap.ts`
 * forgets one, it compiles, every unit test passes, and the feature is simply
 * dead in production — no error, no log, no failing check.
 *
 * It happened twice. `NonceQueue` was constructed with `redis: undefined`, and
 * the WS server was created without `redis` at all, which silently disabled the
 * mm:cooldown anti-spam gate, the leave-queue cooldown release and the
 * live-pairing check that protects a pair that is still signing.
 *
 * This test reads the construction site and fails when a dependency goes
 * missing. It is deliberately a source-text check: the alternative is booting
 * the whole worker, and that is the test that would have missed it.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const BOOTSTRAP = join(dirname(fileURLToPath(import.meta.url)), '..', 'bootstrap.ts');

/** Every optional dependency of `HandlerDeps` (apps/worker/src/ws/types.ts). */
const OPTIONAL_DEPS = [
  'redis',
  'bus',
  'deliveryManager',
  'playerMutex',
  'chessManager',
  'chessBot',
  'pongManager',
  'pauseController',
  'fencingToken',
  'onAuthenticated',
  'resumeTokenStore',
] as const;

function wsServerDepsSource(): string {
  const source = readFileSync(BOOTSTRAP, 'utf8');
  const start = source.indexOf('new WsServer(');
  expect(start, 'bootstrap.ts no longer constructs a WsServer').toBeGreaterThan(-1);
  const end = source.indexOf('\n  });', start);
  expect(end, 'could not delimit the WsServer deps object').toBeGreaterThan(start);
  return source.slice(start, end);
}

describe('HandlerDeps wiring in bootstrap', () => {
  it('passes every optional dependency to the WsServer', () => {
    const block = wsServerDepsSource();
    const missing = OPTIONAL_DEPS.filter(
      (key) => !new RegExp(`^\\s*${key}\\s*[,:]`, 'm').test(block),
    );
    expect(missing).toEqual([]);
  });

  it('detects a missing dependency (the gate can fail)', () => {
    // Proves the regex is not vacuous: `redis` is absent from this sample.
    const sample = 'new WsServer(httpServer, {\n    config,\n    sessions,\n  });';
    expect(/^\s*redis\s*[,:]/m.test(sample)).toBe(false);
    expect(/^\s*config\s*[,:]/m.test(sample)).toBe(true);
  });
});
