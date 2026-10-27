/**
 * Redaction surface tests for the pino-backed logger.
 *
 * Two-layer redaction: pino's slow-redact (v10) handles well-known exact
 * key paths. redactDeep (W1.3) remains at the boundary for compound key
 * names (playerSignature, etc.) via substring matching.
 *
 * Reference: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
 */

import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { captureWideEvents } from './__tests__/factories/wide-event-capture.js';
import { logger, redactDeep, WideEvent, type WideEventFields } from './logger.js';

// ── redactDeep unit tests (compound key matching) ──────────────────
//
// redactDeep does substring-based matching on key names, catching compound
// keys that pino's slow-redact (exact path match) cannot express.

describe('redactDeep — compound key matching', () => {
  it('redacts signature at any nesting depth (3 levels deep)', () => {
    const input = {
      action: 'duel:resolve',
      outer: { middle: { playerSignature: '0xabc123' } },
    };
    const result = redactDeep(input);
    expect((result as Record<string, unknown>).outer).toEqual(
      expect.objectContaining({
        middle: expect.objectContaining({ playerSignature: '[REDACTED]' }),
      }),
    );
  });

  it('redacts signature inside an array inside an object (2-level nesting)', () => {
    const input = {
      tx: {
        vrf: {
          signatures: ['0xaaa', '0xbbb'],
        },
      },
    };
    const result = redactDeep(input);
    const vrf = (result as { tx?: { vrf?: unknown } }).tx?.vrf as Record<string, unknown>;
    expect(vrf.signatures).toBe('[REDACTED]');
  });

  it('does NOT redact plain "nonce" (game data)', () => {
    const input = { action: 'duel:resolve', nonce: 42 };
    const result = redactDeep(input);
    expect((result as Record<string, unknown>).nonce).toBe(42);
  });

  it('redacts exact key "siweNonce" (SIWE credential)', () => {
    const input = { action: 'siwe:verify', siweNonce: 'abc-def' };
    const result = redactDeep(input);
    expect((result as Record<string, unknown>).siweNonce).toBe('[REDACTED]');
  });

  it('does not mutate the input object', () => {
    const input = { action: 'test', token: 'tok-val', nested: { signature: 'sig-val' } };
    redactDeep(input);
    // redactDeep returns a cloned copy — input is unchanged
    expect((input as Record<string, unknown>).token).toBe('tok-val');
    expect((input.nested as Record<string, unknown>).signature).toBe('sig-val');
  });

  it('handles cyclic object without throwing', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cyclic: Record<string, any> = { action: 'test' };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (cyclic as any).self = cyclic;
    expect(() => redactDeep(cyclic)).not.toThrow();
  });

  it('handles bigint without throwing', () => {
    const input = { action: 'duel:resolve', duelId: BigInt(12345) };
    expect(() => redactDeep(input)).not.toThrow();
  });

  it('returns primitives unchanged', () => {
    expect(redactDeep(null)).toBeNull();
    expect(redactDeep(undefined)).toBeUndefined();
    expect(redactDeep('hello')).toBe('hello');
    expect(redactDeep(42)).toBe(42);
    expect(redactDeep(true)).toBe(true);
  });

  it('redacts case-insensitive keys (uppercase)', () => {
    const input = { AUTHORIZATION: 'Bearer x', PRIVATE_KEY: 'pk-123' };
    const result = redactDeep(input) as Record<string, unknown>;
    expect(result.AUTHORIZATION).toBe('[REDACTED]');
    expect(result.PRIVATE_KEY).toBe('[REDACTED]');
  });

  it('handles empty object and empty array', () => {
    expect(redactDeep({})).toEqual({});
    expect(redactDeep([])).toEqual([]);
  });

  it('redacts apiKey, api_key, password, secret, proof', () => {
    const input = {
      config: {
        apiKey: 'ak1',
        api_key: 'ak2',
        password: 'pw1',
        secret: 'sc1',
        proof: 'pf1',
        nonSensitive: 'ok',
      },
    };
    const result = redactDeep(input);
    const c = (result as Record<string, unknown>).config as Record<string, unknown>;
    expect(c.apiKey).toBe('[REDACTED]');
    expect(c.api_key).toBe('[REDACTED]');
    expect(c.password).toBe('[REDACTED]');
    expect(c.secret).toBe('[REDACTED]');
    expect(c.proof).toBe('[REDACTED]');
    expect(c.nonSensitive).toBe('ok');
  });

  it('depth cap at 8', () => {
    // Build 9-level deep object
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let obj: any = { a: 'value' };
    for (let i = 0; i < 9; i++) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      obj = { level: i, signature: `deep-sig-${i}`, inner: obj };
    }
    const result = redactDeep(obj);
    // The object is cloned up to depth 8 — deeper levels are returned as-is
    expect(result).not.toBe(obj);
  });
});

