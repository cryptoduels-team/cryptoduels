/**
 * Orphan duel keeper tests.
 *
 * The keeper exists because the reaper only sees duels whose events the worker
 * observed. These tests drive the sweep against a fake chain and assert what it
 * did, always with a positive observation — "not called" on its own also passes
 * when the code never reaches the branch, which is how a broken guard looks green.
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import { DUEL_FIELD } from '../operator/abi.js';
import { OrphanDuelKeeper, type OrphanKeeperConfig } from './orphan-duel-keeper.js';

// The keeper decides which duel to expire; how to expire it is injected, so here it
// is a spy and nothing else. What these tests assert is whether the keeper asked.
const expire = vi.fn<(duel: unknown) => Promise<boolean>>();

vi.mock('../logger.js', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const VAULT = '0x7779d43095d3eee830b77aee9914e340d4253f20' as const;
const WINDOW = 300n;
const HEAD = 10_000n;

interface Harness {
  keeper: OrphanDuelKeeper;
  readContract: ReturnType<typeof vi.fn>;
  getBlockNumber: ReturnType<typeof vi.fn>;
  setStatus: ReturnType<typeof vi.fn>;
  del: ReturnType<typeof vi.fn>;
  hasDuel: ReturnType<typeof vi.fn>;
}

/**
 * A fake vault: `duelCounter` and `duelExpirationBlocks` are answered here, and
 * `duels(id)` is served from a map the test fills in.
 */
function build(opts: {
  counter: bigint;
  duels: Map<bigint, readonly unknown[]>;
  hasDuel?: (id: bigint) => boolean;
  redis?: { set: ReturnType<typeof vi.fn>; del: ReturnType<typeof vi.fn> } | null;
  scanWindow?: number;
  unrefTimer?: boolean;
}): Harness {
  const readContract = vi.fn(
    async ({ functionName, args }: { functionName: string; args: readonly unknown[] }) => {
      if (functionName === 'duelCounter') return opts.counter;
      if (functionName === 'duelExpirationBlocks') return WINDOW;
      if (functionName === 'duels') {
        const id = args[0] as bigint;
        const tuple = opts.duels.get(id);
        if (!tuple) throw new Error(`no duel ${id}`);
        return tuple;
      }
      throw new Error(`unexpected read ${functionName}`);
    },
  );

  const getBlockNumber = vi.fn(async () => HEAD);
  const del = opts.redis?.del ?? vi.fn(async () => 1);
  const setStatus = vi.fn(async () => 'OK');
  const redis = opts.redis === null ? null : { set: opts.redis?.set ?? setStatus, del };
  const hasDuel = vi.fn((id: bigint) => opts.hasDuel?.(id) ?? false);

  const config: OrphanKeeperConfig = {
    vaultAddress: VAULT,
    orphanKeeperIntervalMs: 60_000,
    orphanKeeperScanWindow: opts.scanWindow ?? 5,
    ...(opts.unrefTimer === undefined ? {} : { unrefTimer: opts.unrefTimer }),
  };

  const keeper = new OrphanDuelKeeper({
    publicClient: { readContract, getBlockNumber } as never,
    duelState: { hasDuel } as never,
    redis: redis as never,
    expire,
    config,
  });

  return { keeper, readContract, getBlockNumber, setStatus, del, hasDuel };
}

/** An ACTIVE duel created long enough ago to be expired. */
function staleDuel(): readonly unknown[] {
  const tuple = makeOnChainTuple(DuelStatus.ACTIVE, HEAD - 1_000n);
  return tuple;
}

