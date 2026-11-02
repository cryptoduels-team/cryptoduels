/**
 * NonceManager invariants — properties checked against a real Redis.
 *
 * Three invariants decide whether a replayed SIWE message can take over a
 * session:
 *
 *   INV-SingleUse        consume(n) succeeds at most once
 *   INV-TTL              consume(n) is null once the 5-minute window closes
 *   INV-UniqueGeneration generate() never repeats
 *
 * They are properties, not examples: the counter is that a bad run must be
 * impossible, not that one input worked once.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { NonceManager } from './nonce.js';

const available = await probeWireRedis();

describe.skipIf(!available)('NonceManager invariants (wire)', () => {
  const redis = useWireRedis();
  const manager = () => new NonceManager(redis());

  it('INV-SingleUse: N nonces are consumable once, then never again', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 30 }), async (count) => {
        const nonceManager = manager();
        const nonces: string[] = [];
        for (let i = 0; i < count; i++) nonces.push(await nonceManager.generate());

        const firstWave = await Promise.all(nonces.map((n) => nonceManager.consume(n)));
        const secondWave = await Promise.all(nonces.map((n) => nonceManager.consume(n)));

        expect(firstWave.every((r) => r === '1')).toBe(true);
        expect(secondWave.every((r) => r === null)).toBe(true);
        expect(manager().size).toBe(0);
      }),
      { numRuns: 10 },
    );
  });

  it('INV-TTL: a nonce whose window closed is never consumable', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (count) => {
        const nonceManager = manager();
        const nonces: string[] = [];
        for (let i = 0; i < count; i++) nonces.push(await nonceManager.generate());

        // Expire every key: this is the window closing, expressed exactly.
        await Promise.all(nonces.map((n) => redis().expire(`siwe:nonce:${n}`, 0)));

        const results = await Promise.all(nonces.map((n) => nonceManager.consume(n)));
        expect(results.every((r) => r === null)).toBe(true);
      }),
      { numRuns: 10 },
    );
  });

  it('INV-UniqueGeneration: generated nonces are unique and well formed', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 300 }), async (count) => {
        const nonceManager = manager();
        const nonces: string[] = [];
        for (let i = 0; i < count; i++) nonces.push(await nonceManager.generate());

        expect(new Set(nonces).size).toBe(count);
        expect(nonces.every((n) => /^[0-9a-f]{32}$/.test(n))).toBe(true);
      }),
      { numRuns: 5 },
    );
  });
});
