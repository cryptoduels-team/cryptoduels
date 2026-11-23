/**
 * bot-enter-queue — the B1 settlement pre-flight (bot-consent-settlement-fix).
 *
 * Branch coverage for the fail-closed paths: no wallet, no gas, mismatched
 * live entry (blocks the announcement), AlreadyQueued idempotency with the
 * post-revert on-chain re-read (same pairing = pass, other pairing = block,
 * re-read failure = fail closed), and the happy sign path in ordering.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT, COIN_FLIP, VAULT } from '../__tests__/factories/constants.js';
import { type BotEnterQueueDeps, botEnterQueue } from './bot-enter-queue.js';

const ENTRY = (
  over?: Partial<{ amount: bigint; expiresAt: bigint; tier: number; gameType: number }>,
) => ({
  amount: over?.amount ?? 1_000_000n,
  expiresAt: over?.expiresAt ?? 9_999_999_999n,
  tier: over?.tier ?? 1,
  gameType: over?.gameType ?? COIN_FLIP,
});

interface Mocks {
  readContract: ReturnType<typeof vi.fn>;
  simulateContract: ReturnType<typeof vi.fn>;
  waitForTransactionReceipt: ReturnType<typeof vi.fn>;
  getBalance: ReturnType<typeof vi.fn>;
  writeContract: ReturnType<typeof vi.fn>;
}

function makeDeps(over?: {
  entry?: ReturnType<typeof ENTRY> | null;
  /** isReadyFor answer (R2 M1: liveness comes from the contract, not clocks). */
  isReady?: boolean;
  receiptStatus?: string;
  simulateError?: Error;
  simulateMessage?: string;
  botPrivateKey?: string;
  ronBalance?: bigint;
}): { deps: BotEnterQueueDeps; mocks: Mocks } {
  const entry = over?.entry === null ? null : (over?.entry ?? ENTRY());
  const isReady = over?.isReady ?? false;
  const mocks: Mocks = {
    readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
      if (functionName === 'isReadyFor') return Promise.resolve(isReady);
      return Promise.resolve(entry);
    }),
    simulateContract:
      over?.simulateError !== undefined
        ? vi.fn().mockRejectedValue(over.simulateError)
        : over?.simulateMessage !== undefined
          ? vi.fn().mockRejectedValue(new Error(over.simulateMessage))
          : vi.fn().mockResolvedValue({ request: { functionName: 'enterQueue' } }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({
      status: over?.receiptStatus ?? 'success',
      blockNumber: 1n,
      gasUsed: 1n,
    }),
    getBalance: vi.fn().mockResolvedValue(over?.ronBalance ?? 10n ** 18n),
    writeContract: vi.fn().mockResolvedValue(`0x${'aa'.repeat(32)}`),
  };
  return {
    deps: {
      publicClient: mocks as unknown as BotEnterQueueDeps['publicClient'],
      config: {
        vaultAddress: VAULT,
        botPrivateKey: over?.botPrivateKey ?? `0x${'ab'.repeat(32)}`,
        botAddress: BOT,
        chainId: 202601,
        roninRpcUrl: 'http://localhost',
      },
      walletClient: {
        client: { writeContract: mocks.writeContract } as never,
        account: { address: BOT } as never,
      },
    },
    mocks,
  };
}

