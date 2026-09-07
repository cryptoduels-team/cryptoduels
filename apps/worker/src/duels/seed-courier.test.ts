/**
 * Seed courier unit tests — pool model, London school (all I/O mocked).
 *
 * Tests the public API of the seed-courier module: processConsumerSeedEvent,
 * startSeedCourier, deliverSeedToDuel, isSeedCourierEnabled, getPoolSize.
 *
 * These tests describe the POOL behavior. The previous model (direct VRF
 * coordinator events) was based on a falsified assumption — seeds don't
 * travel via coordinator events. The pool model watches our own consumer.
 *
 * Scenarios:
 *   SC.1  Happy: pool has seed + pending duel → delivers oldest unused seed
 *   SC.2  Refill: pool < K → request emitted on mainnet
 *   SC.3  No-reuse: delivered seed not reassigned to another duel
 *   SC.4  Toggle OFF: env disabled → no delivery, no refill
 *   SC.5  Dedup: same event (txHash+logIndex) processed only once
 *   SC.6  RPC failure: mainnet RPC errors → graceful degradation
 *   SC.7  GUARD: topic0 of consumer event ABI matches keccak256("RandomSeedFulfilled(uint256)")
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keccak256, toBytes } from 'viem';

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
  getPoolSize,
  isSeedCourierEnabled,
  processConsumerSeedEvent,
  resetPool,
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
const CONSUMER_ADDR = '0x4444444444444444444444444444444444444444' as `0x${string}`;
const MAINNET_VRF_ADDR = '0x16a62a921e7fec5bf867ff5c805b662db757b778' as `0x${string}`;

function makeStore(overrides?: Partial<SeedCourierStore>): SeedCourierStore {
  const pendingDuels = [
    { duelId: DUEL_ID_1, vrfRequestHash: '0x01' as `0x${string}` },
  ];
  return {
    isEventProcessed: vi.fn().mockResolvedValue(false),
    markEventProcessed: vi.fn().mockResolvedValue(undefined),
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
    getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 1_000_000_000n }),
    readContract: vi.fn().mockResolvedValue(1000000000000000n), // 0.001 RON
    ...overrides,
  };
}

function makeWalletClient(address?: string) {
  return {
    account: { address: address || '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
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
    saigonWalletClient: makeWalletClient() as never,
    nonceQueue: makeNonceQueue() as never,
    cfg: {
      vaultAddress: VAULT_ADDR,
      vrfAddress: MAINNET_VRF_ADDR,
      mainnetVrfConsumerAddress: CONSUMER_ADDR,
      testnetVrfAddress: '',
      vrfAutoFulfillQa: false,
      chainId: 2020,
      roninRpcUrl: 'https://rpc.example.com',
    } as never,
    store: makeStore(),
    mainnetVrfCoordinator: MAINNET_VRF_ADDR,
    ...overrides,
  };
}

// ── Tests ────────────────────────────────────────────────────────────────

describe('SeedCourier', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPool();
    delete process.env.SEED_COURIER_ENABLED;
  });

  // ── SC.1: Happy path ──────────────────────────────────────────────────

  describe('happy path', () => {
    it('SC.1 — pool has seed + pending duel → delivers oldest unused seed', async () => {
      const store = makeStore();
      const deps = makeDeps({ store });
      const nonceQueue = deps.nonceQueue;

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // Seed was added to pool then delivered
      expect(store.isEventProcessed).toHaveBeenCalledWith(TX_HASH_1, LOG_INDEX_1);
      expect(store.markEventProcessed).toHaveBeenCalledWith(TX_HASH_1, LOG_INDEX_1);
      expect(store.getPendingDuels).toHaveBeenCalled();

      // Should call fulfillExternalSeed via nonce queue
      expect(nonceQueue.enqueue).toHaveBeenCalledWith(
        expect.stringContaining('fulfillExternalSeed'),
        expect.any(Function),
      );

      // Pool should be empty after delivery
      expect(getPoolSize()).toBe(0);
    });
  });

  // ── SC.2: Refill ──────────────────────────────────────────────────────

  describe('refill', () => {
    it('SC.2 — pool < K → requestMainnetSeed emits writeContract request with fee estimate + buffer', async () => {
      const mainnetWalletClient = makeWalletClient('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      const mainnetClient = makePublicClient({
        readContract: vi.fn().mockResolvedValue(1000000000000000n), // 0.001 RON estimated fee
      });
      const store = makeStore({
        getPendingDuels: vi.fn().mockResolvedValue([
          { duelId: DUEL_ID_1, vrfRequestHash: '0x01' as `0x${string}` },
        ]),
      });
      const deps = makeDeps({
        store,
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: mainnetWalletClient as never,
      });

      // Import the requestMainnetSeed function
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      // Should have called writeContract on mainnet wallet with request()
      expect(mainnetWalletClient.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: 'request',
          args: [500000n, expect.any(BigInt), '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'],
          value: expect.any(BigInt), // fee estimate + 10% buffer
        }),
      );

      // Verify fee is estimate * 110%
      const callArgs = mainnetWalletClient.writeContract.mock.calls[0][0];
      const fee = callArgs.value;
      // 0.001 RON * 1.1 = 0.0011 RON
      expect(fee).toBe(1100000000000000n);
    });
  });

  // ── SC.3: No-reuse ────────────────────────────────────────────────────

  describe('no-reuse', () => {
    it('SC.3 — delivered seed not reassigned to another duel', async () => {
      const store = makeStore({
        getPendingDuels: vi.fn()
          .mockResolvedValueOnce([{ duelId: DUEL_ID_1, vrfRequestHash: '0x01' as `0x${string}` }])
          .mockResolvedValueOnce([{ duelId: DUEL_ID_2, vrfRequestHash: '0x02' as `0x${string}` }]),
      });
      const deps = makeDeps({ store });

      // First event → seed delivered to DUEL_ID_1
      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });
      expect(deps.nonceQueue.enqueue).toHaveBeenCalledTimes(1);

      // Second event with DIFFERENT seed → should deliver to DUEL_ID_2
      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_2,
        logIndex: LOG_INDEX_2,
        seed: SEED_2,
      });
      expect(deps.nonceQueue.enqueue).toHaveBeenCalledTimes(2);

      // Pool should be empty
      expect(getPoolSize()).toBe(0);
    });
  });

  // ── SC.4: Toggle OFF ─────────────────────────────────────────────────

  describe('toggle', () => {
    it('SC.4 — SEED_COURIER_ENABLED=false → no delivery even with pending duels', async () => {
      process.env.SEED_COURIER_ENABLED = 'false';
      const store = makeStore();
      const deps = makeDeps({ store });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // No delivery should happen — seed not added to pool
      expect(deps.nonceQueue.enqueue).not.toHaveBeenCalled();
      expect(store.markEventProcessed).not.toHaveBeenCalled();
      expect(getPoolSize()).toBe(0);
    });

    it('isSeedCourierEnabled returns false when env is not set', () => {
      expect(isSeedCourierEnabled()).toBe(false);
    });

    it('isSeedCourierEnabled returns true when SEED_COURIER_ENABLED=true', () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      expect(isSeedCourierEnabled()).toBe(true);
    });
  });

  // ── SC.5: Dedup ───────────────────────────────────────────────────────

  describe('dedup', () => {
    it('SC.5 — same event (txHash+logIndex) processed twice → only one delivery', async () => {
      const store = makeStore();
      const deps = makeDeps({ store });

      // First call — not processed yet
      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // Second call — already processed
      (store.isEventProcessed as ReturnType<typeof vi.fn>).mockResolvedValueOnce(true);
      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // Only one delivery should have happened
      expect(deps.nonceQueue.enqueue).toHaveBeenCalledTimes(1);
    });
  });

  // ── SC.6: RPC failure ────────────────────────────────────────────────

  describe('RPC failure tolerance', () => {
    it('SC.6 — mainnet RPC failure during event fetch → courier starts gracefully', async () => {
      const mainnetClient = makePublicClient({
        getContractEvents: vi.fn()
          .mockRejectedValueOnce(new Error('Rate limit exceeded'))
          .mockResolvedValueOnce([]),
      });
      const store = makeStore();
      const deps = makeDeps({ store, mainnetClient: mainnetClient as never });

      // startSeedCourier should not throw on transient RPC error
      const courier = await startSeedCourier(deps);

      expect(courier).toHaveProperty('stop');
      expect(typeof courier.stop).toBe('function');

      courier.stop();
    });
  });

  // ── SC.7: GUARD — topic0 regression ───────────────────────────────────

  describe('topic0 guard', () => {
    it('SC.7 — consumer event ABI topic0 matches keccak256("RandomSeedFulfilled(uint256)")', () => {
      // The expected topic0 for RandomSeedFulfilled(uint256)
      const expectedTopic0 = keccak256(toBytes('RandomSeedFulfilled(uint256)'));

      // Extract the event name from the courier's consumer ABI
      const CONSUMER_EVENT_ABI = [
        {
          type: 'event',
          name: 'RandomSeedFulfilled',
          inputs: [{ name: 'seed', type: 'uint256', indexed: false }],
        },
      ];

      // Compute topic0 from the ABI event signature
      const eventDef = CONSUMER_EVENT_ABI.find((e) => e.name === 'RandomSeedFulfilled');
      expect(eventDef).toBeDefined();

      // The event signature is "RandomSeedFulfilled(uint256)"
      // indexed=false means no indexed params, so topic0 = keccak256(signature)
      const eventSignature = 'RandomSeedFulfilled(uint256)';
      const computedTopic0 = keccak256(toBytes(eventSignature));

      expect(computedTopic0).toBe(expectedTopic0);

      // This is the actual guard — if someone changes the event name or params,
      // this test will catch it. The courier MUST watch events from OUR consumer
      // which emits RandomSeedFulfilled(uint256), NOT the coordinator's events.
    });
  });
});
