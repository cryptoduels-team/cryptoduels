/**
 * Tests for duel-operator-fallback.ts — announceFallback and executeFallback.
 *
 * Covers all status branches, nonce-key uniqueness, wideLogger output,
 * retry with backoff on transient reverts, and permanent-revert handling.
 */

import type { PublicClient, WalletClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wideLogger } from '../infra/wide-logger.js';
import { logger } from '../logger.js';
import { TX_HASH, VAULT_ADDRESS } from './creator-test-helpers.js';
import {
  type AnnounceFallbackResult,
  announceFallback,
  type ExecuteFallbackResult,
  executeFallback,
} from './duel-operator-fallback.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));
vi.mock('../infra/wide-logger.js', () => ({
  wideLogger: { operatorTx: vi.fn() },
}));

import {
  makeCfg,
  makeNonceQueue,
  makePublicClient,
  makeWalletClient,
  OPERATOR_ACCOUNT,
} from './creator-test-helpers.js';

// ── announceFallback ────────────────────────────────────────────────

describe('announceFallback', () => {
  let publicClient: ReturnType<typeof makePublicClient>;
  let walletClient: ReturnType<typeof makeWalletClient>;
  let nonceQueue: ReturnType<typeof makeNonceQueue>;
  let deps: Parameters<typeof announceFallback>[0];

  beforeEach(() => {
    publicClient = makePublicClient();
    walletClient = makeWalletClient();
    nonceQueue = makeNonceQueue();
    const cfg = makeCfg();
    deps = {
      publicClient,
      walletClient,
      nonceQueue: nonceQueue as never,
      cfg,
      account: walletClient.account as never,
    };
  });

  it('returns { status: "sent" } on success', async () => {
    const result: AnnounceFallbackResult = await announceFallback(deps, 42n);
    expect(result).toEqual({ status: 'sent', txHash: TX_HASH });
    expect(wideLogger.operatorTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'announceFallback', success: true, hash: TX_HASH }),
    );
    expect(logger.info).toHaveBeenCalledWith(
      'duel:announce_fallback_tx_sent',
      expect.objectContaining({ action: 'fallback_announce' }),
    );
  });

  it('returns { status: "too_early" } on FallbackTooEarly', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: FallbackTooEarly')),
    });
    deps = { ...deps, publicClient };

    const result: AnnounceFallbackResult = await announceFallback(deps, 42n);
    expect(result).toEqual({ status: 'too_early' });
    expect(logger.debug).toHaveBeenCalledWith(
      'duel:announce_fallback_too_early',
      expect.any(Object),
    );
  });

  it('returns { status: "already_handled" } on DuelNotActive', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: DuelNotActive')),
    });
    deps = { ...deps, publicClient };

    const result: AnnounceFallbackResult = await announceFallback(deps, 42n);
    expect(result).toEqual({ status: 'already_handled' });
    expect(logger.info).toHaveBeenCalledWith(
      'duel:announce_fallback_not_active',
      expect.any(Object),
    );
  });

  it('returns { status: "already_announced" } on AlreadyAnnounced (with revealAt)', async () => {
    const revealAt = 1000n;
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: AlreadyAnnounced')),
      readContract: vi.fn().mockResolvedValue(revealAt),
    });
    deps = { ...deps, publicClient };

    const result: AnnounceFallbackResult = await announceFallback(deps, 42n);
    expect(result).toEqual({ status: 'already_announced', revealAt });
    expect(logger.debug).toHaveBeenCalledWith(
      'duel:announce_fallback_already_announced',
      expect.any(Object),
    );
  });

  it('returns { status: "already_announced" } without revealAt when readContract fails', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: AlreadyAnnounced')),
      readContract: vi.fn().mockRejectedValue(new Error('RPC failed')),
    });
    deps = { ...deps, publicClient };

    const result: AnnounceFallbackResult = await announceFallback(deps, 42n);
    expect(result).toEqual({ status: 'already_announced', revealAt: undefined });
  });

  it('returns { status: "not_for_skill_games" } on FallbackNotForSkillGames', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: FallbackNotForSkillGames')),
    });
    deps = { ...deps, publicClient };

    const result: AnnounceFallbackResult = await announceFallback(deps, 42n);
    expect(result).toEqual({ status: 'not_for_skill_games' });
  });

  it('retries on transient error with exponential backoff', async () => {
    vi.useFakeTimers();
    try {
      publicClient = makePublicClient({
        simulateContract: vi
          .fn()
          .mockRejectedValueOnce(new Error('network timeout'))
          .mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
      });
      nonceQueue = makeNonceQueue();
      deps = { ...deps, publicClient, nonceQueue: nonceQueue as never };

      const promise = announceFallback(deps, 42n);
      // Advance past 1s backoff delay
      await vi.advanceTimersByTimeAsync(2_000);
      const result = await promise;
      expect(result).toEqual({ status: 'sent', txHash: TX_HASH });
      expect(nonceQueue.enqueue).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('throws on permanent revert (AccessControl)', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: AccessControl')),
    });
    deps = { ...deps, publicClient };

    await expect(announceFallback(deps, 42n)).rejects.toThrow('AccessControl');
    expect(wideLogger.operatorTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'announceFallback', success: false }),
    );
  });

  it('uses unique nonce key per duelId', async () => {
    await announceFallback(deps, 42n);
    expect(nonceQueue.enqueue).toHaveBeenCalledWith('announceFallback:42', expect.any(Function));

    await announceFallback(deps, 99n);
    expect(nonceQueue.enqueue).toHaveBeenCalledWith('announceFallback:99', expect.any(Function));
  });
});

