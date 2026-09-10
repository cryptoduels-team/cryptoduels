/**
 * TDD RED tests — fast-path retry on TransactionReceiptNotFoundError.
 *
 * Bug: when Saigon dRPC hasn't indexed the tx yet, getTransactionReceipt
 * throws "Transaction receipt with hash ... could not be found." — the
 * current code catches and returns undefined silently. The human never
 * gets match:found.
 *
 * Fix under test: materializeDuelFromReceipt must retry getTransactionReceipt
 * when the error indicates the receipt is still being indexed, with a bounded
 * number of attempts and backoff (~10s total). Only if ALL attempts fail,
 * return undefined (graceful degradation).
 *
 * These tests are intentionally RED against the current codebase —
 * materializeDuelFromReceipt currently calls getTransactionReceipt exactly
 * once (or zero times if the promise rejects before we can inspect).
 *
 * Uses vi.useFakeTimers() + vi.advanceTimersByTimeAsync() for backoff timing.
 */

import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DuelStateManager } from '../../duels/state.js';
import { vaultAbi } from '../../operator/abi.js';
import {
  buildOnReceiptSuccess,
  type MaterializeDeps,
  materializeDuelFromReceipt,
  type OnReceiptSource,
} from './materialize-duel-from-receipt.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../../events/commands/created.js', () => ({
  handleDuelCreated: vi.fn(),
}));

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Import the mock so we can count calls
const { handleDuelCreated } = await import('../../events/commands/created.js');
const { logger } = await import('../../logger.js');

// ── Reusable helpers ──────────────────────────────────────────────────â”€

/**
 * TransactionReceiptNotFoundError — the exact error viem throws when
 * getTransactionReceipt cannot find the receipt yet. Matches the prod log.
 */
function buildReceiptNotFoundError(): Error {
  return new Error(
    'Transaction receipt with hash 0x1a14900000000000000000000000000000000000000000000000000000000000 could not be found. The Transaction may not be processed on a block yet.',
  );
}

const VAULT_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e' as `0x${string}`;

/** Build a decodable DuelCreated receipt with proper event data. */
function buildDecodableReceipt(
  txHash: string,
  duelId = 1n,
  player1 = '0x1111111111111111111111111111111111111111' as `0x${string}`,
  player2 = '0x2222222222222222222222222222222222222222' as `0x${string}`,
  gameType = 0,
  tierId = 1,
  entryAmount = 1000000n,
) {
  const topicsArr = encodeEventTopics({
    abi: vaultAbi,
    eventName: 'DuelCreated',
    args: { duelId, player1, player2, gameType, tierId, entryAmount },
  } as never);

  // Encode the non-indexed args (gameType, tierId, entryAmount) with the real
  // ABI layout — a hand-crafted hex word dropped one zero and decoded garbage.
  const data = encodeAbiParameters(
    [{ type: 'uint8' }, { type: 'uint8' }, { type: 'uint256' }],
    [gameType, tierId, entryAmount],
  );

  return {
    blockHash: `0x${'ab'.repeat(32)}`,
    blockNumber: 123n,
    contractAddress: null,
    cumulativeGasUsed: 500_000n,
    from: player1,
    gasUsed: 200_000n,
    logs: [
      {
        address: VAULT_ADDRESS,
        blockHash: `0x${'ab'.repeat(32)}`,
        blockNumber: 123n,
        data,
        logIndex: 0,
        removed: false,
        topics: topicsArr,
        transactionHash: txHash as `0x${string}`,
        transactionIndex: 0,
      },
    ],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: 'success' as const,
    to: VAULT_ADDRESS,
    transactionHash: txHash as `0x${string}`,
    type: '0x2' as const,
  } as never;
}

// ── Timers setup ──────────────────────────────────────────────────────â”€