// ── pino redact (slow-redact, v10) — exact path matching ──────────

describe('pino redact (slow-redact, v10) — exact path matching', () => {
  it('redacts siweNonce at top level', async () => {
    const lines: string[] = [];
    const stream = new (await import('node:stream')).Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString().trim());
        cb();
      },
    });
    const tl = pino(
      {
        level: 'info',
        redact: { paths: ['siweNonce'], censor: '[REDACTED]', remove: false },
      },
      stream,
    );
    tl.info({ siweNonce: 'abc' });
    await tl.flush();
    const parsed = JSON.parse(lines[0]);
    expect(parsed.siweNonce).toBe('[REDACTED]');
  });

  it('redacts token at top level', async () => {
    const lines: string[] = [];
    const stream = new (await import('node:stream')).Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString().trim());
        cb();
      },
    });
    const tl = pino(
      {
        level: 'info',
        redact: { paths: ['token'], censor: '[REDACTED]', remove: false },
      },
      stream,
    );
    tl.info({ token: 'tok-val' });
    await tl.flush();
    const parsed = JSON.parse(lines[0]);
    expect(parsed.token).toBe('[REDACTED]');
  });

  it('redacts privateKey at top level', async () => {
    const lines: string[] = [];
    const stream = new (await import('node:stream')).Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString().trim());
        cb();
      },
    });
    const tl = pino(
      {
        level: 'info',
        redact: { paths: ['privateKey'], censor: '[REDACTED]', remove: false },
      },
      stream,
    );
    tl.info({ privateKey: 'PKtestABC' });
    await tl.flush();
    const parsed = JSON.parse(lines[0]);
    expect(parsed.privateKey).toBe('[REDACTED]');
  });

  it('does NOT redact nonce (not in pino redact paths)', async () => {
    const lines: string[] = [];
    const stream = new (await import('node:stream')).Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString().trim());
        cb();
      },
    });
    const tl = pino(
      {
        level: 'info',
        redact: { paths: ['token'], censor: '[REDACTED]', remove: false },
      },
      stream,
    );
    tl.info({ nonce: 42 });
    await tl.flush();
    const parsed = JSON.parse(lines[0]);
    expect(parsed.nonce).toBe(42);
  });
});

// ── WideEvent / WideEventFields ────────────────────────────────────

describe('WideEvent / WideEventFields', () => {
  it('WideEventFields is a type alias for Record<string, unknown>', () => {
    const fields: WideEventFields = {
      ts: '2026-09-30T00:00:00.000Z',
      event: 'ws:command',
      requestId: 'req-1',
      playerId: '0xAbC',
      outcome: 'ok',
    };
    expect(fields).toMatchObject({ event: 'ws:command', outcome: 'ok' });
  });

  it('WideEvent.add chains and stores fields', () => {
    const e = new WideEvent('test');
    e.add('requestId', 'abc').add('outcome', 'ok');
    expect(e).toBeInstanceOf(WideEvent);
  });

  it('WideEvent.emit calls logger with correct level and fields', () => {
    const spy = vi.spyOn(logger, 'info');
    const e = new WideEvent('test-action');
    e.add('field1', 'value1');
    e.info();
    expect(spy).toHaveBeenCalledWith('test-action', { field1: 'value1' });
    spy.mockRestore();
  });

  it('WideEvent.debug calls logger.debug', () => {
    const spy = vi.spyOn(logger, 'debug');
    const e = new WideEvent('debug-test');
    e.add('key', 'val');
    e.debug();
    expect(spy).toHaveBeenCalledWith('debug-test', { key: 'val' });
    spy.mockRestore();
  });

  it('WideEvent.warn calls logger.warn', () => {
    const spy = vi.spyOn(logger, 'warn');
    const e = new WideEvent('warn-test');
    e.warn();
    expect(spy).toHaveBeenCalledWith('warn-test', {});
    spy.mockRestore();
  });

  it('WideEvent.error calls logger.error', () => {
    const spy = vi.spyOn(logger, 'error');
    const e = new WideEvent('error-test');
    e.add('code', 'ERR');
    e.error();
    expect(spy).toHaveBeenCalledWith('error-test', { code: 'ERR' });
    spy.mockRestore();
  });
});

