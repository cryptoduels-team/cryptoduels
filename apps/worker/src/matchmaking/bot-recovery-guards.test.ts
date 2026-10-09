/**
 * Gap 3: Bot-recovery guards — BR.1–BR.8, M1 scan limits, M2 receipt timeout.
 *
 * Tests the pre-condition checks and error-handling branches in
 * attemptBotRecovery: disabled state, cancel-too-early, missing private key,
 * insufficient gas, and revert type classification (DuelNotActive,
 * CancelTooEarly, NotDuelParticipant).
 *
 * Also covers:
 *   M1 — scan position edge cases (duelCounter=1, beyond scan range)
 *   M2 — cancel execution errors and timeout logging
 *
 * Part of the bot-recovery suite. See sibling files:
 *   bot-recovery-e2e.test.ts      — G6: happy-path + rate-limit + state reset
 *   bot-recovery-timeouts.test.ts — GAP-8: scan timeout + per-call timeout
 *   bot-recovery-state.test.ts    — GAP-16 + GAP-G: state cleanup + injectable wallet
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { BOT } from '../__tests__/factories/constants.js';

import { createMockRedis, makeRecoveryDeps } from '../__tests__/factories/recovery-deps.js';
import {
  attemptBotRecovery,
  isBotDisabledByRecovery,
  resetBotRecoveryState,
} from './bot-recovery.js';

// ── Local aliases ────────────────────────────────────────────────────

const BOT_ADDRESS = BOT;
const createRecoveryDeps = makeRecoveryDeps;

// ── Gap 3: Bot-recovery guards ───────────────────────────────────────

describe('Gap 3: Bot-recovery guards', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('BR.1 — attemptBotRecovery when already disabled by recovery — early return, no scan', async () => {
    // Force 3 failures to disable bot using a shared mock Redis.
    // All iterations share the same mock Redis so the counter accumulates.
    const sharedRedis = createMockRedis();
    const simulateError = new Error('permanent error');

    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(61_000);
      const deps = createRecoveryDeps({
        redis: sharedRedis,
        cancelSimulateError: simulateError,
      });
      await attemptBotRecovery(BOT_ADDRESS, deps);
    }
    expect(isBotDisabledByRecovery()).toBe(true);

    // Next attempt — should early-return without scanning
    await vi.advanceTimersByTimeAsync(61_000);
    const freshDeps = createRecoveryDeps();
    const result = await attemptBotRecovery(BOT_ADDRESS, freshDeps);

    expect(result).toBe(false);
    // No on-chain reads should have happened (disabled check is before scan)
    expect(freshDeps.publicClient.readContract).not.toHaveBeenCalled();
    expect(freshDeps.publicClient.getBlockNumber).not.toHaveBeenCalled();
  });

  it('BR.2 — cancel-too-early (currentBlock <= requiredBlock) — no cancel, no failure increment', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // createdBlock=900, requiredBlock=900+300=1200, currentBlock=950 <= 1200 → too early
    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 950n,
    });

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // simulateContract should NOT have been called (cancel skipped)
    expect(deps.publicClient.simulateContract).not.toHaveBeenCalled();

    // Bot should NOT be disabled (no failure increment)
    expect(isBotDisabledByRecovery()).toBe(false);
  });

  it('BR.3 — no BOT_PRIVATE_KEY configured — logs error, returns without cancel', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps();
    // Override config to remove botPrivateKey
    (deps.config as unknown as Record<string, unknown>).botPrivateKey = '';

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // simulateContract not called (no wallet client → can't cancel)
    expect(deps.publicClient.simulateContract).not.toHaveBeenCalled();
  });

  it('BR.4 — insufficient RON gas — logs error, returns without cancel', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // Bot has only 100 wei — far below the 0.001 RON threshold (1e15)
    const deps = createRecoveryDeps({
      botRonBalance: 100n,
    });

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // Balance was checked but simulateContract was NOT called
    expect(deps.publicClient.getBalance).toHaveBeenCalled();
    expect(deps.publicClient.simulateContract).not.toHaveBeenCalled();
  });

  it('BR.5 — tx reverted with DuelNotActive — treated as success (duel already handled)', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      cancelSimulateError: new Error('execution reverted: DuelNotActive()'),
    });

    // Spy on clearDuel to verify local state is cleared (DuelNotActive path calls clearBotLocalState)
    const clearSpy = vi.spyOn(deps.matchmaking, 'clearDuel');

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false); // function returns false via catch branch

    // But clearDuel should have been called (DuelNotActive clears local state)
    expect(clearSpy).toHaveBeenCalledWith(BOT_ADDRESS);

    // Bot should NOT be disabled (DuelNotActive resets failure counter)
    expect(isBotDisabledByRecovery()).toBe(false);
  });

  it('BR.6 — tx reverted with CancelTooEarly — no failure increment', async () => {
    // We need 3 CancelTooEarly reverts and bot should still not be disabled
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(61_000);
      const deps = createRecoveryDeps({
        cancelSimulateError: new Error('execution reverted: CancelTooEarly()'),
      });
      const result = await attemptBotRecovery(BOT_ADDRESS, deps);
      expect(result).toBe(false);
    }

    // After 3 CancelTooEarly reverts, bot should NOT be disabled
    // because CancelTooEarly does not increment the failure counter
    expect(isBotDisabledByRecovery()).toBe(false);
  });

  it('BR.7 — tx reverted with NotDuelParticipant — increments failure', async () => {
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(61_000);
      const deps = createRecoveryDeps({
        cancelSimulateError: new Error('execution reverted: NotDuelParticipant()'),
      });
      await attemptBotRecovery(BOT_ADDRESS, deps);
    }

    // NotDuelParticipant increments failure → after 3, bot disabled
    expect(isBotDisabledByRecovery()).toBe(true);
  });

  // ── M1: Bot scan limit 20 ──────────────────────────────────────────

  it('M1.1 — scanForStuckDuel with duel at position 1 (duelCounter=1) finds it', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      duelCounter: 1n,
      createdBlock: 900n,
      currentBlock: 3000n,
    });

    await attemptBotRecovery(BOT_ADDRESS, deps);

    // Scan should have read duelCounter and then duels(1n)
    expect(deps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duelCounter' }),
    );
    expect(deps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duels', args: [1n] }),
    );
  });

  it('M1.2 — scanForStuckDuel with duel at position 21+ (beyond scan range) returns null', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // duelCounter=25, scan range is last 20 (duels 25..6). Duel at position 5 is not scanned.
    // Mock: all duels in scan range (25..6) have a different player, so no stuck duel found.
    const deps = createRecoveryDeps({ duelCounter: 25n });
    // Override readContract to return non-bot player for all duels in scan range.
    // vi.mocked() recovers the Mock type from the cast PublicClient interface.
    const originalReadContract = vi.mocked(deps.publicClient.readContract);
    const stubbed = vi.fn().mockImplementation((args: { functionName: string }) => {
      if (args.functionName === 'duelCounter') return Promise.resolve(25n);
      if (args.functionName === 'duels') {
        // Return a duel where neither player is the bot
        return Promise.resolve([
          `0x${'ff'.repeat(20)}`, // player1 = not bot
          `0x${'ee'.repeat(20)}`, // player2 = not bot
          1_000000n,
          0,
          1,
          1,
          900n,
          `0x${'00'.repeat(32)}`,
        ]);
      }
      // Delegate to the previous mock impl. Cast: original is the typed
      // PublicClient.readContract signature; in our mock everything was
      // accepting `{ functionName }`, so the cast is documented at this
      // boundary only.
      return (originalReadContract as unknown as (a: unknown) => Promise<unknown>)(args);
    });
    (deps.publicClient as unknown as { readContract: typeof stubbed }).readContract = stubbed;

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // Verify exactly 20 duels were scanned (duelCounter=25, scanCount=20)
    const duelCalls = stubbed.mock.calls.filter(
      (call: unknown[]) => (call[0] as Record<string, unknown>).functionName === 'duels',
    );
    expect(duelCalls.length).toBe(20);
  });

  // ── M2: waitForReceipt timeout ────────────────────────────────────────
  // Note: The executeCancelDuel path requires a WalletClient.writeContract mock.
  // Since bot-recovery.ts creates the WalletClient internally from BOT_PRIVATE_KEY
  // using viem (not injectable), the writeContract call may fail before reaching
  // waitForTransactionReceipt. These tests verify that any error in the cancel
  // execution path (which includes receipt timeout) is caught and returns false.

  it('M2.1 — cancel execution error (simulate rejects with timeout) causes return false', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // Simulate a timeout-like error at the simulateContract level
    const deps = createRecoveryDeps({
      cancelSimulateError: new Error('Timed out while waiting for transaction'),
    });

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);
  });

  it('M2.2 — timeout failure is logged with error details', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      cancelSimulateError: new Error('Timed out while waiting for transaction'),
    });

    await attemptBotRecovery(BOT_ADDRESS, deps);

    const { logger: mockLogger } = await import('../logger.js');
    expect(mockLogger.error).toHaveBeenCalledWith(
      'bot:recovery:tx_failed',
      expect.objectContaining({
        botAddress: BOT_ADDRESS,
        error: expect.stringContaining('Timed out'),
      }),
    );
  });

  it('BR.8 — clearBotLocalState — clearDuel throws — error caught, does not propagate', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // DuelNotActive path triggers clearBotLocalState — if clearDuel throws,
    // the error should be caught internally and not propagate.
    const deps = createRecoveryDeps({
      cancelSimulateError: new Error('execution reverted: DuelNotActive()'),
    });

    // Make clearDuel throw
    vi.spyOn(deps.matchmaking, 'clearDuel').mockRejectedValue(new Error('Redis connection lost'));

    // Should NOT throw — error is caught inside clearBotLocalState
    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // Bot not disabled (DuelNotActive resets counter, clearDuel error is swallowed)
    expect(isBotDisabledByRecovery()).toBe(false);
  });
});
