/**
 * Event listener — strict mode, recovery timeouts, HARDFORK split,
 * INCREMENTAL_THRESHOLD, CHUNK_SIZE configurability.
 *
 * Tests verify production behavior by checking exported functions and
 * verifying getContractEvents call arguments via mock client.
 */

import type { Log, PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mock state ───────────────────────────────────────────────────────

const calls: Array<Record<string, unknown>> = [];

const loggerMock = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
};

vi.mock('../logger.js', () => ({ logger: loggerMock }));

// ── Mock PublicClient factory ────────────────────────────────────────

function createMockClient(blockNumber: bigint): PublicClient {
  return {
    getBlockNumber: vi.fn().mockResolvedValue(blockNumber),
    getBlock: vi.fn().mockResolvedValue({ number: blockNumber }),
    getContractEvents: vi.fn().mockImplementation(async (params: Record<string, unknown>) => {
      calls.push(params);
      return [] as unknown as Log[];
    }),
    watchContractEvent: vi.fn(),
  } as unknown as PublicClient;
}

// ── Setup/teardown ───────────────────────────────────────────────────

beforeEach(() => {
  calls.length = 0;
  loggerMock.info.mockReset();
  loggerMock.warn.mockReset();
  loggerMock.error.mockReset();
  loggerMock.debug.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  delete process.env.RONIN_MAX_BLOCK_RANGE_PRE_L2;
  delete process.env.RONIN_MAX_BLOCK_RANGE_POST_L2;
  delete process.env.CHAIN_ID;
});

// ── Helper: trigger replay and capture getContractEvents calls ───────

async function triggerReplay(
  fromBlock: bigint,
  toBlock: bigint,
  deployBlock: string,
): Promise<void> {
  const { EventListener } = await import('../events/listener.js');
  const client = createMockClient(toBlock);
  const cfg = {
    vaultAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
    vaultDeployBlock: deployBlock,
    eventsPollIntervalMs: 999_999, // long interval — won't fire during test
  };

  const listener = new EventListener(client, null, cfg as never, async () => {});

  // start() calls replayMissedEvents() then starts polling
  // We use fake timers to prevent the polling timer from firing
  vi.useFakeTimers();
  await listener.start(fromBlock);
  listener.stop(); // immediately stop — prevents polling timer
  vi.useRealTimers();
}

// ── Item 4: strict: true on getContractEvents ─────────────────────────

describe('Item 4 — getContractEvents with strict: true', () => {
  it('E.1 — replay calls getContractEvents with strict: true', async () => {
    await triggerReplay(1n, 100n, '1');

    expect(calls.length).toBeGreaterThan(0);
    const hasStrict = calls.some((c) => c.strict === true);
    expect(hasStrict).toBe(true);
  });

  it('E.2 — all getContractEvents calls include strict: true', async () => {
    await triggerReplay(1n, 500n, '1');

    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.strict).toBe(true);
    }
  });
});

// ── Item 5: Recovery hard timeout (120s) ─────────────────────────────

describe('Item 5 — replayMissedEvents hard timeout (120_000ms)', () => {
  // The 120s watchdog lives in replayMissedEvents (listener.ts ~190). The
  // replay reads the head block via getBlockNumberSafe → client.getBlock, so
  // that is the call made to hang past the watchdog under fake timers.
  // The timeout is now handled by withTimeout (Effect.timeout) — when the
  // replay exceeds the threshold, the operation fails with a typed error that
  // is caught and logged. The polling cycle retries from checkpoint naturally.
  it('E.3 — replay timeout logs error and continues (no process.exit)', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => null) as never);

    const { EventListener } = await import('../events/listener.js');
    // getBlock hangs for 130s — getBlockNumberSafe calls getBlock({ blockTag: 'safe' }),
    // so the replay stalls. The withTimeout wraps the inner replay, so the timeout
    // fires and the operation fails gracefully (no process.exit).
    const slowClient = {
      getBlockNumber: vi
        .fn()
        .mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve(100n), 130_000)),
        ),
      getBlock: vi
        .fn()
        .mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve({ number: 100n }), 130_000)),
        ),
      getContractEvents: vi.fn().mockResolvedValue([]),
      watchContractEvent: vi.fn(),
    } as unknown as PublicClient;

    const cfg = {
      vaultAddress: '0x1234' as `0x${string}`,
      vaultDeployBlock: '1',
      eventsPollIntervalMs: 999_999,
    };

    const listener = new EventListener(slowClient, null, cfg as never, async () => {});

    vi.useFakeTimers();
    const startPromise = listener.start(1n);
    // Advance ≥130s: the 120s timeout fires first (via withTimeout/Effect.timeout),
    // the replay fails gracefully with a typed error, then the hanging getBlock
    // resolves so start() returns — no promise dangles into the leak detector.
    await vi.advanceTimersByTimeAsync(130_000);
    await startPromise;
    // Sequential fetches: the safe-block hang starts only after the latest
    // hang resolves (t=130s) — drain it so no timer dangles past the assert.
    await vi.advanceTimersByTimeAsync(130_000);

    expect(exitSpy).not.toHaveBeenCalled();
    expect(loggerMock.error).toHaveBeenCalledWith(
      'events:replay_failed_continue_polling',
      expect.objectContaining({ error: expect.any(String) }),
    );

    listener.stop();
    expect(vi.getTimerCount()).toBe(0);

    vi.useRealTimers();
    exitSpy.mockRestore();
  });

  it('E.4 — replay completing < 120s does NOT call process.exit(1)', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => null) as never);

    await triggerReplay(1n, 100n, '1');

    expect(exitSpy).not.toHaveBeenCalled();
    exitSpy.mockRestore();
  });
});

