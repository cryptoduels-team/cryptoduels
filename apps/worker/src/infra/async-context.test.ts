/**
 * Request-scoped logging context tests.
 *
 * Covers scope isolation under concurrency (the reason AsyncLocalStorage is
 * used instead of a module-level field): interleaved async work must never
 * leak one player's context into another's log lines.
 */

import { describe, expect, it } from 'vitest';
import {
  currentContextFields,
  enrichContext,
  getContext,
  runWithContext,
} from './async-context.js';

describe('async-context', () => {
  it('runs a callback inside its own context scope', () => {
    const seen = runWithContext({ playerId: '0xabc', command: 'queue:join' }, () => getContext());
    expect(seen).toEqual({ playerId: '0xabc', command: 'queue:join' });
  });

  it('returns no context outside a scope', () => {
    expect(getContext()).toBeUndefined();
    expect(currentContextFields()).toEqual({});
  });

  it('enrichContext mutates the current scope and is a no-op outside it', () => {
    runWithContext({ playerId: '0xabc' }, () => {
      enrichContext({ correlationId: 'corr-1', command: 'duel:choose' });
      expect(getContext()).toEqual({
        playerId: '0xabc',
        correlationId: 'corr-1',
        command: 'duel:choose',
      });
    });

    // Outside any scope the call must not throw.
    expect(() => enrichContext({ command: 'queue:leave' })).not.toThrow();
  });

  it('currentContextFields drops undefined keys', () => {
    runWithContext({ playerId: '0xabc' }, () => {
      expect(currentContextFields()).toEqual({ playerId: '0xabc' });
      enrichContext({ duelId: 42 });
      expect(currentContextFields()).toEqual({ playerId: '0xabc', duelId: 42 });
    });
  });

  it('isolates concurrent scopes that interleave across awaits', async () => {
    const results: string[] = [];

    const handle = async (playerId: string): Promise<void> =>
      runWithContext({ playerId }, async () => {
        // Yield twice so the two scopes interleave at microtask boundaries.
        await Promise.resolve();
        results.push(currentContextFields().playerId ?? 'MISSING');
        await Promise.resolve();
        results.push(currentContextFields().playerId ?? 'MISSING');
      });

    await Promise.all([handle('0xp1'), handle('0xp2')]);

    // Order is scheduling-dependent; what matters is that each scope observed
    // ONLY its own playerId and never leaked into the other's log lines.
    expect(results.filter((v) => v === '0xp1')).toHaveLength(2);
    expect(results.filter((v) => v === '0xp2')).toHaveLength(2);
    expect(results).not.toContain('MISSING');
  });

  it('nested scopes shadow the outer scope and restore it on exit', () => {
    runWithContext({ playerId: 'outer' }, () => {
      expect(currentContextFields().playerId).toBe('outer');
      runWithContext({ playerId: 'inner' }, () => {
        expect(currentContextFields().playerId).toBe('inner');
      });
      expect(currentContextFields().playerId).toBe('outer');
    });
  });
});