describe('botEnterQueue — B1 settlement pre-flight', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-23T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('BE.1 — live matching entry is an idempotent pass (no tx)', async () => {
    const { deps, mocks } = makeDeps({ entry: ENTRY(), isReady: true });

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: true });
    expect(mocks.writeContract).not.toHaveBeenCalled();
  });

  it('BE.2 — a MISMATCHED entry defers to the contract: sign attempted, AlreadyQueued re-read decides', async () => {
    // R3 polish (enterprise-review #1752): a live mismatched entry reverts
    // AlreadyQueued and the post-revert re-read fails closed; an expired-but-
    // unsettled one is settled by our own re-enter. The old unconditional
    // reject permanently stranded the bot (no worker-side release path).
    // Pin: entry present but NOT ready for this pairing → sign attempted.
    const { deps, mocks } = makeDeps({
      entry: ENTRY({ tier: 2, gameType: COIN_FLIP }),
      isReady: false,
    });

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(mocks.writeContract).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true });
  });

  it('BE.3 — no wallet (no key, no injected client) blocks without a tx', async () => {
    const { deps, mocks } = makeDeps({ entry: null, botPrivateKey: '' });
    (deps as { walletClient?: unknown }).walletClient = undefined;

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: false, reason: 'no_wallet' });
    expect(mocks.writeContract).not.toHaveBeenCalled();
  });

  it('BE.4 — insufficient RON for gas blocks before signing', async () => {
    const { deps, mocks } = makeDeps({ entry: null, ronBalance: 1n });

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: false, reason: 'insufficient_gas' });
    expect(mocks.writeContract).not.toHaveBeenCalled();
  });

  it('BE.5 — no live entry signs enterQueue for the announced (game, tier)', async () => {
    const { deps, mocks } = makeDeps({ entry: null });

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: true });
    const sim = mocks.simulateContract.mock.calls[0][0] as { args?: unknown[] };
    expect(sim.args).toEqual([COIN_FLIP, 1]);
    expect(mocks.writeContract).toHaveBeenCalledTimes(1);
  });

  it('BE.6 — reverted receipt blocks (fail closed)', async () => {
    const { deps } = makeDeps({ entry: null, receiptStatus: 'reverted' });

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: false, reason: 'tx_failed' });
  });

  it('BE.7 — AlreadyQueued + on-chain re-read shows the SAME pairing → idempotent pass', async () => {
    // The pre-flight saw NO entry (concurrent worker committed between the
    // read and our tx) and our write reverted AlreadyQueued. The re-read must
    // decide: the CURRENT entry covers this exact pairing → pass.
    const { deps, mocks } = makeDeps({
      entry: null,
      simulateMessage: 'AlreadyQueued(0x...)',
    });
    mocks.readContract
      .mockImplementationOnce(() => Promise.resolve(null))
      .mockImplementationOnce(() => Promise.resolve(ENTRY()))
      .mockImplementationOnce(() => Promise.resolve(true));

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: true });
    expect(mocks.writeContract).not.toHaveBeenCalled();
  });

  it('BE.8 — AlreadyQueued + re-read shows a DIFFERENT pairing → blocked (fail closed)', async () => {
    // The GGA BLOCKER: a partial key match would have announced a pairing the
    // bot cannot settle. The re-read covers gameType AND tier.
    const { deps, mocks } = makeDeps({
      entry: null,
      simulateMessage: 'AlreadyQueued(0x...)',
    });
    mocks.readContract.mockImplementation(() =>
      Promise.resolve(ENTRY({ tier: 2, gameType: COIN_FLIP })),
    );

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: false, reason: 'preflight_failed' });
  });

  it('BE.9 — AlreadyQueued + re-read failure → blocked (announcing on an unverifiable commitment is forbidden)', async () => {
    const { deps, mocks } = makeDeps({
      entry: null,
      simulateMessage: 'AlreadyQueued(0x...)',
    });
    mocks.readContract.mockRejectedValue(new Error('rpc down'));

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: false, reason: 'preflight_failed' });
  });

  it('BE.10 — a stale (expired) entry re-signs: isReadyFor(stale)=false with dead entry is re-escrow-able', async () => {
    // A stale entry is not a live commitment: the contract settles it on
    // re-enter (vault _settleEntry before slot reuse), so liveness comes from
    // isReadyFor (chain time), not from comparing TTLs against the wall clock.
    const { deps, mocks } = makeDeps({
      entry: ENTRY({ expiresAt: 1n }),
      isReady: false,
    });

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: true });
    expect(mocks.writeContract).toHaveBeenCalledTimes(1);
  });

  it('BE.11 — preflight read failure blocks (RPC down = no announcement)', async () => {
    const { deps, mocks } = makeDeps();
    mocks.readContract.mockRejectedValue(new Error('rpc down'));

    const result = await botEnterQueue(1, COIN_FLIP, 1_000_000n, deps);

    expect(result).toEqual({ ok: false, reason: 'preflight_failed' });
  });
});