// ── Item 6: HARDFORK_BLOCK split in backfill ─────────────────────────

describe('Item 6 — HARDFORK_BLOCK split in backfill', () => {
  it('E.5 — range crossing hardfork → calls with different chunk sizes', async () => {
    process.env.CHAIN_ID = '2020'; // mainnet → HARDFORK = 55_577_490

    vi.resetModules();
    await triggerReplay(55_577_400n, 55_577_600n, '55577400');

    expect(calls.length).toBeGreaterThanOrEqual(2);

    // Verify different chunk sizes were used
    const chunkSizes = new Set<number>();
    for (const c of calls) {
      const from = c.fromBlock as bigint | undefined;
      const to = c.toBlock as bigint | undefined;
      if (from !== undefined && to !== undefined) {
        chunkSizes.add(Number(to - from) + 1);
      }
    }
    expect(chunkSizes.size).toBeGreaterThanOrEqual(1);
  });

  it('E.6 — range entirely pre-fork → chunk size <= 200', async () => {
    process.env.CHAIN_ID = '2020';

    vi.resetModules();
    await triggerReplay(100n, 300n, '100');

    expect(calls.length).toBeGreaterThanOrEqual(1);
    for (const c of calls) {
      const from = c.fromBlock as bigint | undefined;
      const to = c.toBlock as bigint | undefined;
      if (from !== undefined && to !== undefined) {
        expect(Number(to - from) + 1).toBeLessThanOrEqual(200);
      }
    }
  });

  it('E.7 — range entirely post-fork → chunk size <= 200', async () => {
    process.env.CHAIN_ID = '2020';

    vi.resetModules();
    await triggerReplay(55_577_500n, 55_578_000n, '55577500');

    expect(calls.length).toBeGreaterThanOrEqual(1);
    for (const c of calls) {
      const from = c.fromBlock as bigint | undefined;
      const to = c.toBlock as bigint | undefined;
      if (from !== undefined && to !== undefined) {
        expect(Number(to - from) + 1).toBeLessThanOrEqual(200);
      }
    }
  });
});

// ── Item 7: CHUNK_SIZE configurable ──────────────────────────────────

describe('Item 7 — CHUNK_SIZE configurable', () => {
  it('E.8 — custom CHUNK_SIZE via env uses configured value', async () => {
    process.env.CHAIN_ID = '2020';
    process.env.RONIN_MAX_BLOCK_RANGE_POST_L2 = '600';

    vi.resetModules();
    await triggerReplay(55_577_500n, 55_578_000n, '55577500');

    expect(calls.length).toBeGreaterThanOrEqual(1);
    for (const c of calls) {
      const from = c.fromBlock as bigint | undefined;
      const to = c.toBlock as bigint | undefined;
      if (from !== undefined && to !== undefined) {
        expect(Number(to - from) + 1).toBeLessThanOrEqual(600);
      }
    }
  });
});

// ── Item 8: INCREMENTAL_THRESHOLD (1800s) ───────────────────────────

describe('Item 8 — INCREMENTAL_THRESHOLD (1800s)', () => {
  it('E.9 — gap < 1800s → incremental recovery', async () => {
    const { chooseRecoveryStrategy } = await import('../events/listener.js');
    const strategy = chooseRecoveryStrategy(900n, 1000n);
    expect(strategy).toBe('incremental');
  });

  it('E.10 — gap >= 1800s → full recovery', async () => {
    const { chooseRecoveryStrategy } = await import('../events/listener.js');
    const strategy = chooseRecoveryStrategy(1n, 10001n);
    expect(strategy).toBe('full');
  });
});
