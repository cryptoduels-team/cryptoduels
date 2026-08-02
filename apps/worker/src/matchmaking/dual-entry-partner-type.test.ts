/**
 * Behavioral contract test for DuelEntry partner stored at runtime.
 *
 * Verifies that the partner stored by MatchmakingQueue is a valid
 * Ethereum address matching the pattern 0x + 40 hex chars.
 *
 * TYPE CONTRACT (#908 fix): DuelEntry.partner should be `0x${string}`
 * (branded type, compile-time) not bare `string` (runtime, compile-time).
 *
 * @module dual-entry-partner-type.test
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { DuelEntry } from '../infra/interfaces.js';
import { MatchmakingQueue } from './queue.js';

describe('DuelEntry.partner behavioral contract (#908)', () => {
  let queue: MatchmakingQueue;

  beforeEach(() => {
    queue = new MatchmakingQueue();
  });

  it('partner stored from MatchmakingQueue is a valid 0x address', async () => {
    const addrA = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
    const addrB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;

    await queue.addPlayer(addrA, 1, 0);
    await queue.addPlayer(addrB, 1, 0);
    await queue.tryMatch(1, 0);

    // Access the internal inDuel map to verify the partner format:
    // biome-ignore lint/suspicious/noExplicitAny: test accessing private member
    const inDuelMap: Map<string, DuelEntry> = (queue as any).inDuel;
    const storedEntry = inDuelMap.get(addrA);

    // Partner must be stored as a valid Ethereum address (0x + 40 hex chars)
    expect(storedEntry).toBeDefined();
    // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
    expect(storedEntry!.partner).toBe(addrB);
    // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
    expect(storedEntry!.partner.startsWith('0x')).toBe(true);
    // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
    expect(storedEntry!.partner.length).toBe(42);
  });

  it('partner stored for cross-tier match is also a valid 0x address', async () => {
    const addrA = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
    const addrB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;

    await queue.addPlayer(addrA, 1, 0);  // T1 instant
    await queue.addPlayer(addrB, 2, 0);  // T2 instant (cross-tier)
    await queue.tryMatchTiered(2, 0);   // T2 finds T1 fallback

    // Access the internal inDuel map to verify the partner:
    // biome-ignore lint/suspicious/noExplicitAny: test accessing private member
    const inDuelMap: Map<string, DuelEntry> = (queue as any).inDuel;
    const storedEntry = inDuelMap.get(addrA);

    expect(storedEntry).toBeDefined();
    // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
    expect(storedEntry!.partner).toBe(addrB);
    // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
    expect(storedEntry!.partner.startsWith('0x')).toBe(true);
    // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
    expect(storedEntry!.partner.length).toBe(42);
  });
});