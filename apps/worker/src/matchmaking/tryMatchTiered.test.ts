/**
 * tryMatchTiered unit tests — GREEN phase.
 *
 * Tests the cross-tier seam: tryMatchTiered(tierId, gameType?)
 * which attempts to match players in tier+1 and tier-1 when the current
 * tier has no pair.
 *
 * @module tryMatchTiered.test
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { MatchmakingQueue } from './queue.js';

describe('MatchmakingQueue.tryMatchTiered', () => {
  let queue: MatchmakingQueue;

  beforeEach(() => {
    queue = new MatchmakingQueue();
  });

  // ── Same-tier match (no cross-tier needed) ──────────────────────

  it('matches two players in same tier when pair exists', async () => {
    await queue.addPlayer('0xaaa', 1, 0);
    await queue.addPlayer('0xbbb', 1, 0);

    const result = await queue.tryMatchTiered(1, 0);

    expect(result).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: test — verified above
    expect(result!.player1).toBe('0xaaa');
    // biome-ignore lint/style/noNonNullAssertion: test — verified above
    expect(result!.player2).toBe('0xbbb');
    expect(result!.tierId).toBe(1);
    expect(result!.crossTier).toBe(false);
  });

  it('returns null when single player with no cross-tier match', async () => {
    await queue.addPlayer('0xaaa', 1, 0);

    const result = await queue.tryMatchTiered(1, 0);
    expect(result).toBeNull();
  });

  it('removes players from queue after same-tier match', async () => {
    await queue.addPlayer('0xaaa', 1, 0);
    await queue.addPlayer('0xbbb', 1, 0);

    await queue.tryMatchTiered(1, 0);

    expect(await queue.queueDepth(1, 0)).toBe(0);
  });

  it('marks both players as inDuel after same-tier match', async () => {
    await queue.addPlayer('0xaaa', 1, 0);
    await queue.addPlayer('0xbbb', 1, 0);

    await queue.tryMatchTiered(1, 0);

    expect(await queue.isInDuel('0xaaa')).toBe(true);
    expect(await queue.isInDuel('0xbbb')).toBe(true);
  });

  // ── Cross-tier: fallback (tier+1 first, then tier-1) ───────────

  it('matches primary tier 2 with tier 3 when no same-tier pair (tier+1)', async () => {
    await queue.addPlayer('0xaaa', 2, 0);
    await queue.addPlayer('0xbbb', 3, 0);

    const result = await queue.tryMatchTiered(2, 0);

    expect(result).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: test — verified above
    expect(result!.player1).toBe('0xaaa');
    // biome-ignore lint/style/noNonNullAssertion: test — verified above
    expect(result!.player2).toBe('0xbbb');
    expect(result!.tierId).toBe(2);
    expect(result!.crossTier).toBe(true);
  });

  it('matches tier 2 with tier 1 when no same-tier pair (tier-1 fallback)', async () => {
    // Tiers: 1→2 in T1, 1→2 in T2
    await queue.addPlayer('0xaaa', 1, 0);
    await queue.addPlayer('0xbbb', 2, 0);

    const result = await queue.tryMatchTiered(2, 0);

    // tier+1=3: empty, tier-1=1: has player1 → matches with tier 1
    // TryMatchTiered(2): primary=2, other=1
    // p1 = first from T2 = '0xbbb', p2 = first from T1 = '0xaaa'
    expect(result).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: test — verified above
    expect(result!.player1).toBe('0xbbb');
    // biome-ignore lint/style/noNonNullAssertion: test — verified above
    expect(result!.player2).toBe('0xaaa');
    expect(result!.tierId).toBe(2);
    expect(result!.crossTier).toBe(true);
  });

  it('prefers tier+1 before tier-1 (fallback order)', async () => {
    await queue.addPlayer('0xaaa', 3, 0); // T3 solo
    await queue.addPlayer('0xbbb', 4, 0); // T4 solo
    await queue.addPlayer('0xccc', 2, 0); // T2 solo

    const result = await queue.tryMatchTiered(3, 0);

    // Should match with T4 (tier+1), NOT T2 (tier-1)
    expect(result).not.toBeNull();
    expect(result!.player1).toBe('0xaaa');
    expect(result!.player2).toBe('0xbbb');
    expect(result!.tierId).toBe(3);
    expect(result!.crossTier).toBe(true);
  });

  // ── Boundary: tier 1 has no tier 0 ─────────────────────────────

  it('tier 1 only tries tier 2 (no tier 0)', async () => {
    await queue.addPlayer('0xaaa', 1, 0);
    await queue.addPlayer('0xbbb', 3, 0); // Not adjacent

    const result = await queue.tryMatchTiered(1, 0);
    expect(result).toBeNull();
  });

  // ── Boundary: tier 6 has no tier 7 ─────────────────────────────

  it('tier 6 only tries tier 5 (no tier 7)', async () => {
    await queue.addPlayer('0xaaa', 6, 0);
    await queue.addPlayer('0xbbb', 4, 0); // Not adjacent

    const result = await queue.tryMatchTiered(6, 0);
    expect(result).toBeNull();
  });

  // ── GameType separation ────────────────────────────────────────

  it('respects gameType: different gameType does not cross-match', async () => {
    await queue.addPlayer('0xaaa', 1, 0); // T1 instant
    await queue.addPlayer('0xbbb', 2, 4); // T2 Pong (different game)

    const result = await queue.tryMatchTiered(1, 0);
    expect(result).toBeNull();
  });

  // ── Same-tier pair takes priority ──────────────────────────────

  it('does NOT cross-tier when same-tier pair exists', async () => {
    await queue.addPlayer('0xaaa', 1, 0);
    await queue.addPlayer('0xbbb', 1, 0);
    await queue.addPlayer('0xccc', 2, 0);

    const result = await queue.tryMatchTiered(1, 0);

    // Should match P1+P2 in same tier, NOT cross-tier
    expect(result).not.toBeNull();
    expect(result!.player1).toBe('0xaaa');
    expect(result!.player2).toBe('0xbbb');
    expect(result!.tierId).toBe(1);
    expect(result!.crossTier).toBe(false);
  });

  // ── Multiple tiers ─────────────────────────────────────────────

  it('handles tier gap: T3 → T4 cross-tier with T4-T5 occupied', async () => {
    // T3: solo, T4: solo, T5: solo
    await queue.addPlayer('0xaaa', 3, 0);
    await queue.addPlayer('0xbbb', 4, 0);
    await queue.addPlayer('0xccc', 5, 0);

    // tryMatchTiered(3) should match T3+T4 (tier+1), not T3+T5
    const result = await queue.tryMatchTiered(3, 0);
    expect(result).not.toBeNull();
    expect(result!.player1).toBe('0xaaa');
    expect(result!.player2).toBe('0xbbb');
  });

  it('removes matched players from queue after cross-tier match', async () => {
    await queue.addPlayer('0xaaa', 1, 0);
    await queue.addPlayer('0xbbb', 2, 0);

    await queue.tryMatchTiered(1, 0);

    expect(await queue.queueDepth(1, 0)).toBe(0);
    expect(await queue.queueDepth(2, 0)).toBe(0);
  });

  it('can clearDuel after cross-tier match (pair invariant)', async () => {
    await queue.addPlayer('0xaaa', 1, 0);
    await queue.addPlayer('0xbbb', 2, 0);

    await queue.tryMatchTiered(1, 0);

    expect(await queue.isInDuel('0xaaa')).toBe(true);
    expect(await queue.isInDuel('0xbbb')).toBe(true);

    await queue.clearDuel('0xaaa');

    expect(await queue.isInDuel('0xaaa')).toBe(false);
    expect(await queue.isInDuel('0xbbb')).toBe(false);
  });
});