describe('OrphanDuelKeeper', () => {
  beforeEach(() => {
    expire.mockReset();
    expire.mockResolvedValue(true);
  });

  it('K-1 expires an ACTIVE duel past the window', async () => {
    const h = build({ counter: 1n, duels: new Map([[1n, staleDuel()]]) });

    const result = await h.keeper.sweep();

    expect(expire).toHaveBeenCalledTimes(1);
    expect(result.expired).toBe(1);
    expect(result.scanned).toBe(1);
  });

  it('K-2 leaves an ACTIVE duel inside the window alone, but does look at it', async () => {
    // Created 10 blocks ago; the window is 300.
    const fresh = makeOnChainTuple(DuelStatus.ACTIVE, HEAD - 10n);
    const h = build({ counter: 1n, duels: new Map([[1n, fresh]]) });

    const result = await h.keeper.sweep();

    expect(expire).not.toHaveBeenCalled();
    // Positive evidence that the sweep actually inspected it.
    expect(result.scanned).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it('K-3 skips a duel the reaper already tracks', async () => {
    const h = build({
      counter: 1n,
      duels: new Map([[1n, staleDuel()]]),
      hasDuel: (id) => id === 1n,
    });

    const result = await h.keeper.sweep();

    expect(expire).not.toHaveBeenCalled();
    expect(result.skipped).toBe(1);
    expect(h.hasDuel).toHaveBeenCalledWith(1n);
  });

  it('K-4 skips duels that are no longer ACTIVE', async () => {
    const duels = new Map<bigint, readonly unknown[]>([
      [1n, makeOnChainTuple(DuelStatus.RESOLVED, HEAD - 1_000n)],
      [2n, makeOnChainTuple(DuelStatus.CANCELLED, HEAD - 1_000n)],
      [3n, makeOnChainTuple(DuelStatus.EXPIRED, HEAD - 1_000n)],
    ]);
    const h = build({ counter: 3n, duels });

    const result = await h.keeper.sweep();

    expect(expire).not.toHaveBeenCalled();
    expect(result.skipped).toBe(3);
  });

  it('K-5 does not attempt a duel another instance already claimed', async () => {
    const set = vi.fn(async () => null); // NX failed: somebody holds the lock
    const h = build({
      counter: 1n,
      duels: new Map([[1n, staleDuel()]]),
      redis: { set, del: vi.fn() },
    });

    const result = await h.keeper.sweep();

    expect(expire).not.toHaveBeenCalled();
    expect(result.skipped).toBe(1);
    expect(set).toHaveBeenCalledWith('cryptoduels:keeper:orphan:1', '1', 'EX', 300, 'NX');
  });

  it('K-6 treats a DuelNotActive revert as benign, not as an error', async () => {
    // Another actor closed it between our read and our write.
    expire.mockRejectedValue(
      new Error('The contract function "expireDuel" reverted.\nError: DuelNotActive(uint256)'),
    );
    const h = build({ counter: 1n, duels: new Map([[1n, staleDuel()]]) });

    const result = await h.keeper.sweep();

    expect(result.errors).toBe(0);
    expect(result.expired).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it('K-7 one failing duel does not stop the ones after it', async () => {
    expire.mockRejectedValueOnce(new Error('rpc exploded')).mockResolvedValueOnce(true);
    const duels = new Map<bigint, readonly unknown[]>([
      [1n, staleDuel()],
      [2n, staleDuel()],
    ]);
    const h = build({ counter: 2n, duels });

    const result = await h.keeper.sweep();

    // The sweep walks downward from the counter, so duel 2 is inspected first.
    expect(result.errors).toBe(1);
    expect(result.expired).toBe(1);
    expect(result.scanned).toBe(2);
  });

  it('K-8 rejects a short tuple instead of reading past the guard', async () => {
    // Seven fields: STATUS is present but the creation block the age check needs
    // is not, so accepting it would compare against undefined.
    const short = new Array(7).fill(0n);
    short[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    const h = build({ counter: 1n, duels: new Map([[1n, short]]) });

    const result = await h.keeper.sweep();

    expect(expire).not.toHaveBeenCalled();
    expect(result.errors).toBe(1);
  });

  it('K-9 releases the lock after the attempt, success or not', async () => {
    const set = vi.fn(async () => 'OK');
    const del = vi.fn(async () => 1);
    const h = build({
      counter: 1n,
      duels: new Map([[1n, staleDuel()]]),
      redis: { set, del },
    });

    await h.keeper.sweep();

    expect(del).toHaveBeenCalledWith('cryptoduels:keeper:orphan:1');
  });

  it('K-9b releases the lock even when the attempt throws', async () => {
    const del = vi.fn(async () => 1);
    const set = vi.fn(async () => 'OK');
    expire.mockRejectedValue(new Error('rpc exploded'));
    const h = build({
      counter: 1n,
      duels: new Map([[1n, staleDuel()]]),
      redis: { set, del },
    });

    await h.keeper.sweep();

    // A lock left behind parks the duel for the whole TTL when nobody is on it.
    expect(del).toHaveBeenCalledWith('cryptoduels:keeper:orphan:1');
  });

  it('K-10 runs without Redis and still expires, degraded but functional', async () => {
    // Single-instance is a valid deployment; refusing to sweep would leave the
    // money sitting there for want of a lock nobody else contends.
    const h = build({
      counter: 1n,
      duels: new Map([[1n, staleDuel()]]),
      redis: null,
    });

    const result = await h.keeper.sweep();

    expect(result.expired).toBe(1);
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('K-11 does not throw out of tick when the sweep fails', async () => {
    const h = build({ counter: 1n, duels: new Map() }); // duels(1) throws
    await expect(h.keeper.tick()).resolves.toBeUndefined();
  });

  it('K-12 an empty vault is a quiet no-op', async () => {
    const h = build({ counter: 0n, duels: new Map() });

    const result = await h.keeper.sweep();

    expect(result).toEqual({ scanned: 0, expired: 0, skipped: 0, errors: 0 });
    expect(h.readContract).toHaveBeenCalledTimes(1);
  });
});

// Keep the factory imports honest: if the tuple shape changes, these tests should
// notice rather than silently build something the keeper refuses.
describe('fixtures used by the keeper tests', () => {
  it('builds a full-depth tuple', () => {
    const tuple = makeOnChainTuple(DuelStatus.ACTIVE, 1n);
    expect(tuple.length).toBe(DUEL_FIELD.SKILL_AT_MATCH + 1);
    expect(tuple[DUEL_FIELD.PLAYER1]).toBe(PLAYER_A);
    expect(tuple[DUEL_FIELD.PLAYER2]).toBe(PLAYER_B);
  });

  it('K-13 asks the timer NOT to keep the process alive by default (worker case)', () => {
    // Inside the worker the WebSocket server holds the process open, so the sweep
    // must not become a reason a deploy cannot shut down.
    const h = build({ counter: 0n, duels: new Map() });
    const unref = vi.fn();
    const setIntervalSpy = vi
      .spyOn(globalThis, 'setInterval')
      .mockReturnValue({ unref, ref: vi.fn() } as never);

    h.keeper.start();
    h.keeper.stop();

    expect(unref).toHaveBeenCalled();
    setIntervalSpy.mockRestore();
  });

  it('K-14 keeps the process alive when told to (standalone case)', () => {
    // The bug this pins: standalone, an unref'd timer is not a reason for Node to
    // stay alive, so the container started, logged nothing and exited — which looks
    // exactly like a crash and cost hours to find.
    const unref = vi.fn();
    const setIntervalSpy = vi
      .spyOn(globalThis, 'setInterval')
      .mockReturnValue({ unref, ref: vi.fn() } as never);

    const h = build({ counter: 0n, duels: new Map(), unrefTimer: false });
    h.keeper.start();
    h.keeper.stop();

    expect(unref).not.toHaveBeenCalled();
    setIntervalSpy.mockRestore();
  });
});
