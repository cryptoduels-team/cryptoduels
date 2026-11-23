/**
 * Wiring gate for `HandlerDeps` optional fields.
 *
 * `HandlerDeps` declares several dependencies as optional so tests can build a
 * partial object. That convenience has a production cost: if `bootstrap.ts`
 * forgets one, it compiles, every unit test passes, and the feature is simply
 * dead in production — no error, no log, no failing check.
 *
 * It happened at least three times: `NonceQueue` was built with
 * `redis: undefined`, the WS server was created without `redis` at all (which
 * silently disabled the mm:cooldown gate, the leave-queue cooldown release, the
 * resume-token cleanup and the live-pairing guard), and two optional deps were
 * never wired.
 *
 * The list of optional dependencies is read from `types.ts`, so a new one
 * cannot slip through: it must be wired in `bootstrap.ts` or exempted here with
 * a reason. The check reads source text on purpose — booting the worker is the
 * test that kept missing this.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const BOOTSTRAP = join(SRC, 'bootstrap.ts');
const TYPES = join(SRC, 'ws', 'types.ts');

/**
 * Optional dependencies that are deliberately not wired, and why. Every other
 * optional dependency must appear in the `new WsServer(...)` deps object.
 */
const EXEMPT: Readonly<Record<string, string>> = {
  messageSerializer:
    'never instantiated in production; outbound sends go through deliveryManager or sessions.notifyPlayer',
  onCompensationRequeue: 'declared for bot recovery; no production caller invokes it yet',
  // bot-consent-settlement-fix B1: production resolves both INSIDE
  // executeBotMatch (bot-enter-queue.ts) — the entry pre-flight reads
  // queueEntryOf through the public client it already holds, and the bot
  // wallet client is built from BOT_PRIVATE_KEY by getBotWalletClient. The
  // HandlerDeps fields are test seams only (never read outside tests).
  onChainQueueEntry: 'test seam; production reads queueEntryOf via publicClient in bot-enter-queue',
  botWalletClient:
    'test seam; production builds the wallet from BOT_PRIVATE_KEY in bot-enter-queue',
};

/** Optional members of `HandlerDeps`, read from the interface itself. */
function optionalHandlerDeps(): string[] {
  const source = readFileSync(TYPES, 'utf8');
  const start = source.indexOf('export interface HandlerDeps');
  expect(start, 'HandlerDeps is no longer an interface in ws/types.ts').toBeGreaterThan(-1);
  const body = source.slice(start, source.indexOf('\n}', start));
  const names = [...body.matchAll(/readonly\s+(\w+)\?[\s:]/g)].map((m) => m[1] as string);
  expect(names.length, 'no optional deps found — the parser is wrong').toBeGreaterThan(0);
  return names;
}

function wsServerDepsSource(): string {
  const source = readFileSync(BOOTSTRAP, 'utf8');
  // The gate pins the call *shape* on purpose. If the deps object is ever
  // extracted to a variable or spread, this fails loudly instead of slicing the
  // wrong braces and passing for the wrong reason — a change of shape has to
  // revisit the gate, not silently disable it.
  const marker = 'new WsServer(healthServer.httpServer, {';
  const start = source.indexOf(marker);
  expect(start, 'bootstrap.ts no longer inlines the WsServer deps object').toBeGreaterThan(-1);
  const end = source.indexOf('\n  });', start);
  expect(end, 'could not delimit the WsServer deps object').toBeGreaterThan(start);
  return source.slice(start, end);
}

const isWired = (block: string, key: string): boolean =>
  // Comment lines are excluded so a note like "// redis: see above" cannot
  // satisfy the gate for a dependency that is no longer passed.
  new RegExp(`^(?!\\s*//)\\s*${key}\\s*[,:]`, 'm').test(block);

describe('HandlerDeps wiring in bootstrap', () => {
  it('wires or explicitly exempts every optional dependency', () => {
    const block = wsServerDepsSource();
    const undecided = optionalHandlerDeps().filter(
      (key) => !isWired(block, key) && !(key in EXEMPT),
    );
    expect(undecided).toEqual([]);
  });

  it('keeps no stale exemptions', () => {
    const optional = optionalHandlerDeps();
    expect(Object.keys(EXEMPT).filter((key) => !optional.includes(key))).toEqual([]);
  });

  it('rejects a dependency passed explicitly as undefined or null', () => {
    // The historical failure was `new NonceQueue(client, address, undefined, wallet)`:
    // present in the object, still dead. A name-presence check alone accepts it.
    const explicitlyEmpty = optionalHandlerDeps().filter((key) =>
      new RegExp(`^\\s*${key}\\s*:\\s*(undefined|null)\\b`, 'm').test(wsServerDepsSource()),
    );
    expect(explicitlyEmpty).toEqual([]);
  });

  it('detects an unwired dependency (the gate can fail)', () => {
    const sample = 'new WsServer(httpServer, {\n    config,\n    sessions,\n  });';
    expect(isWired(sample, 'redis')).toBe(false);
    expect(isWired(sample, 'config')).toBe(true);
  });
});
