import { describe, expect, it } from 'vitest';
import { type DuelScanWindow, MAX_BLOCKS_PER_POLL, planScanRange } from './duel-scan-window';

// A duel created at block 1 000 whose contract window is 300 blocks: nothing can
// resolve it after 1 300, and nothing existed before 1 000.
const WINDOW: DuelScanWindow = { start: 1_000n, end: 1_300n };

describe('planScanRange — the duel’s own resolvable window', () => {
  it('SW-1 — once the head is past the window it scans exactly the window', () => {
    // Blocks 1 301+ are not searched: after creation + expiration the contract will
    // not emit a DuelResolved for this duel, so scanning them is pure cost.
    expect(planScanRange({ head: 5_000n, window: WINDOW })).toEqual({
      from: 1_000n,
      to: 1_300n,
    });
  });

  it('SW-2 — while the head is inside the window it scans up to the head', () => {
    expect(planScanRange({ head: 1_150n, window: WINDOW })).toEqual({
      from: 1_000n,
      to: 1_150n,
    });
  });

  it('SW-3 — an open-ended window reaches the current head', () => {
    // The fallback shape: no known ceiling, so the head is as far as we dare to look.
    const open: DuelScanWindow = { start: 0n, end: null };
    expect(planScanRange({ head: 9_000n, window: open })).toEqual({
      from: 8_601n,
      to: 9_000n,
    });
  });

  it('SW-4 — one poll never asks for more than the bounded slice', () => {
    const wide: DuelScanWindow = { start: 0n, end: 1_000_000n };
    // Newest-first: a player watching a live duel must not lose the recent edge.
    expect(planScanRange({ head: 1_000_000n, window: wide })).toEqual({
      from: 999_601n,
      to: 1_000_000n,
    });
    // Provider-measured ceiling is 200 blocks inclusive per request; the slice is two
    // of those requests, and the chunker keeps each one inside the limit.
    expect(MAX_BLOCKS_PER_POLL).toBe(400n);
  });

  it('SW-4b — an explicit wider budget is honoured, for the degraded path', () => {
    const open: DuelScanWindow = { start: 998_000n, end: null };
    expect(planScanRange({ head: 1_000_000n, window: open, maxBlocks: 2_001n })).toEqual({
      from: 998_000n,
      to: 1_000_000n,
    });
  });

  it('SW-5 — a duel whose creation block is ahead of the head has nothing to scan', () => {
    expect(planScanRange({ head: 900n, window: WINDOW })).toBeNull();
  });

  it('SW-6 — the live protocol window fits in a single poll', () => {
    // duelExpirationBlocks is 300 on chain, against a 400-block slice: watching a
    // duel costs two requests, and the whole of its lifetime is covered every time.
    expect(planScanRange({ head: 1_300n, window: WINDOW })).toEqual({
      from: 1_000n,
      to: 1_300n,
    });
  });

  it('SW-7 — a later poll always covers blocks created after the previous head', () => {
    // The defect this pins. An earlier design kept a cursor that only walked
    // backwards: after one pass it declared the window finished, and a resolution
    // emitted afterwards — the normal case for a live duel — fell outside every
    // range it would ever ask for again.
    expect(planScanRange({ head: 1_150n, window: WINDOW })).toEqual({ from: 1_000n, to: 1_150n });
    expect(planScanRange({ head: 1_200n, window: WINDOW })).toEqual({ from: 1_000n, to: 1_200n });

    // And it stays true for every head until the window closes.
    for (const [head, expectedTo] of [
      [1_250n, 1_250n],
      [1_300n, 1_300n],
      [1_301n, 1_300n],
      [2_000n, 1_300n],
    ] as const) {
      expect(planScanRange({ head, window: WINDOW })).toEqual({ from: 1_000n, to: expectedTo });
    }
  });

  it('SW-8 — a window wider than the slice keeps the newest blocks, not the oldest', () => {
    // If these ever disagree, the player watching a live duel loses the recent edge.
    const wide: DuelScanWindow = { start: 0n, end: 50_000n };
    expect(planScanRange({ head: 50_000n, window: wide })).toEqual({
      from: 49_601n,
      to: 50_000n,
    });
  });
});
