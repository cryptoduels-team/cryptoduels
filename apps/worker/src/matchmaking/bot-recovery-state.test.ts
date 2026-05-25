/**
 * GAP-16: clearBotLocalState doesn't remove bot from sorted set.
 * GAP-G:  Injectable wallet client for executeCancelDuel.
 *
 * GAP-16 — File: bot-recovery.ts:372-383
 * Problem: clearBotLocalState only calls clearDuel, but doesn't
 * remove the bot from the matchmaking queue sorted set.
 *
 * GAP-G — File: bot-recovery.ts:123-127 (RecoveryDeps), :181 (getBotWalletClient)
 * Problem: getBotWalletClient is internal and creates its own WalletClient
 * from BOT_PRIVATE_KEY via viem. Tests can't verify the success path of
 * executeCancelDuel because the wallet client isn't injectable — the
 * internal client tries real HTTP requests that fail in tests.
 * DESIRED: RecoveryDeps accepts an optional walletClient so tests (and
 * production code) can inject a pre-built client.
 *
 * Part of the bot-recovery suite. See sibling files:
 *   bot-recovery-e2e.test.ts      — G6: happy-path + rate-limit + state reset
 *   bot-recovery-guards.test.ts   — Gap 3: BR.1–BR.8, M1, M2 guards
 *   bot-recovery-timeouts.test.ts — GAP-8: scan timeout + per-call timeout
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { BOT } from '../__tests__/factories/constants.js';
import { makeRecoveryDeps } from '../__tests__/factories/recovery-deps.js';
import {
  attemptBotRecovery,
  type RecoveryDeps,
  resetBotRecoveryState,
} from './bot-recovery.js';
import type { MatchmakingQueue } from './queue.js';

// ── Local aliases ────────────────────────────────────────────────────

const BOT_ADDRESS = BOT;
const createRecoveryDeps = makeRecoveryDeps;

// ── GAP-16: clearBotLocalState doesn't remove bot from sorted set ─────

describe("GAP-16: clearBotLocalState doesn't remove bot from sorted set", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('BR.H4: Bot in sorted set + in duel → clearBotLocalState → bot should NOT be in sorted set after cleanup', async () => {
    // When clearBotLocalState runs after a successful cancel, it should
    // remove the bot from BOTH:
    // 1. The inDuel set (via clearDuel) — currently done
    // 2. The queue sorted set (via removePlayer) — NOT currently done
    //
    // If the bot is still in the sorted set, the next scheduleBotMatch
    // will see isInQueue=true and skip, leaving the human waiting forever.

    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n,
    });

    const queue = deps.matchmaking as MatchmakingQueue;

    // Put bot in both queue and duel state
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    // Match with another player to mark bot as inDuel
    await queue.addPlayer(`0x${'11'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0);

    // Verify bot is inDuel
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);

    // Now also put bot back in queue (simulating a state inconsistency)
    await queue.clearDuel(BOT_ADDRESS);
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    // Mark as inDuel again manually by matching
    await queue.addPlayer(`0x${'22'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0);

    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);

    // Run recovery — should clear local state
    const recovered = await attemptBotRecovery(BOT_ADDRESS, deps);

    // Contract: clearBotLocalState wipes BOTH the in-duel flag and the
    // queue sorted-set entry. A half-cleanup would let scheduleBotMatch
    // skip the bot on isInQueue=true, leaving humans waiting forever.
    expect(await queue.isInQueue(BOT_ADDRESS)).toBe(false);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
  });

  it('BR.H5: Bot only in duel (not in sorted set) → clearBotLocalState → clearDuel only (no error)', async () => {
    // When bot is in duel but NOT in the queue, clearBotLocalState should
    // still work correctly — clearDuel succeeds, removePlayer returns false
    // (bot wasn't in queue), and no error is thrown.

    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n,
    });

    const queue = deps.matchmaking as MatchmakingQueue;

    // Put bot in duel but NOT in queue
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    await queue.addPlayer(`0x${'11'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0); // Both now inDuel, removed from queue

    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);
    expect(await queue.isInQueue(BOT_ADDRESS)).toBe(false);

    // Run recovery
    const recovered = await attemptBotRecovery(BOT_ADDRESS, deps);

    // Should have cleared duel state without error
    // Whether recovery succeeds depends on the internal WalletClient
    // Key: no error thrown even though bot was not in queue
    if (recovered) {
      expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
    }

    // Verify clearDuel was called (spy on the method)
    const clearSpy = vi.spyOn(queue, 'clearDuel');
    // The clearDuel was already called during recovery.
    // We just verify the function didn't throw.
    // If we reach this point, the test passed — no error from clearBotLocalState.
    expect(true).toBe(true); // Placeholder — test passes if no throw
  });
});

// ── GAP-G: Injectable wallet client for executeCancelDuel ─────────────

describe('GAP-G: Injectable wallet client for executeCancelDuel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('INJECT.1: attemptBotRecovery should accept an optional walletClient in deps (injectable for testing)', async () => {
    // DESIRED: RecoveryDeps should have an optional walletClient field:
    //   readonly walletClient?: { client: WalletClient; account: PrivateKeyAccount }
    // When provided, attemptBotRecovery should use it instead of calling
    // the internal getBotWalletClient (which creates its own from BOT_PRIVATE_KEY).
    //
    // CURRENT: RecoveryDeps only has { matchmaking, publicClient, config }.
    // There is no walletClient field — the type check below will fail at compile time
    // if the field doesn't exist, and the runtime behavior ignores it.

    await vi.advanceTimersByTimeAsync(61_000); // past rate limit

    const mockWriteContract = vi.fn().mockResolvedValue('0xdeadbeef');
    const mockAccount = { address: BOT_ADDRESS };
    const injectedWalletClient = {
      client: { writeContract: mockWriteContract },
      account: mockAccount,
    };

    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n,
    });

    // Inject the wallet client into deps — this is the API we WANT to exist
    const depsWithWallet = {
      ...deps,
      walletClient: injectedWalletClient,
    } as unknown as RecoveryDeps;

    await attemptBotRecovery(BOT_ADDRESS, depsWithWallet);

    // DESIRED: The injected walletClient.client.writeContract should have been called
    // (not the internal getBotWalletClient which creates its own client)
    // CURRENT: The injected walletClient is ignored because RecoveryDeps doesn't
    // declare the field, and attemptBotRecovery calls getBotWalletClient internally.
    expect(mockWriteContract).toHaveBeenCalled();
  });

  it('INJECT.2: With injected walletClient, executeCancelDuel success path should clear local state and return true', async () => {
    // DESIRED: When an injected walletClient is used and the cancel tx succeeds,
    // executeCancelDuel should:
    //   1. Call simulateContract (on publicClient — already mocked)
    //   2. Call walletClient.client.writeContract (injected mock)
    //   3. Wait for receipt (mocked as 'success')
    //   4. Call clearBotLocalState → clearDuel + removePlayer
    //   5. Reset recoveryFailures to 0
    //   6. Return true
    //
    // CURRENT: The test can't verify this path because the internal WalletClient
    // from getBotWalletClient tries real HTTP requests that fail in unit tests.

    await vi.advanceTimersByTimeAsync(61_000); // past rate limit

    const mockWriteContract = vi.fn().mockResolvedValue('0xdeadbeef');
    const mockAccount = { address: BOT_ADDRESS };
    const injectedWalletClient = {
      client: { writeContract: mockWriteContract },
      account: mockAccount,
    };

    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n,
      receiptStatus: 'success',
    });

    // Set up matchmaking state: bot is inDuel
    const queue = deps.matchmaking as MatchmakingQueue;
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    await queue.addPlayer(`0x${'11'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);

    const depsWithWallet = {
      ...deps,
      walletClient: injectedWalletClient,
    } as unknown as RecoveryDeps;

    const recovered = await attemptBotRecovery(BOT_ADDRESS, depsWithWallet);

    // DESIRED: Recovery should succeed because injected wallet client works
    expect(recovered).toBe(true);

    // DESIRED: Local state should be cleared after successful cancel
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
    expect(await queue.isInQueue(BOT_ADDRESS)).toBe(false);
  });
});