// ── executeFallback ─────────────────────────────────────────────────

describe('executeFallback', () => {
  let publicClient: ReturnType<typeof makePublicClient>;
  let walletClient: ReturnType<typeof makeWalletClient>;
  let nonceQueue: ReturnType<typeof makeNonceQueue>;
  let deps: Parameters<typeof executeFallback>[0];

  beforeEach(() => {
    publicClient = makePublicClient();
    walletClient = makeWalletClient();
    nonceQueue = makeNonceQueue();
    const cfg = makeCfg();
    deps = {
      publicClient,
      walletClient,
      nonceQueue: nonceQueue as never,
      cfg,
      account: walletClient.account as never,
    };
  });

  it('returns { status: "sent" } on success', async () => {
    const result: ExecuteFallbackResult = await executeFallback(deps, 42n);
    expect(result).toEqual({ status: 'sent', txHash: TX_HASH });
    expect(wideLogger.operatorTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'executeFallback', success: true, hash: TX_HASH }),
    );
    expect(logger.info).toHaveBeenCalledWith(
      'duel:execute_fallback_tx_sent',
      expect.objectContaining({ action: 'fallback_execute' }),
    );
  });

  it('returns { status: "already_handled" } on DuelNotActive', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: DuelNotActive')),
    });
    deps = { ...deps, publicClient };

    const result: ExecuteFallbackResult = await executeFallback(deps, 42n);
    expect(result).toEqual({ status: 'already_handled' });
  });

  it('returns { status: "not_ready" } on FallbackNotAnnounced', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: FallbackNotAnnounced')),
    });
    deps = { ...deps, publicClient };

    const result: ExecuteFallbackResult = await executeFallback(deps, 42n);
    expect(result).toEqual({ status: 'not_ready' });
  });

  it('returns { status: "not_ready" } on FallbackRevealNotReady', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: FallbackRevealNotReady')),
    });
    deps = { ...deps, publicClient };

    const result: ExecuteFallbackResult = await executeFallback(deps, 42n);
    expect(result).toEqual({ status: 'not_ready' });
  });

  it('returns { status: "reveal_expired" } on FallbackBlockhashExpired', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: FallbackBlockhashExpired')),
    });
    deps = { ...deps, publicClient };

    const result: ExecuteFallbackResult = await executeFallback(deps, 42n);
    expect(result).toEqual({ status: 'reveal_expired' });
  });

  it('retries on transient error with exponential backoff', async () => {
    vi.useFakeTimers();
    try {
      publicClient = makePublicClient({
        simulateContract: vi
          .fn()
          .mockRejectedValueOnce(new Error('network timeout'))
          .mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
      });
      nonceQueue = makeNonceQueue();
      deps = { ...deps, publicClient, nonceQueue: nonceQueue as never };

      const promise = executeFallback(deps, 42n);
      await vi.advanceTimersByTimeAsync(2_000);
      const result = await promise;
      expect(result).toEqual({ status: 'sent', txHash: TX_HASH });
      expect(nonceQueue.enqueue).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('throws on permanent revert (InsufficientFunds)', async () => {
    publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: InsufficientFunds')),
    });
    deps = { ...deps, publicClient };

    await expect(executeFallback(deps, 42n)).rejects.toThrow('InsufficientFunds');
  });

  it('uses unique nonce key per duelId', async () => {
    await executeFallback(deps, 42n);
    expect(nonceQueue.enqueue).toHaveBeenCalledWith('executeFallback:42', expect.any(Function));

    await executeFallback(deps, 99n);
    expect(nonceQueue.enqueue).toHaveBeenCalledWith('executeFallback:99', expect.any(Function));
  });
});