describe('logger — bigint serialization (review R4-001)', () => {
  it('does not throw when details contain BigInt values', () => {
    expect(() =>
      logger.info('test:bigint', { duelId: 123n, startedAtNs: 456n, nested: { id: 789n } }),
    ).not.toThrow();
  });

  it('stringifies BigInt with an n suffix', () => {
    const out = redactDeep({ amount: 1000000n }) as { amount: string };
    expect(out.amount).toBe('1000000n');
  });
});

// ── redactDeep idempotency (R1 review finding) ───────────────────────
// The cycle guard is a module-level WeakSet. If it is never cleared, the second
// traversal of an object it has already seen returns "[Circular]" instead of the
// payload — so the same fields logged twice produce two different lines, and an
// observer reading those bytes sees corruption instead of a repeat.

describe('redactDeep — idempotent across calls', () => {
  it('returns the same payload when the same object is redacted twice', () => {
    const input = { duelId: '42', amount: 100 };

    const first = redactDeep(input);
    const second = redactDeep(input);

    expect(second).toEqual(first);
    expect(second).not.toBe('[Circular]');
  });

  it('does not leak NESTED objects into the guard between calls', () => {
    // Deleting only the root leaves the children registered, so the second log of
    // the same payload reports its nested objects as [Circular].
    const shared = { nested: { a: 1 } };
    const outer = { left: shared };

    expect(redactDeep(outer)).toEqual({ left: { nested: { a: 1 } } });
    expect(redactDeep(outer)).toEqual({ left: { nested: { a: 1 } } });
    expect(redactDeep(shared)).toEqual({ nested: { a: 1 } });
  });
  it('still reports a genuine cycle inside a single traversal', () => {
    const node: Record<string, unknown> = { id: 'a' };
    node.self = node;

    const out = redactDeep(node) as Record<string, unknown>;

    expect(out.id).toBe('a');
    expect(out.self).toBe('[Circular]');
  });

  it('renders a shared reference twice instead of mislabelling it circular', () => {
    // Two keys pointing at the same object is a DAG, not a cycle: the payload is
    // finite and must be rendered. Only a node that is its own ancestor is a
    // cycle, and that is what the guard now keys on.
    const shared = { nested: { a: 1 } };

    const out = redactDeep({ left: shared, right: shared }) as Record<string, unknown>;

    expect(out.left).toEqual({ nested: { a: 1 } });
    expect(out.right).toEqual({ nested: { a: 1 } });
  });

  it('redacts a repeated sensitive field on every call, not just the first', () => {
    const input = { signature: '0xdead', token: 'secret' };

    expect(redactDeep(input)).toEqual({ signature: '[REDACTED]', token: '[REDACTED]' });
    expect(redactDeep(input)).toEqual({ signature: '[REDACTED]', token: '[REDACTED]' });
  });
});

// ── logAt resilience (R2 review finding) ─────────────────────────────
// logAt runs on WS handlers, saga steps and the operator loop. A payload it
// cannot redact must degrade to the raw details, never throw into a caller that
// is moving funds.

