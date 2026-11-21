/**
 * VRF oracle service tests — mocked viem clients.
 *
 * Covers:
 *  (a) inert when env missing
 *  (b) watches and fulfills a seen request
 *  (c) skips already-fulfilled requests
 *  (d) dedupes repeated events
 *  (e) handler exception does not propagate
 *  (f) logs elapsed latency (measured via service internals)
 *  (h) fulfill submit routes through the injected nonce queue (S3 gate)
 *  (i) a rejected queue submit is dropped with vrf_fulfill_failed, no retry
 *
 * @module vrf/oracle-service.test
 */

import type { Address, PublicClient, WalletClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { createVrfOracleService, type VrfOracleDeps } from './oracle-service.js';

// ── Constants ──────────────────────────────────────────────────────────

const COORDINATOR: Address = '0x1111111111111111111111111111111111111111';
const ORACLE_KEY: `0x${string}` = `0x${'aa'.repeat(32)}` as `0x${string}`;
const REQ_HASH: `0x${string}` =
  '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as `0x${string}`;

// ── Helpers ────────────────────────────────────────────────────────────

function makeMockPublicClient(overrides: Partial<PublicClient> = {}): PublicClient {
  return {
    getBlockNumber: vi.fn().mockResolvedValue(100n),
    readContract: vi.fn().mockResolvedValue([
      '0x0000000000000000000000000000000000000000',
      '0x0000000000000000000000000000000000000000',
      0n,
      500_000n,
      21n,
      20_000_000_000_000n,
      false, // fulfilled = false by default
      0n,
    ]),
    estimateGas: vi.fn().mockResolvedValue(300_000n),
    estimateFeesPerGas: vi.fn().mockResolvedValue({
      maxFeePerGas: 22_000_000_000n,
      maxPriorityFeePerGas: 20_000_000_000n,
    }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({
      status: 'success' as const,
      transactionHash: '0x9999999999999999999999999999999999999999999999999999999999999999',
    }),
    getContractEvents: vi.fn().mockResolvedValue([]),
    getBlock: vi.fn().mockResolvedValue({
      number: 100n,
      timestamp: Math.floor(Date.now() / 1000),
    }),
    ...overrides,
  } as unknown as PublicClient;
}

function makeMockWalletClient(overrides: Partial<WalletClient> = {}): WalletClient {
  return {
    account: {
      address: '0xoperator12345678901234567890123456789012' as Address,
    },
    writeContract: vi
      .fn()
      .mockResolvedValue('0x8888888888888888888888888888888888888888888888888888888888888888'),
    ...overrides,
  } as unknown as WalletClient;
}

function makeDeps(overrides: Partial<VrfOracleDeps> = {}): VrfOracleDeps {
  return {
    publicClient: makeMockPublicClient(),
    walletClient: makeMockWalletClient(),
    wsPublicClient: null,
    coordinatorAddress: COORDINATOR,
    oracleKey: ORACLE_KEY,
    ...overrides,
  } as VrfOracleDeps;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('createVrfOracleService', () => {
  describe('(a) inert when env missing', () => {
    it('no-op when oracleKey is empty', async () => {
      const deps = makeDeps();
      const service = createVrfOracleService({ ...deps, oracleKey: '' as `0x${string}` });

      await service.start();
      await service.__testFulfill(REQ_HASH, Date.now());
      service.stop();

      // Inert means inert: nothing is scanned and no transaction is signed.
      expect(deps.publicClient.readContract).not.toHaveBeenCalled();
      expect(deps.walletClient.writeContract).not.toHaveBeenCalled();
    });

    it('no-op when coordinator is zero address', async () => {
      const deps = makeDeps();
      const service = createVrfOracleService({
        ...deps,
        coordinatorAddress: '0x0000000000000000000000000000000000000000' as Address,
      });

      await service.start();
      await service.__testFulfill(REQ_HASH, Date.now());
      service.stop();

      // A zero coordinator would mean subscribing to nothing and fulfilling nobody.
      expect(deps.publicClient.readContract).not.toHaveBeenCalled();
      expect(deps.walletClient.writeContract).not.toHaveBeenCalled();
    });
  });
});

describe('fulfill (core logic)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    // A spy left behind by a failing assertion would silence or duplicate log
    // assertions in the tests that follow it.
    vi.restoreAllMocks();
  });

  it('(b) fulfills a seen request — end-to-end flow', async () => {
    const writeContract = vi.fn().mockResolvedValue('0x1234');
    const walletClient = makeMockWalletClient({ writeContract });
    const deps = makeDeps({ walletClient });
    const service = createVrfOracleService(deps);
    await service.start();

    const now = Date.now();
    vi.setSystemTime(now);

    await service.__testFulfill(REQ_HASH, now);

    // Verify readContract was called to check fulfillment status.
    expect(deps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: COORDINATOR,
        functionName: 'getRequest',
        args: [REQ_HASH],
      }),
    );

    // Verify estimateGas was called (or fell back to default if RPC unavailable).
    // The mock provides a valid estimate, so it should be called.
    // If estimateGas threw, we'd fall back to 500000n gas.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- viem mock is typed loosely by design in this test
    const estimateCalls = (
      deps.publicClient.estimateGas as unknown as {
        mock: { calls: unknown[] };
      }
    ).mock.calls as readonly unknown[][];
    // The service estimates against the encoded calldata, so the call carries
    // `data` rather than a `functionName` (it is not a readContract). The guard
    // that used to wrap this assertion existed because an invalid 19-byte uWitness
    // made the encode throw and estimateGas was never reached; with that bug fixed,
    // a fulfilment that skips estimation has to fail here instead of passing quietly.
    expect(estimateCalls.length).toBeGreaterThan(0);
    expect(estimateCalls[0]?.[0]).toMatchObject({
      to: COORDINATOR,
      data: expect.any(String),
    });

    // Verify estimateFeesPerGas was called.
    expect(deps.publicClient.estimateFeesPerGas).toHaveBeenCalled();

    // Verify writeContract (fulfillRandomSeed) was called.
    expect(writeContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: COORDINATOR,
        functionName: 'fulfillRandomSeed',
        args: expect.any(Array), // [proof, reqHash]
        gas: expect.any(BigInt),
        maxFeePerGas: expect.any(BigInt),
        maxPriorityFeePerGas: expect.any(BigInt),
      }),
    );

    // Verify first arg is proof tuple, second is reqHash.
    const args = writeContract.mock.calls[0][0].args as [unknown, `0x${string}`];
    expect(args[1]).toBe(REQ_HASH); // reqHash matches input

    // Verify waitForTransactionReceipt was called.
    expect(deps.publicClient.waitForTransactionReceipt).toHaveBeenCalledWith(
      expect.objectContaining({ hash: '0x1234' }),
    );

    service.stop();
  });

  it('(c) skips already-fulfilled requests', async () => {
    const writeContract = vi.fn().mockResolvedValue('0x1234');
    const walletClient = makeMockWalletClient({ writeContract });

    // getRequest returns fulfilled: true
    const publicClient = makeMockPublicClient({
      readContract: vi.fn().mockResolvedValue({
        fulfilled: true,
      }),
    });

    const deps = makeDeps({ publicClient, walletClient });
    const service = createVrfOracleService(deps);
    await service.start();

    const now = Date.now();
    vi.setSystemTime(now);

    await service.__testFulfill(REQ_HASH, now);

    // writeContract should NOT be called for fulfilled requests.
    expect(writeContract).not.toHaveBeenCalled();

    // readContract was called once to check status.
    expect(publicClient.readContract).toHaveBeenCalledTimes(1);

    // AlreadyFulfilled is a terminal outcome: a second poll is deduped without
    // re-reading the chain.
    await service.__testFulfill(REQ_HASH, now);
    expect(publicClient.readContract).toHaveBeenCalledTimes(1);
    expect(writeContract).not.toHaveBeenCalled();

    service.stop();
  });

  it('(d) dedupes repeated events', async () => {
    const writeContract = vi.fn().mockResolvedValue('0x1234');
    const walletClient = makeMockWalletClient({ writeContract });
    const deps = makeDeps({ walletClient });
    const service = createVrfOracleService(deps);
    await service.start();

    const now = Date.now();
    vi.setSystemTime(now);

    // First call — should execute full flow.
    await service.__testFulfill(REQ_HASH, now);

    // Second call with same reqHash — should skip (deduped).
    await service.__testFulfill(REQ_HASH, now);

    // writeContract called exactly once (first call only).
    expect(writeContract).toHaveBeenCalledTimes(1);

    // readContract called only for the first (non-deduped) call.
    expect(deps.publicClient.readContract).toHaveBeenCalledTimes(1);

    service.stop();
  });

  it('(e) transient pre-check failure leaves the request retryable and the next poll submits', async () => {
    const writeContract = vi.fn().mockResolvedValue('0x1234');
    const walletClient = makeMockWalletClient({ writeContract });

    // The FIRST pre-check throws (transient RPC outage); the second returns a
    // live request, so a healthy second poll must proceed to submit instead
    // of being poisoned by the transient failure.
    const publicClient = makeMockPublicClient({
      readContract: vi
        .fn()
        .mockRejectedValueOnce(new Error('RPC connection failed'))
        .mockResolvedValueOnce({ fulfilled: false }),
    });

    const deps = makeDeps({ publicClient, walletClient });
    const service = createVrfOracleService(deps);
    await service.start();

    const now = Date.now();
    vi.setSystemTime(now);

    // Should not throw.
    await expect(service.__testFulfill(REQ_HASH, now)).resolves.toBeUndefined();

    // writeContract not called because readContract failed.
    expect(writeContract).not.toHaveBeenCalled();

    // The transient pre-check failure must not poison the request: the next
    // poll retries instead of deduping, and — now that the chain answers —
    // proceeds to submit the fulfilment (the effect of the retry, not just
    // its call count).
    await service.__testFulfill(REQ_HASH, now);
    expect(publicClient.readContract).toHaveBeenCalledTimes(2);
    expect(writeContract).toHaveBeenCalledTimes(1);
    expect(writeContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: COORDINATOR,
        functionName: 'fulfillRandomSeed',
      }),
    );

    service.stop();
  });

  it('(g) a failed submit leaves the request retryable on the next poll', async () => {
    const writeContract = vi
      .fn()
      .mockRejectedValueOnce(new Error('RPC down'))
      .mockResolvedValueOnce('0x1234');
    const walletClient = makeMockWalletClient({ writeContract });
    const deps = makeDeps({ walletClient });
    const service = createVrfOracleService(deps);
    await service.start();

    const now = Date.now();
    vi.setSystemTime(now);

    // First attempt — the submit fails.
    await service.__testFulfill(REQ_HASH, now);
    expect(writeContract).toHaveBeenCalledTimes(1);

    // The transient failure must not mark the request seen: the next poll
    // retries the submit instead of deduping it.
    await service.__testFulfill(REQ_HASH, now);
    expect(writeContract).toHaveBeenCalledTimes(2);

    service.stop();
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

  it('(e2) handler exception log carries the request hash', async () => {
    // A non-hex reqHash makes fulfill() throw inside the handler (BigInt
    // conversion), so the exception path in onLogs runs.
    const publicClient = makeMockPublicClient({
      getContractEvents: vi
        .fn()
        .mockResolvedValue([{ eventName: 'RandomSeedRequested', args: { reqHash: '0xnothex' } }]),
    });
    const walletClient = makeMockWalletClient();
    const deps = makeDeps({ publicClient, walletClient });
    const service = createVrfOracleService(deps);
    await service.start(); // no ws client → first polling tick after 3s

    const errorSpy = vi.spyOn(logger, 'error');
    await vi.advanceTimersByTimeAsync(3_000);
    service.stop();

    expect(errorSpy).toHaveBeenCalledWith(
      'vrf_handler_exception',
      expect.objectContaining({
        reqHash: '0xnothex',
        action: 'vrf_handler_exception',
      }),
    );
  });

  it('(f) measures elapsed latency from event timestamp to confirmation', async () => {
    const writeContract = vi.fn().mockResolvedValue('0x1234');
    const walletClient = makeMockWalletClient({ writeContract });
    const deps = makeDeps({ walletClient });
    const service = createVrfOracleService(deps);
    await service.start();

    // Capture through the logger object the service actually calls. Reading
    // `process.stdout` was flaky: pino writes asynchronously when stdout is a pipe,
    // so the timer could fire before the line was flushed. The assertion is still on
    // the field a human reads (`elapsedMs`), not merely on "it logged something".
    const infoSpy = vi.spyOn(logger, 'info');

    const baseTime = Date.now();
    vi.setSystemTime(baseTime);

    // Advance time by 1234ms to simulate a measurable delay.
    vi.setSystemTime(baseTime + 1234);

    await service.__testFulfill(REQ_HASH, baseTime);

    expect(infoSpy).toHaveBeenCalledWith(
      'vrf_fulfill_confirmed',
      expect.objectContaining({ elapsedMs: 1234, txHash: '0x1234' }),
    );

    service.stop();
  });
});
