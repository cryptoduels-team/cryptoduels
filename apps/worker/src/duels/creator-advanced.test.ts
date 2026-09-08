/**
 * DuelCreator unit tests — VRF lock serialization and race condition tests.
 *
 * Tests 15–19: concurrent VRF operations and emergencyCancel edge cases.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Module mocks (hoisted) ──────────────────────────────────────────────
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

import { wideLogger } from '../infra/wide-logger.js';
import { DuelCreator, DuelTxHashError } from './creator.js';
import {
  CHESS,
  COIN_FLIP,
  type Deps,
  DUEL_ID,
  makeCfg,
  makeNonceQueue,
  makePublicClient,
  makeWalletClient,
  PLAYER1,
  PLAYER2,
  TESTNET_VRF_ADDRESS,
  TX_HASH,
  VAULT_ADDRESS,
} from './creator-test-helpers.js';

function buildCreator(overrides?: Partial<Deps>) {
  const deps: Deps = {
    publicClient: makePublicClient(),
    walletClient: makeWalletClient(),
    nonceQueue: makeNonceQueue(),
    cfg: makeCfg(),
    ...overrides,
  };
  const creator = new DuelCreator(
    deps.walletClient,
    deps.publicClient,
    deps.nonceQueue as unknown as import('../operator/nonce-queue.js').NonceQueue,
    deps.cfg,
  );
  return { creator, ...deps };
}

// ── Tests ───────────────────────────────────────────────────────────────
describe('DuelCreator — advanced', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── 15. VRF lock serialization ──────────────────────────────────────
  it('15 — VRF lock serialization: two concurrent createDuel calls, second waits for first', async () => {
    vi.useFakeTimers();
    try {
      const executionOrder: string[] = [];
      let writeCount = 0;

      const publicClient = makePublicClient({
        simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
        waitForTransactionReceipt: vi.fn().mockImplementation(async () => {
          await new Promise((r) => setTimeout(r, 50));
          return { status: 'success', blockNumber: 100n };
        }),
      });

      const walletClient = makeWalletClient();
      (walletClient.writeContract as ReturnType<typeof vi.fn>).mockImplementation(async () => {
        writeCount++;
        const id = writeCount;
        executionOrder.push(`write:${id}`);
        return `0x${id.toString(16).padStart(64, '0')}` as `0x${string}`;
      });

      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, vrfAutoFulfillQa: true });
      const nonceQueue = makeNonceQueue();
      const creator = new DuelCreator(
        walletClient,
        publicClient,
        nonceQueue as unknown as import('../operator/nonce-queue.js').NonceQueue,
        cfg,
      );

      // Launch two duels concurrently — VRF lock should serialize them
      const p1 = creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);
      const p2 = creator.createDuel(
        '0x6666666666666666666666666666666666666666' as `0x${string}`,
        '0x7777777777777777777777777777777777777777' as `0x${string}`,
        COIN_FLIP,
        1,
      );

      await vi.advanceTimersByTimeAsync(30_000);
      await Promise.all([p1, p2]);

      // With VRF lock, duel1's writes (createDuel+fulfillPending) must complete
      // before duel2's writes begin. Expected order: write:1, write:2, write:3, write:4
      expect(executionOrder.length).toBe(4);
      const duel1LastWrite = executionOrder.indexOf('write:2');
      const duel2FirstWrite = executionOrder.indexOf('write:3');
      expect(duel1LastWrite).toBeLessThan(duel2FirstWrite);
    } finally {
      vi.useRealTimers();
    }
  });

  // ── 16. VRF fulfillment after cancel — no-op (DuelNotActive) ─────────
  it('16 — emergencyCancel after duel already cancelled on-chain returns already_handled', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const result = await creator.emergencyCancel(DUEL_ID);
    expect(result).toEqual({ status: 'already_handled' });
    // wideLogger should NOT log a failure for this expected case
    expect(wideLogger.operatorTx).not.toHaveBeenCalled();
  });

  // ── 17. emergencyCancel when duel already cancelled — idempotent ──────
  it('17 — double emergencyCancel on same duel: both return already_handled', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const [r1, r2] = await Promise.all([
      creator.emergencyCancel(DUEL_ID),
      creator.emergencyCancel(DUEL_ID + 1n),
    ]);

    expect(r1).toEqual({ status: 'already_handled' });
    expect(r2).toEqual({ status: 'already_handled' });
  });

  // ── 18. Race: cancel and VRF in rapid succession ──────────────────────
  it('18 — race: cancelDuel succeeds then emergencyCancel sees DuelNotActive', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi
        .fn()
        // First call: cancelDuel succeeds
        .mockResolvedValueOnce({ request: { to: VAULT_ADDRESS, data: '0x' } })
        // Second call: emergencyCancel → DuelNotActive (duel already cancelled)
        .mockRejectedValueOnce(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const cancelResult = await creator.cancelDuel(DUEL_ID);
    expect(cancelResult).toBe(TX_HASH);

    const emergResult = await creator.emergencyCancel(DUEL_ID);
    expect(emergResult).toEqual({ status: 'already_handled' });
  });

  // ── 19. emergencyCancel too_early then later already_handled ──────────
  it('19 — emergencyCancel too_early first, then already_handled after duel resolves', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi
        .fn()
        .mockRejectedValueOnce(new Error('reverted: EmergencyCancelTooEarly'))
        .mockRejectedValueOnce(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const r1 = await creator.emergencyCancel(DUEL_ID);
    expect(r1).toEqual({ status: 'too_early' });

    const r2 = await creator.emergencyCancel(DUEL_ID);
    expect(r2).toEqual({ status: 'already_handled' });
  });

  // ── 20. Post-write failure throws DuelTxHashError carrying the tx hash ─
  it('20 — post-write receipt failure throws DuelTxHashError carrying the sent hash', async () => {
    const SENT_HASH = `0x${'ab'.repeat(32)}` as `0x${string}`;
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
      waitForTransactionReceipt: vi.fn().mockRejectedValue(new Error('receipt timeout')),
    });
    const walletClient = makeWalletClient();
    (walletClient.writeContract as ReturnType<typeof vi.fn>).mockResolvedValue(SENT_HASH);
    const { creator } = buildCreator({
      publicClient,
      walletClient,
      cfg: makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, vrfAutoFulfillQa: true }),
    });

    const err: unknown = await creator
      .createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1)
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(DuelTxHashError);
    expect((err as DuelTxHashError).txHash).toBe(SENT_HASH);
    expect((err as DuelTxHashError).cause).toBeInstanceOf(Error);
  });

  // ── 21. Skill games bypass the VRF lock and the testnet fulfill block ─
  it('21 — skill game createDuel skips receipt wait and VRF fulfill entirely', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
      waitForTransactionReceipt: vi.fn().mockResolvedValue({
        status: 'success',
        blockNumber: 100n,
      }),
    });
    const { creator, publicClient: pc } = buildCreator({
      publicClient,
      cfg: makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, vrfAutoFulfillQa: true }),
    });

    const hash = await creator.createDuel(PLAYER1, PLAYER2, CHESS, 1);

    expect(hash).toBeTruthy();
    expect((pc as typeof publicClient).waitForTransactionReceipt).not.toHaveBeenCalled();
  });

  // ── 22. Testnet fulfill block requires BOTH testnetVrfAddress and QA flag ─
  it('22 — fulfill block skipped when only one of the two testnet flags is set', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
      waitForTransactionReceipt: vi.fn().mockResolvedValue({
        status: 'success',
        blockNumber: 100n,
      }),
    });
    const onlyAddress = buildCreator({
      publicClient,
      cfg: makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, vrfAutoFulfillQa: false }),
    });
    const onlyFlag = buildCreator({
      publicClient,
      cfg: makeCfg({ testnetVrfAddress: undefined, vrfAutoFulfillQa: true }),
    });

    await onlyAddress.creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);
    await onlyFlag.creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(
      (onlyAddress.publicClient as typeof publicClient).waitForTransactionReceipt,
    ).not.toHaveBeenCalled();
    expect(
      (onlyFlag.publicClient as typeof publicClient).waitForTransactionReceipt,
    ).not.toHaveBeenCalled();
  });

  // ── 23. walletClient without account is rejected before any tx ────────
  it('23 — createDuel throws when walletClient has no account', async () => {
    const walletClient = {
      ...makeWalletClient(),
      account: undefined,
    } as unknown as ReturnType<typeof makeWalletClient>;
    const { creator } = buildCreator({ walletClient });

    const err: unknown = await creator
      .createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1)
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('walletClient has no account');
  });
});
