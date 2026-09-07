/**
 * Seed courier unit tests — London school (all I/O mocked).
 *
 * Tests the public API of the seed-courier module: startSeedCourier,
 * processMainnetVrfEvent, deliverSeedToDuel, isSeedCourierEnabled.
 *
 * These tests describe the DESIRED behavior. They MUST FAIL against
 * the current stub (NotImplementedError). They MUST COMPILE.
 *
 * Scenarios:
 *   SC.1  Happy path: pending duel + mainnet seed → deliverSeedToDuel called
 *   SC.2  Dedup: same event twice → only one delivery
 *   SC.3  Seed reuse guard: same seed not assigned to two duels
 *   SC.4  Toggle OFF: env disabled → no delivery
 *   SC.5  Multi-pending: 2 duels → 2 distinct seeds
 *   SC.6  Courier tolerates RPC failure (retry/backoff or degradation)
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

import { logger } from '../logger.js';
import {
  deliverSeedToDuel,
  isSeedCourierEnabled,
  processMainnetVrfEvent,
  startSeedCourier,
  type SeedCourierDeps,
  type SeedCourierStore,
} from './seed-courier.js';

// ── Test helpers ─────────────────────────────────────────────────────────

const DUEL_ID_1 = 1n;
const DUEL_ID_2 = 2n;
const SEED_1 = 11111n;
const SEED_2 = 22222n;
const TX_HASH_1 = '0xaaaa' as `0x${string}`;
const TX_HASH_2 = '0xbbbb' as `0x${string}`;
const LOG_INDEX_1 = 0;
const LOG_INDEX_2 = 1;
const VAULT_ADDR = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const MAINNET_VRF_ADDR = '0x16a62a921e7fec5bf867ff5c805b662db757b778' as `0x${string}`;

function makeStore(overrides?: Partial<SeedCourierStore>) {
  const pendingDuels = [
    { duelId: DUEL_ID_1, vrfRequestHash: '0x01' as `0x${string}` },
  ];
  return {
    isEventProcessed: vi.fn().mockResolvedValue(false),
    markEventProcessed: vi.fn().mockResolvedValue(undefined),
    isSeedUsed: vi.fn().mockResolvedValue(false),
    markSeedUsed: vi.fn().mockResolvedValue(undefined),
    getPendingDuels: vi.fn().mockImplementation(() => Promise.resolve([...pendingDuels])),
    removePendingDuel: vi.fn().mockImplementation((duelId: bigint) => {
      const idx = pendingDuels.findIndex((d) => d.duelId === duelId);
      if (idx >= 0) pendingDuels.splice(idx, 1);
      return Promise.resolve();
    }),
    ...overrides,
  };
}

function makePublicClient(overrides?: Record<string, unknown>) {
  return {
    watchContractEvent: vi.fn().mockReturnValue(() => {}),
    getBlockNumber: vi.fn().mockResolvedValue(100n),
    getContractEvents: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

function makeWalletClient() {
  return {
    account: { address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
    writeContract: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
  };
}

function makeNonceQueue() {
  return {
    enqueue: vi.fn(async (_key: string, fn: (nonce: number) => Promise<unknown>) => fn(42)),
  };
}

function makeDeps(overrides?: Partial<SeedCourierDeps>): SeedCourierDeps {
  return {
    mainnetClient: makePublicClient() as never,
    walletClient: makeWalletClient() as never,
    nonceQueue: makeNonceQueue() as never,
    cfg: {
      vaultAddress: VAULT_ADDR,
      vrfAddress: MAINNET_VRF_ADDR,
      testnetVrfAddress: '',
      vrfAutoFulfillQa: false,
      chainId: 2020,
      roninRpcUrl: 'https://rpc.example.com',
    } as never,
    store: makeStore(),
    ...overrides,
  };
}

// ── Tests ────────────────────────────────────────────────────────────────

describe('SeedCourier', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.SEED_COURIER_ENABLED;
  });

  // ── SC.1: Happy path ──────────────────────────────────────────────────

  describe('happy path', () => {
    it('SC.1 — pending duel + new mainnet seed → deliverSeedToDuel called with (duelId, seed)', async () => {
      const store = makeStore();
      const deps = makeDeps({ store });
      const nonceQueue = deps.nonceQueue;

      await processMainnetVrfEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // Should check event not already processed
      expect(store.isEventProcessed).toHaveBeenCalledWith(TX_HASH_1, LOG_INDEX_1);

      // Should check seed not already used
      expect(store.isSeedUsed).toHaveBeenCalledWith(SEED_1);

      // Should get pending duels
      expect(store.getPendingDuels).toHaveBeenCalled();

      // Should call fulfillExternalSeed via nonce queue
      expect(nonceQueue.enqueue).toHaveBeenCalledWith(
        expect.stringContaining('fulfillExternalSeed'),
        expect.any(Function),
      );

      // Should mark event as processed
      expect(store.markEventProcessed).toHaveBeenCalledWith(TX_HASH_1, LOG_INDEX_1);

      // Should mark seed as used for the duel
      expect(store.markSeedUsed).toHaveBeenCalledWith(SEED_1, DUEL_ID_1);
    });
  });

  // ── SC.2: Dedup ───────────────────────────────────────────────────────

  describe('deduplication', () => {
    it('SC.2 — same event (txHash+logIndex) processed twice → only one delivery', async () => {
      const store = makeStore();
      const deps = makeDeps({ store });

      // First call — not processed yet
      await processMainnetVrfEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // Second call — already processed
      (store.isEventProcessed as ReturnType<typeof vi.fn>).mockResolvedValueOnce(true);
      await processMainnetVrfEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // Only one delivery should have happened
      expect(deps.nonceQueue.enqueue).toHaveBeenCalledTimes(1);
    });
  });

  // ── SC.3: Seed reuse guard ────────────────────────────────────────────

  describe('seed reuse guard', () => {
    it('SC.3 — same mainnet seed not reassigned to a second pending duel', async () => {
      const store = makeStore({
        getPendingDuels: vi.fn().mockResolvedValue([
          { duelId: DUEL_ID_1, vrfRequestHash: '0x01' as `0x${string}` },
          { duelId: DUEL_ID_2, vrfRequestHash: '0x02' as `0x${string}` },
        ]),
        isSeedUsed: vi.fn().mockResolvedValue(false),
      });
      const deps = makeDeps({ store });

      // First event with SEED_1 → assigns to DUEL_ID_1
      await processMainnetVrfEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });
      expect(store.markSeedUsed).toHaveBeenCalledWith(SEED_1, DUEL_ID_1);

      // Second event with SAME SEED_1 → should NOT assign to DUEL_ID_2
      (store.isEventProcessed as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
      (store.isSeedUsed as ReturnType<typeof vi.fn>).mockResolvedValueOnce(true); // seed already used
      await processMainnetVrfEvent(deps, {
        txHash: TX_HASH_2,
        logIndex: LOG_INDEX_2,
        seed: SEED_1, // same seed
      });

      // Only one delivery total (seed reuse blocked)
      expect(deps.nonceQueue.enqueue).toHaveBeenCalledTimes(1);
    });
  });

  // ── SC.4: Toggle OFF ─────────────────────────────────────────────────

  describe('toggle', () => {
    it('SC.4 — SEED_COURIER_ENABLED=false → no delivery even with pending duels', async () => {
      process.env.SEED_COURIER_ENABLED = 'false';
      const store = makeStore();
      const deps = makeDeps({ store });

      await processMainnetVrfEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // No delivery should happen
      expect(deps.nonceQueue.enqueue).not.toHaveBeenCalled();
      expect(store.markEventProcessed).not.toHaveBeenCalled();
    });

    it('isSeedCourierEnabled returns false when env is not set', () => {
      expect(isSeedCourierEnabled()).toBe(false);
    });

    it('isSeedCourierEnabled returns true when SEED_COURIER_ENABLED=true', () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      expect(isSeedCourierEnabled()).toBe(true);
    });
  });

  // ── SC.5: Multi-pending ──────────────────────────────────────────────

  describe('multi-pending', () => {
    it('SC.5 — two pending duels → two distinct seeds delivered (no reuse)', async () => {
      const multiPending = [
        { duelId: DUEL_ID_1, vrfRequestHash: '0x01' as `0x${string}` },
        { duelId: DUEL_ID_2, vrfRequestHash: '0x02' as `0x${string}` },
      ];
      const store = makeStore({
        getPendingDuels: vi.fn().mockImplementation(() => Promise.resolve([...multiPending])),
        removePendingDuel: vi.fn().mockImplementation((duelId: bigint) => {
          const idx = multiPending.findIndex((d) => d.duelId === duelId);
          if (idx >= 0) multiPending.splice(idx, 1);
          return Promise.resolve();
        }),
      });
      const deps = makeDeps({ store });

      // First event → SEED_1 → DUEL_ID_1
      await processMainnetVrfEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // Second event → SEED_2 → DUEL_ID_2
      await processMainnetVrfEvent(deps, {
        txHash: TX_HASH_2,
        logIndex: LOG_INDEX_2,
        seed: SEED_2,
      });

      // Both deliveries happened with distinct seeds
      expect(deps.nonceQueue.enqueue).toHaveBeenCalledTimes(2);
      expect(store.markSeedUsed).toHaveBeenCalledWith(SEED_1, DUEL_ID_1);
      expect(store.markSeedUsed).toHaveBeenCalledWith(SEED_2, DUEL_ID_2);
    });
  });

  // ── SC.6: RPC failure tolerance ──────────────────────────────────────

  describe('RPC failure tolerance', () => {
    it('SC.6 — mainnet RPC failure during event fetch → courier retries or degrades gracefully', async () => {
      const mainnetClient = makePublicClient({
        getContractEvents: vi.fn()
          .mockRejectedValueOnce(new Error('Rate limit exceeded'))
          .mockResolvedValueOnce([]),
      });
      const store = makeStore();
      const deps = makeDeps({ store, mainnetClient: mainnetClient as never });

      // startSeedCourier should not throw on transient RPC error
      const courier = await startSeedCourier(deps);

      // Verify courier started (didn't throw)
      expect(courier).toHaveProperty('stop');
      expect(typeof courier.stop).toBe('function');

      courier.stop();
    });
  });
});