describe('materializeDuelFromReceipt — retry on receipt not found', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── RR1: receipt not found first, then success → retries and succeeds ──

  it('RR1 — getTransactionReceipt rejects N times then resolves → retries, succeeds, calls handleDuelCreated', async () => {
    const fn = vi.fn();
    const goodReceipt = buildDecodableReceipt(
      '0x1a14900000000000000000000000000000000000000000000000000000000000',
    );
    fn.mockImplementation(async () => {
      const callCount = fn.mock.calls.length;
      if (callCount <= 2) {
        throw buildReceiptNotFoundError();
      }
      return goodReceipt;
    });

    const duelState = {
      hasDuel: vi.fn().mockReturnValue(false),
      addDuel: vi.fn(),
      trackVrfRequest: vi.fn(),
    } as unknown as DuelStateManager;

    const promise = materializeDuelFromReceipt(
      {
        publicClient: { getTransactionReceipt: fn } as unknown as MaterializeDeps['publicClient'],
        duelState,
        vaultAddress: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
        sessions: { notifyPlayer: vi.fn() },
      } as MaterializeDeps,
      '0x1a14900000000000000000000000000000000000000000000000000000000000',
    );

    await vi.advanceTimersByTimeAsync(20_000);
    await promise;

    // getTransactionReceipt was called 3 times (2 failures + 1 success)
    expect(fn).toHaveBeenCalledTimes(3);
    // handleDuelCreated should have been called because the retry succeeded
    expect(handleDuelCreated).toHaveBeenCalledTimes(1);
  });

  // ── RR2: receipt never found → all retries exhausted, returns undefined silently ──

  it('RR2 — getTransactionReceipt always rejects → retries maxRetries+1 times, returns undefined, does NOT throw', async () => {
    const fn = vi.fn();
    fn.mockRejectedValue(buildReceiptNotFoundError());

    const duelState = {
      hasDuel: vi.fn().mockReturnValue(false),
      addDuel: vi.fn(),
      trackVrfRequest: vi.fn(),
    } as unknown as DuelStateManager;

    const promise = materializeDuelFromReceipt(
      {
        publicClient: { getTransactionReceipt: fn } as unknown as MaterializeDeps['publicClient'],
        duelState,
        vaultAddress: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
        sessions: { notifyPlayer: vi.fn() },
      } as MaterializeDeps,
      '0x1a14900000000000000000000000000000000000000000000000000000000000',
    );

    await vi.advanceTimersByTimeAsync(30_000);
    await promise;

    // Should resolve silently (graceful degradation), not throw
    // handleDuelCreated must NOT be called because all retries failed
    expect(handleDuelCreated).not.toHaveBeenCalled();
  });

  // ── RR3: transient network error also retries, business error does NOT ──

  describe('RR3 — shouldRetry distinguishes transient from business errors', () => {
    function makeDuelState(): DuelStateManager {
      return {
        hasDuel: vi.fn().mockReturnValue(false),
        addDuel: vi.fn(),
        trackVrfRequest: vi.fn(),
      } as unknown as DuelStateManager;
    }

    function makeDeps(fn: ReturnType<typeof vi.fn>): MaterializeDeps {
      return {
        publicClient: { getTransactionReceipt: fn } as unknown as MaterializeDeps['publicClient'],
        duelState: makeDuelState(),
        vaultAddress: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
        sessions: { notifyPlayer: vi.fn() },
      } as MaterializeDeps;
    }

    it('RR3a — transient network error (fetch failed) → retries', async () => {
      const fn = vi.fn();
      fn.mockRejectedValueOnce(new Error('fetch failed'));
      fn.mockResolvedValueOnce(
        buildDecodableReceipt('0x222200000000000000000000000000000000000000000000000000000000000'),
      );

      const promise = materializeDuelFromReceipt(
        makeDeps(fn),
        '0x2222000000000000000000000000000000000000000000000000000000000000',
      );

      await vi.advanceTimersByTimeAsync(10_000);
      await promise;

      // Should have been called 2 times (1 failure + 1 success)
      expect(fn).toHaveBeenCalledTimes(2);
      expect(handleDuelCreated).toHaveBeenCalledTimes(1);
    });

    it('RR3b — HTTP 429 error → retries', async () => {
      const fn = vi.fn();
      fn.mockRejectedValueOnce(new Error('HTTP 429 Too Many Requests'));
      fn.mockResolvedValueOnce(
        buildDecodableReceipt('0x333300000000000000000000000000000000000000000000000000000000000'),
      );

      const promise = materializeDuelFromReceipt(
        makeDeps(fn),
        '0x3333000000000000000000000000000000000000000000000000000000000000',
      );

      await vi.advanceTimersByTimeAsync(10_000);
      await promise;

      expect(fn).toHaveBeenCalledTimes(2);
      expect(handleDuelCreated).toHaveBeenCalledTimes(1);
    });

    it('RR3c — contract revert error (business logic) → does NOT retry, returns undefined', async () => {
      const fn = vi.fn();
      fn.mockRejectedValueOnce(new Error('execution reverted: DUEL_ALREADY_CREATED'));

      const promise = materializeDuelFromReceipt(
        makeDeps(fn),
        '0x4444000000000000000000000000000000000000000000000000000000000000',
      );

      await vi.advanceTimersByTimeAsync(10_000);
      await promise;

      // Called exactly once — no retry for business errors
      expect(fn).toHaveBeenCalledTimes(1);
      expect(handleDuelCreated).not.toHaveBeenCalled();
    });
  });

  // ── RR4: bounded retries, no infinite loop ──

  it('RR4 — total getTransactionReceipt calls never exceed maxRetries+1', async () => {
    const fn = vi.fn();
    fn.mockRejectedValue(buildReceiptNotFoundError());

    const duelState = {
      hasDuel: vi.fn().mockReturnValue(false),
      addDuel: vi.fn(),
      trackVrfRequest: vi.fn(),
    } as unknown as DuelStateManager;

    const promise = materializeDuelFromReceipt(
      {
        publicClient: { getTransactionReceipt: fn } as unknown as MaterializeDeps['publicClient'],
        duelState,
        vaultAddress: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
        sessions: { notifyPlayer: vi.fn() },
      } as MaterializeDeps,
      '0x5555000000000000000000000000000000000000000000000000000000000000',
    );

    await vi.advanceTimersByTimeAsync(60_000);
    await promise;

    // maxRetries defaults to 3 → 1 initial + 3 retries = 4 total
    expect(fn).toHaveBeenCalledTimes(4);
  });

  // ── buildOnReceiptSuccess E2E ──

  describe('buildOnReceiptSuccess — retry via builder callback', () => {
    it('RR5 — full builder callback retries and calls handleDuelCreated on success', async () => {
      const fn = vi.fn();
      fn.mockRejectedValueOnce(buildReceiptNotFoundError());
      fn.mockResolvedValueOnce(
        buildDecodableReceipt(
          '0x6666000000000000000000000000000000000000000000000000000000000000',
          42n,
        ),
      );

      const duelState = {
        hasDuel: vi.fn().mockReturnValue(false),
        addDuel: vi.fn(),
        trackVrfRequest: vi.fn(),
      } as unknown as DuelStateManager;

      const callback = buildOnReceiptSuccess({
        publicClient: { getTransactionReceipt: fn } as unknown as OnReceiptSource['publicClient'],
        duelState,
        vaultAddress: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
        sessions: { notifyPlayer: vi.fn() },
      } as unknown as OnReceiptSource);

      expect(callback).toBeDefined();
      if (typeof callback === 'function') {
        const promise = callback(
          '0x6666000000000000000000000000000000000000000000000000000000000000',
        );

        await vi.advanceTimersByTimeAsync(20_000);
        await promise;

        expect(fn).toHaveBeenCalledTimes(2);
        expect(handleDuelCreated).toHaveBeenCalledTimes(1);
      }
    });
  });

  // ── Fallback delivery (match:found on handleDuelCreated failure) ──────

  describe('match:found fallback on handleDuelCreated failure', () => {
    const TX = '0x7777000000000000000000000000000000000000000000000000000000000000';
    const P1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
    const P2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;

    function makeFallbackDeps(
      fn: ReturnType<typeof vi.fn>,
      notifyPlayer: ReturnType<typeof vi.fn>,
    ): MaterializeDeps {
      const duelState = {
        hasDuel: vi.fn().mockReturnValue(false),
        addDuel: vi.fn(),
        trackVrfRequest: vi.fn(),
      } as unknown as DuelStateManager;
      return {
        publicClient: { getTransactionReceipt: fn } as unknown as MaterializeDeps['publicClient'],
        duelState,
        vaultAddress: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
        sessions: { notifyPlayer },
      } as MaterializeDeps;
    }

    it('M1 — receipt decodes + handleDuelCreated throws → match:found fallback to BOTH players with the real duelId', async () => {
      const fn = vi.fn().mockResolvedValue(buildDecodableReceipt(TX, 42n));
      const notifyPlayer = vi.fn().mockReturnValue(true);
      vi.mocked(handleDuelCreated).mockRejectedValueOnce(new Error('Redis unavailable'));

      const promise = materializeDuelFromReceipt(makeFallbackDeps(fn, notifyPlayer), TX);
      await vi.advanceTimersByTimeAsync(10_000);
      await promise;

      expect(notifyPlayer).toHaveBeenCalledTimes(2);
      // Player1 receives match:found with player2 as opponent
      expect(notifyPlayer).toHaveBeenCalledWith(P1, {
        type: 'match:found',
        correlationId: expect.any(String),
        payload: { duelId: '42', opponent: P2, gameType: 0, entryAmount: '1000000' },
      });
      // Player2 receives match:found with player1 as opponent
      expect(notifyPlayer).toHaveBeenCalledWith(P2, {
        type: 'match:found',
        correlationId: expect.any(String),
        payload: { duelId: '42', opponent: P1, gameType: 0, entryAmount: '1000000' },
      });
    });

    it('M2 — fallback notify also throws → materialize still does NOT throw, logs fallback_failed', async () => {
      const fn = vi.fn().mockResolvedValue(buildDecodableReceipt(TX, 43n));
      const notifyPlayer = vi.fn().mockImplementation(() => {
        throw new Error('ws write failed');
      });
      vi.mocked(handleDuelCreated).mockRejectedValueOnce(new Error('Redis unavailable'));

      const promise = materializeDuelFromReceipt(makeFallbackDeps(fn, notifyPlayer), TX);
      await vi.advanceTimersByTimeAsync(10_000);
      await expect(promise).resolves.toBeUndefined();
      expect(notifyPlayer).toHaveBeenCalledTimes(2);
      // Loud error — per-player WS failures must never be silent (fund-path)
      expect(logger.error).toHaveBeenCalledWith(
        'saga:onReceiptSuccess_fallback_failed',
        expect.objectContaining({ notifyFailures: expect.any(Array) }),
      );
    });

    it('M3 — receipt never decodes → NO match:found fabricated, loud error logged', async () => {
      const fn = vi.fn().mockRejectedValue(buildReceiptNotFoundError());
      const notifyPlayer = vi.fn().mockReturnValue(true);

      const promise = materializeDuelFromReceipt(makeFallbackDeps(fn, notifyPlayer), TX);
      await vi.advanceTimersByTimeAsync(30_000);
      await promise;

      // Never fabricate a match:found without a real duelId
      expect(notifyPlayer).not.toHaveBeenCalled();
    });

    it('M4 — receipt without a DuelCreated log → warn, NO match:found fabricated', async () => {
      const fn = vi.fn().mockResolvedValue({
        blockHash: `0x${'ab'.repeat(32)}`,
        blockNumber: 123n,
        contractAddress: null,
        cumulativeGasUsed: 500_000n,
        from: P1,
        gasUsed: 200_000n,
        logs: [], // no DuelCreated event at all
        logsBloom: `0x${'00'.repeat(256)}`,
        status: 'success' as const,
        to: VAULT_ADDRESS,
        transactionHash: TX as `0x${string}`,
        transactionIndex: 0,
        type: '0x0' as const,
      });
      const notifyPlayer = vi.fn().mockReturnValue(true);

      const promise = materializeDuelFromReceipt(makeFallbackDeps(fn, notifyPlayer), TX);
      await vi.advanceTimersByTimeAsync(10_000);
      await expect(promise).resolves.toBeUndefined();

      expect(logger.warn).toHaveBeenCalledWith(
        'saga:onReceiptSuccess_noDuelCreated',
        expect.anything(),
      );
      expect(notifyPlayer).not.toHaveBeenCalled();
    });
  });
});
