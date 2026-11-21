/**
 * VRF oracle service — nonce-queue routing tests (h), (i) and (j).
 *
 * Covers:
 *  (h) fulfill submit routes through the injected nonce queue (S3 gate)
 *  (i) a rejected queue submit is dropped with vrf_fulfill_failed, no retry
 *  (j) a queue-less construction warns once at boot
 *
 * Shared viem-client mocks live in oracle-test-mocks.ts.
 *
 * @module vrf/oracle-service.queue.test
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { createVrfOracleService, type VrfOracleDeps } from './oracle-service.js';
import { makeDeps, makeMockWalletClient, REQ_HASH } from './oracle-test-mocks.js';

// ── Tests ──────────────────────────────────────────────────────────────

describe('fulfill (nonce-queue routing)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    // A spy left behind by a failing assertion would silence or duplicate log
    // assertions in the tests that follow it.
    vi.restoreAllMocks();
  });

  it('(h) routes the submit through the injected nonce queue and passes its nonce to writeContract', async () => {
    const writeContract = vi.fn().mockResolvedValue('0x1234');
    const walletClient = makeMockWalletClient({ writeContract });
    const enqueue = vi.fn(async (_id: string, send: (nonce: number) => Promise<string>) =>
      send(42),
    );
    const deps = makeDeps({
      walletClient,
      nonceQueue: { enqueue } as unknown as VrfOracleDeps['nonceQueue'],
    });
    const service = createVrfOracleService(deps);
    await service.start();

    const now = Date.now();
    vi.setSystemTime(now);

    await service.__testFulfill(REQ_HASH, now);

    // The queue owns the nonce, and the key must not start with 'createDuel:'
    // so the hourly volume cap never gates a fulfill.
    expect(enqueue).toHaveBeenCalledTimes(1);
    const key = enqueue.mock.calls[0]?.[0];
    expect(key).toBe(`vrfFulfill:${REQ_HASH}`);
    expect(String(key).startsWith('createDuel:')).toBe(false);
    expect(writeContract).toHaveBeenCalledTimes(1);
    expect(writeContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'fulfillRandomSeed',
        nonce: 42,
      }),
    );

    service.stop();
  });

  it('(i) a rejected nonce-queue submit is dropped and logged, without a retry', async () => {
    const writeContract = vi.fn();
    const walletClient = makeMockWalletClient({ writeContract });
    const enqueue = vi.fn().mockRejectedValue(new Error('NonceQueue is draining'));
    const deps = makeDeps({
      walletClient,
      nonceQueue: { enqueue } as unknown as VrfOracleDeps['nonceQueue'],
    });
    const service = createVrfOracleService(deps);
    const errorSpy = vi.spyOn(logger, 'error');

    const now = Date.now();
    vi.setSystemTime(now);

    // Same failure semantics as a failed direct submit (ADR-0033 settle ladder
    // bounds it): logged, no in-flight retry, request stays retryable.
    await service.__testFulfill(REQ_HASH, now);
    expect(writeContract).not.toHaveBeenCalled();
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      'vrf_fulfill_failed',
      expect.objectContaining({ action: 'vrf_fulfill_failed' }),
    );

    // The request is not marked seen: the next poll re-enqueues the submit.
    await service.__testFulfill(REQ_HASH, now);
    expect(enqueue).toHaveBeenCalledTimes(2);

    service.stop();
  });

  it('(j) a queue-less construction warns once at boot; with a queue it stays silent', () => {
    const warnSpy = vi.spyOn(logger, 'warn');

    createVrfOracleService(makeDeps());
    expect(warnSpy).toHaveBeenCalledWith(
      'vrf_oracle_no_nonce_queue',
      expect.objectContaining({ action: 'vrf_oracle_no_nonce_queue' }),
    );
    warnSpy.mockClear();

    createVrfOracleService(
      makeDeps({ nonceQueue: { enqueue: vi.fn() } as unknown as VrfOracleDeps['nonceQueue'] }),
    );
    expect(warnSpy).not.toHaveBeenCalledWith('vrf_oracle_no_nonce_queue', expect.anything());

    warnSpy.mockRestore();
  });
});