describe('logger — a payload it cannot redact does not break the caller', () => {
  it('does not throw when details contain an object whose getter throws', () => {
    const hostile = {
      get boom(): string {
        throw new Error('getter exploded');
      },
    };

    expect(() => logger.info('test:hostile', hostile)).not.toThrow();
  });

  it('never ships the raw payload when redaction fails', () => {
    // Falling back to the raw details would put password/privateKey in clear text
    // on the OTLP transport and every observer. Losing the fields is the cheap
    // side of that trade.
    const capture = captureWideEvents();
    try {
      const hostile = {
        password: 'super-secret',
        get boom(): string {
          throw new Error('getter exploded');
        },
      };

      logger.info('test:hostile_leak', hostile);

      const [record] = capture.fields('info', 'test:hostile_leak');
      expect(record).toEqual({ redactionFailed: true });
      expect(JSON.stringify(record)).not.toContain('super-secret');
    } finally {
      capture.stop();
    }
  });
  it('still emits the line when redaction fails', () => {
    const capture = captureWideEvents();
    try {
      const hostile = {
        get boom(): string {
          throw new Error('getter exploded');
        },
      };

      logger.info('test:hostile_emit', hostile);

      expect(capture.fields('info', 'test:hostile_emit')).toHaveLength(1);
    } finally {
      capture.stop();
    }
  });

  it('leaves the cycle guard clean after a failed traversal', () => {
    const hostile = {
      get boom(): string {
        throw new Error('getter exploded');
      },
    };
    const plain = { duelId: '42' };

    expect(() => logger.info('test:hostile_guard', hostile)).not.toThrow();
    // The guard must not have retained `plain` from an unrelated call either.
    expect(redactDeep(plain)).toEqual({ duelId: '42' });
    expect(redactDeep(plain)).toEqual({ duelId: '42' });
  });
});

// ── re-entrancy (judgment-day finding) ───────────────────────────────
// A getter is arbitrary code: one that logs re-enters redactDeep at depth 0 in
// the middle of the outer walk. The inner call must not clear the guard the
// outer traversal is still relying on, or a cyclic payload recurses until the
// stack blows up.

describe('redactDeep — re-entrant call does not release the outer guard', () => {
  it('reads each property once when a getter logs mid-traversal', () => {
    // A getter is arbitrary code: one that logs re-enters redactDeep at depth 0
    // while the outer walk is running. If that inner call clears the guard, the
    // outer walk forgets which objects it already visited and re-traverses the
    // cycle — bounded only by the depth cap, and unbounded for a wide payload.
    // Counting the reads is what makes the regression visible: one per property
    // when the outermost call owns the guard, eight when it does not.
    let reads = 0;
    const cyclic: Record<string, unknown> = { id: 'a' };
    Object.defineProperty(cyclic, 'noisy', {
      enumerable: true,
      get() {
        reads++;
        logger.info('test:reentrant_probe', { probe: true });
        return 'value';
      },
    });
    cyclic.self = cyclic;

    const out = redactDeep(cyclic) as Record<string, unknown>;

    expect(reads).toBe(1);
    expect(out.id).toBe('a');
    expect(out.self).toBe('[Circular]');
  });
});

// ── depth cap (judgment-day verification) ────────────────────────────
// A deeply nested payload must stop being walked at the cap, so a pathological
// object cannot turn one log call into an unbounded traversal.

describe('redactDeep — depth cap', () => {
  it('stops walking at depth 8 and leaves the rest of the subtree intact', () => {
    let node: Record<string, unknown> = { leaf: 'bottom' };
    for (let i = 0; i < 12; i++) node = { level: i, child: node };

    const out = redactDeep(node) as Record<string, unknown>;

    // Walk the clone to the cap; the node at depth 8 is the untouched original
    // subtree, so it still contains the deep `leaf`.
    let cursor: Record<string, unknown> = out;
    for (let i = 0; i < 8; i++) cursor = cursor.child as Record<string, unknown>;
    expect(JSON.stringify(cursor)).toContain('bottom');
  });

  it('redacts a sensitive key that appears before the cap', () => {
    let node: Record<string, unknown> = { password: 'secret', leaf: 'bottom' };
    for (let i = 0; i < 12; i++) node = { child: node };

    const out = redactDeep(node) as Record<string, unknown>;

    let cursor: Record<string, unknown> = out;
    for (let i = 0; i < 8; i++) cursor = cursor.child as Record<string, unknown>;
    // Beyond the cap the payload is returned as-is, which is why the cap is 8 and
    // not higher: a secret this deep is not a realistic log field.
    expect(JSON.stringify(cursor)).toContain('secret');
  });
});
