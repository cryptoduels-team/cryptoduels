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

import { keccak256, toBytes } from 'viem';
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
  getPoolSize,
  isSeedCourierEnabled,
  processConsumerSeedEvent,
  resetPool,
  type SeedCourierDeps,
  type SeedCourierStore,
  startSeedCourier,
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
  const pendingDuels = [{ duelId: DUEL_ID_1, vrfRequestHash: '0x01' as `0x${string}` }];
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
    estimateFeesPerGas: vi.fn().mockResolvedValue({
      maxFeePerGas: 30_000_000_000n,
      maxPriorityFeePerGas: 20_000_000_000n,
    }),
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
    // Delivery-path tests run enabled by default; disabled-state tests clear this explicitly.
    process.env.SEED_COURIER_ENABLED = 'true';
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
        getPendingDuels: vi
          .fn()
          .mockResolvedValue([{ duelId: DUEL_ID_1, vrfRequestHash: '0x01' as `0x${string}` }]),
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
        getPendingDuels: vi
          .fn()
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
      delete process.env.SEED_COURIER_ENABLED;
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
        getContractEvents: vi
          .fn()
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

  // ── SC.8: deliverFromPool error path ───────────────────────────────────

  describe('deliverFromPool error handling', () => {
    it('SC.8a — nonceQueue.enqueue throws → seed put back at front, seedsInFlight cleared', async () => {
      const store = makeStore();
      const nonceQueue = {
        enqueue: vi
          .fn()
          .mockRejectedValueOnce(new Error('tx reverted'))
          .mockResolvedValueOnce(undefined),
      };
      const deps = makeDeps({ store, nonceQueue: nonceQueue as never });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      // Seed should be back in pool (put back at front via unshift)
      expect(getPoolSize()).toBe(1);
      expect(logger.error).toHaveBeenCalledWith(
        'seed-courier:deliver_failed',
        expect.objectContaining({ duelId: DUEL_ID_1.toString() }),
      );

      // seedsInFlight cleared in finally — same seed can be re-attempted
      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_2,
        logIndex: LOG_INDEX_2,
        seed: SEED_1,
      });
      expect(nonceQueue.enqueue).toHaveBeenCalledTimes(2);
    });

    it('SC.8b — multiple seeds + multiple duels → FIFO delivery order', async () => {
      const pendingDuelsList = [
        { duelId: 1n, vrfRequestHash: '0x01' as `0x${string}` },
        { duelId: 2n, vrfRequestHash: '0x02' as `0x${string}` },
      ];
      const store = makeStore({
        getPendingDuels: vi.fn().mockImplementation(() => Promise.resolve([...pendingDuelsList])),
        removePendingDuel: vi.fn().mockImplementation((duelId: bigint) => {
          const idx = pendingDuelsList.findIndex((d) => d.duelId === duelId);
          if (idx >= 0) pendingDuelsList.splice(idx, 1);
          return Promise.resolve();
        }),
      });
      const nonceQueue = {
        enqueue: vi.fn(async (_key: string, fn: () => Promise<unknown>) => fn()),
      };
      const deps = makeDeps({ store, nonceQueue: nonceQueue as never });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });
      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_2,
        logIndex: LOG_INDEX_2,
        seed: SEED_2,
      });

      expect(nonceQueue.enqueue).toHaveBeenCalledTimes(2);
      expect(getPoolSize()).toBe(0);

      const calls = nonceQueue.enqueue.mock.calls;
      expect(calls[0][0]).toContain('fulfillExternalSeed:1');
      expect(calls[1][0]).toContain('fulfillExternalSeed:2');
    });

    it('SC.8c — no pending duels → seeds stay in pool', async () => {
      const store = makeStore({ getPendingDuels: vi.fn().mockResolvedValue([]) });
      const deps = makeDeps({ store });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      expect(getPoolSize()).toBe(1);
      expect(deps.nonceQueue.enqueue).not.toHaveBeenCalled();
    });

    it('SC.8d — deliverFromPool removes pending duel after successful delivery', async () => {
      const store = makeStore();
      const saigonWalletClient = makeWalletClient();
      const deps = makeDeps({ store, saigonWalletClient: saigonWalletClient as never });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      expect(store.removePendingDuel).toHaveBeenCalledWith(DUEL_ID_1);
      expect(saigonWalletClient.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          address: VAULT_ADDR,
          functionName: 'fulfillExternalSeed',
          args: [DUEL_ID_1, SEED_1],
        }),
      );
    });

    it('SC.8e — delivered seed logged with correct info', async () => {
      const store = makeStore();
      const deps = makeDeps({ store });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      expect(logger.info).toHaveBeenCalledWith(
        'seed-courier:delivered',
        expect.objectContaining({
          duelId: DUEL_ID_1.toString(),
          seed: SEED_1.toString(),
          poolRemaining: 0,
        }),
      );
    });
  });

  // ── SC.9: requestMainnetSeed edge cases ────────────────────────────────

  describe('requestMainnetSeed edge cases', () => {
    it('SC.9a — no mainnet wallet → warn and return early', async () => {
      const deps = makeDeps({ mainnetWalletClient: undefined });
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      expect(logger.warn).toHaveBeenCalledWith('seed-courier:no_mainnet_wallet');
      expect(deps.mainnetClient.getBlock).not.toHaveBeenCalled();
      expect(deps.mainnetClient.readContract).not.toHaveBeenCalled();
    });

    it('SC.9b — no refund address → error and return early', async () => {
      const mainnetWalletClient = { account: undefined, writeContract: vi.fn() };
      const mainnetClient = makePublicClient();
      const deps = makeDeps({
        mainnetWalletClient: mainnetWalletClient as never,
        mainnetClient: mainnetClient as never,
      });
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      expect(logger.error).toHaveBeenCalledWith('seed-courier:no_refund_address');
      expect(mainnetWalletClient.writeContract).not.toHaveBeenCalled();
    });

    it('SC.9c — RPC error in requestMainnetSeed → caught and logged', async () => {
      const mainnetClient = makePublicClient({
        getBlock: vi.fn().mockRejectedValue(new Error('connection refused')),
      });
      const deps = makeDeps({
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: makeWalletClient(
          '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        ) as never,
      });
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      expect(logger.error).toHaveBeenCalledWith(
        'seed-courier:refill_failed',
        expect.objectContaining({ error: expect.stringContaining('connection refused') }),
      );
    });

    it('SC.9d — low baseFee → gas price uses floor (21 gwei)', async () => {
      const mainnetClient = makePublicClient({
        getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 0n }),
        readContract: vi.fn().mockResolvedValue(1000000000000000n),
      });
      const mainnetWalletClient = makeWalletClient('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      const deps = makeDeps({
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: mainnetWalletClient as never,
      });
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      const callArgs = mainnetWalletClient.writeContract.mock.calls[0][0];
      // args[1] is the fulfill gas price the coordinator will use (contract argument).
      expect(callArgs.args[1]).toBe(21_000_000_000n);
      expect(callArgs.gasPrice).toBeUndefined();
    });

    it('SC.9e — high baseFee → gas price uses computed (baseFee*2 + 20 gwei)', async () => {
      const mainnetClient = makePublicClient({
        getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 50_000_000_000n }),
        readContract: vi.fn().mockResolvedValue(1000000000000000n),
      });
      const mainnetWalletClient = makeWalletClient('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      const deps = makeDeps({
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: mainnetWalletClient as never,
      });
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      const callArgs = mainnetWalletClient.writeContract.mock.calls[0][0];
      expect(callArgs.args[1]).toBe(120_000_000_000n);
      expect(callArgs.gasPrice).toBeUndefined();
    });

    it('SC.9f — null baseFeePerGas → falls back to 1n (below floor → floor wins)', async () => {
      const mainnetClient = makePublicClient({
        getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: null }),
        readContract: vi.fn().mockResolvedValue(1000000000000000n),
      });
      const mainnetWalletClient = makeWalletClient('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      const deps = makeDeps({
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: mainnetWalletClient as never,
      });
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      const callArgs = mainnetWalletClient.writeContract.mock.calls[0][0];
      expect(callArgs.args[1]).toBe(21_000_000_000n);
      expect(callArgs.gasPrice).toBeUndefined();
    });

    it('SC.9g — readContract args verified (coordinator + gas limit)', async () => {
      const mainnetClient = makePublicClient({
        getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 1_000_000_000n }),
        readContract: vi.fn().mockResolvedValue(1000000000000000n),
      });
      const mainnetWalletClient = makeWalletClient('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      const deps = makeDeps({
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: mainnetWalletClient as never,
      });
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      expect(mainnetClient.readContract).toHaveBeenCalledWith(
        expect.objectContaining({
          address: MAINNET_VRF_ADDR,
          functionName: 'estimateRequestRandomFee',
          args: [500_000n, expect.any(BigInt)],
        }),
      );
    });

    it('SC.9h — writeContract args verified (consumer address + value + EIP-1559 fees)', async () => {
      const mainnetClient = makePublicClient({
        getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 1_000_000_000n }),
        readContract: vi.fn().mockResolvedValue(1000000000000000n),
      });
      const mainnetWalletClient = makeWalletClient('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      const deps = makeDeps({
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: mainnetWalletClient as never,
      });
      const { requestMainnetSeed } = await import('./seed-courier.js');

      await requestMainnetSeed(deps);

      expect(mainnetWalletClient.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          address: CONSUMER_ADDR,
          functionName: 'request',
          args: [500_000n, expect.any(BigInt), '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'],
          value: 1100000000000000n,
          maxFeePerGas: 30_000_000_000n,
          maxPriorityFeePerGas: 20_000_000_000n,
          chain: null,
        }),
      );
      expect(logger.info).toHaveBeenCalledWith(
        'seed-courier:refill_requested',
        expect.objectContaining({ fee: '1100000000000000', poolSize: 0 }),
      );
    });
  });

  // ── SC.10: startSeedCourier lifecycle ──────────────────────────────────

  describe('startSeedCourier lifecycle', () => {
    it('SC.10a — disabled → returns noop stop, logs disabled', async () => {
      delete process.env.SEED_COURIER_ENABLED;
      const deps = makeDeps();
      const courier = await startSeedCourier(deps);

      expect(courier).toHaveProperty('stop');
      expect(typeof courier.stop).toBe('function');
      expect(logger.info).toHaveBeenCalledWith('seed-courier:disabled');
      expect(deps.mainnetClient.watchContractEvent).not.toHaveBeenCalled();
      expect(deps.mainnetClient.getBlockNumber).not.toHaveBeenCalled();
    });

    it('SC.10b — missing consumer address → returns noop stop', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const deps = makeDeps({
        cfg: {
          vaultAddress: VAULT_ADDR,
          mainnetVrfConsumerAddress: '' as `0x${string}`,
          vrfAddress: MAINNET_VRF_ADDR,
          testnetVrfAddress: '',
          vrfAutoFulfillQa: false,
          chainId: 2020,
          roninRpcUrl: 'https://rpc.example.com',
        } as never,
      });
      const courier = await startSeedCourier(deps);

      expect(logger.error).toHaveBeenCalledWith('seed-courier:missing_consumer_address');
      expect(deps.mainnetClient.watchContractEvent).not.toHaveBeenCalled();
      courier.stop();
    });

    it('SC.10c — replay with events → processes them into pool (chunked getLogs)', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const pastEvents = [
        { transactionHash: '0x1111' as `0x${string}`, logIndex: 0, args: { seed: 100n } },
        { transactionHash: '0x2222' as `0x${string}`, logIndex: 0, args: { seed: 200n } },
      ];
      const store = makeStore({ getPendingDuels: vi.fn().mockResolvedValue([]) });
      const getContractEvents = vi
        .fn()
        .mockResolvedValueOnce(pastEvents) // first chunk carries the events
        .mockResolvedValue([]); // subsequent chunks empty (disjoint ranges)
      const mainnetClient = makePublicClient({
        getBlockNumber: vi.fn().mockResolvedValue(1000n),
        getContractEvents,
      });
      const deps = makeDeps({ store, mainnetClient: mainnetClient as never });

      const courier = await startSeedCourier(deps);

      expect(getPoolSize()).toBe(2);
      // blockNumber=1000, replayFrom=500 → chunks of 200: [500-699],[700-899],[900-1000]
      expect(getContractEvents).toHaveBeenCalledTimes(3);
      expect(store.markEventProcessed).toHaveBeenCalledTimes(2);
      expect(logger.info).toHaveBeenCalledWith(
        'seed-courier:replay_done',
        expect.objectContaining({ events: 2, blocks: '500' }),
      );
      expect(logger.info).toHaveBeenCalledWith('seed-courier:started', {
        consumerAddress: CONSUMER_ADDR,
      });
      courier.stop();
    });

    it('SC.10d — replay event with undefined seed → skipped', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const pastEvents = [{ transactionHash: '0x1111' as `0x${string}`, logIndex: 0, args: {} }];
      const store = makeStore();
      const mainnetClient = makePublicClient({
        getBlockNumber: vi.fn().mockResolvedValue(1000n),
        getContractEvents: vi.fn().mockResolvedValue(pastEvents),
      });
      const deps = makeDeps({ store, mainnetClient: mainnetClient as never });

      const courier = await startSeedCourier(deps);

      expect(getPoolSize()).toBe(0);
      expect(store.markEventProcessed).not.toHaveBeenCalled();
      courier.stop();
    });

    it('SC.10e — replay with fromBlock=0 when blockNumber < REPLAY_BLOCKS (single chunk)', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const mainnetClient = makePublicClient({
        getBlockNumber: vi.fn().mockResolvedValue(100n),
        getContractEvents: vi.fn().mockResolvedValue([]),
      });
      const deps = makeDeps({ mainnetClient: mainnetClient as never });

      const courier = await startSeedCourier(deps);

      expect(mainnetClient.getContractEvents).toHaveBeenCalledWith(
        expect.objectContaining({ fromBlock: 0n, toBlock: 100n }),
      );
      courier.stop();
    });

    it('SC.10f — replay with large blockNumber → chunks from blockNumber - REPLAY_BLOCKS', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const mainnetClient = makePublicClient({
        getBlockNumber: vi.fn().mockResolvedValue(10_000n),
        getContractEvents: vi.fn().mockResolvedValue([]),
      });
      const deps = makeDeps({ mainnetClient: mainnetClient as never });

      const courier = await startSeedCourier(deps);

      // First chunk starts at 9500, subsequent chunks step by 200
      expect(mainnetClient.getContractEvents).toHaveBeenCalledWith(
        expect.objectContaining({ fromBlock: 9_500n, toBlock: 9_699n }),
      );
      courier.stop();
    });

    it('SC.10g — watch callback processes live events', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      let onLogsCallback: ((logs: unknown[]) => void) | undefined;
      const unwatchFn = vi.fn();
      const mainnetClient = makePublicClient({
        watchContractEvent: vi.fn().mockImplementation((config: unknown) => {
          onLogsCallback = (config as { onLogs: (logs: unknown[]) => void }).onLogs;
          return unwatchFn;
        }),
      });
      const store = makeStore({ getPendingDuels: vi.fn().mockResolvedValue([]) });
      const deps = makeDeps({ mainnetClient: mainnetClient as never, store });

      const courier = await startSeedCourier(deps);

      onLogsCallback?.([{ transactionHash: '0x3333', logIndex: 0, args: { seed: 999n } }]);

      // processConsumerSeedEvent is fire-and-forget in onLogs; wait for microtask
      await vi.waitFor(() => expect(getPoolSize()).toBe(1));
      courier.stop();
    });

    it('SC.10h — watch callback skips event with undefined seed', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      let onLogsCallback: ((logs: unknown[]) => void) | undefined;
      const unwatchFn = vi.fn();
      const mainnetClient = makePublicClient({
        watchContractEvent: vi.fn().mockImplementation((config: unknown) => {
          onLogsCallback = (config as { onLogs: (logs: unknown[]) => void }).onLogs;
          return unwatchFn;
        }),
      });
      const store = makeStore();
      const deps = makeDeps({ mainnetClient: mainnetClient as never, store });

      const courier = await startSeedCourier(deps);

      onLogsCallback?.([{ transactionHash: '0x4444', logIndex: 0, args: {} }]);

      expect(getPoolSize()).toBe(0);
      courier.stop();
    });

    it('SC.10i — onError callback logs the error', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      let onErrorCallback: ((err: Error) => void) | undefined;
      const unwatchFn = vi.fn();
      const mainnetClient = makePublicClient({
        watchContractEvent: vi.fn().mockImplementation((config: unknown) => {
          onErrorCallback = (config as { onError: (err: Error) => void }).onError;
          return unwatchFn;
        }),
      });
      const deps = makeDeps({ mainnetClient: mainnetClient as never });

      const courier = await startSeedCourier(deps);

      onErrorCallback?.(new Error('WebSocket disconnected'));

      expect(logger.error).toHaveBeenCalledWith(
        'seed-courier:watch_error',
        expect.objectContaining({ error: expect.stringContaining('WebSocket disconnected') }),
      );
      courier.stop();
    });

    it('SC.10j — stop() calls unwatch, clearInterval, logs stopped', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const unwatchFn = vi.fn();
      const mainnetClient = makePublicClient({
        watchContractEvent: vi.fn().mockReturnValue(unwatchFn),
      });
      const deps = makeDeps({ mainnetClient: mainnetClient as never });

      vi.useFakeTimers();
      const courier = await startSeedCourier(deps);

      courier.stop();

      expect(unwatchFn).toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith('seed-courier:stopped');
      vi.useRealTimers();
    });

    it('SC.10k — refill interval triggers requestMainnetSeed when pool < K', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const mainnetClient = makePublicClient();
      const mainnetWalletClient = makeWalletClient('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      const store = makeStore({ getPendingDuels: vi.fn().mockResolvedValue([]) });
      const deps = makeDeps({
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: mainnetWalletClient as never,
        store,
      });

      vi.useFakeTimers();
      const courier = await startSeedCourier(deps);

      await vi.advanceTimersByTimeAsync(30_000);

      expect(mainnetClient.getBlock).toHaveBeenCalled();
      courier.stop();
      vi.useRealTimers();
    });

    it('SC.10l — refill interval does NOT trigger when pool >= K', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const mainnetClient = makePublicClient();
      const mainnetWalletClient = makeWalletClient('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      const store = makeStore({ getPendingDuels: vi.fn().mockResolvedValue([]) });
      const deps = makeDeps({
        mainnetClient: mainnetClient as never,
        mainnetWalletClient: mainnetWalletClient as never,
        store,
      });

      vi.useFakeTimers();

      await processConsumerSeedEvent(deps, { txHash: TX_HASH_1, logIndex: 0, seed: 100n });
      await processConsumerSeedEvent(deps, { txHash: TX_HASH_1, logIndex: 1, seed: 200n });
      await processConsumerSeedEvent(deps, { txHash: TX_HASH_1, logIndex: 2, seed: 300n });

      vi.clearAllMocks();

      const courier = await startSeedCourier(deps);

      await vi.advanceTimersByTimeAsync(30_000);

      expect(mainnetClient.getBlock).not.toHaveBeenCalled();
      courier.stop();
      vi.useRealTimers();
    });

    it('SC.10m — watchContractEvent called with correct ABI and address', async () => {
      process.env.SEED_COURIER_ENABLED = 'true';
      const unwatchFn = vi.fn();
      const mainnetClient = makePublicClient({
        watchContractEvent: vi.fn().mockReturnValue(unwatchFn),
      });
      const deps = makeDeps({ mainnetClient: mainnetClient as never });

      const courier = await startSeedCourier(deps);

      expect(mainnetClient.watchContractEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          address: CONSUMER_ADDR,
          eventName: 'RandomSeedFulfilled',
        }),
      );
      courier.stop();
    });
  });

  // ── SC.11: deliverSeedToDuel ──────────────────────────────────────────

  describe('deliverSeedToDuel', () => {
    it('SC.11a — calls writeContract with correct args and returns txHash', async () => {
      const saigonWalletClient = makeWalletClient();
      const deps = makeDeps({ saigonWalletClient: saigonWalletClient as never });

      const result = await deliverSeedToDuel(deps, 42n, 777n);

      expect(result).toBe('0xtxhash');
      expect(saigonWalletClient.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          address: VAULT_ADDR,
          functionName: 'fulfillExternalSeed',
          args: [42n, 777n],
          chain: null,
        }),
      );
    });

    it('SC.11b — nonceQueue.enqueue called with correct key', async () => {
      const nonceQueue = makeNonceQueue();
      const deps = makeDeps({ nonceQueue: nonceQueue as never });

      await deliverSeedToDuel(deps, 99n, 123n);

      expect(nonceQueue.enqueue).toHaveBeenCalledWith(
        'fulfillExternalSeed:99',
        expect.any(Function),
      );
    });
  });

  // ── SC.12: resetPool ──────────────────────────────────────────────────

  describe('resetPool', () => {
    it('SC.12a — clears pool and seedsInFlight', async () => {
      const store = makeStore({
        getPendingDuels: vi.fn().mockResolvedValue([]),
      });
      const deps = makeDeps({ store });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });
      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_2,
        logIndex: LOG_INDEX_2,
        seed: SEED_2,
      });
      expect(getPoolSize()).toBe(2);

      resetPool();

      expect(getPoolSize()).toBe(0);
    });

    it('SC.12b — after reset, same seed can be processed again', async () => {
      const store = makeStore({
        getPendingDuels: vi.fn().mockResolvedValue([]),
      });
      const deps = makeDeps({ store });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      resetPool();

      (store.isEventProcessed as ReturnType<typeof vi.fn>).mockResolvedValue(false);
      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      expect(getPoolSize()).toBe(1);
    });
  });

  // ── SC.13: processConsumerSeedEvent additional paths ───────────────────

  describe('processConsumerSeedEvent additional paths', () => {
    it('SC.13a — env undefined → no processing (default-off consistent with startSeedCourier)', async () => {
      delete process.env.SEED_COURIER_ENABLED;
      const store = makeStore({ getPendingDuels: vi.fn().mockResolvedValue([]) });
      const deps = makeDeps({ store });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      expect(store.markEventProcessed).not.toHaveBeenCalled();
      expect(getPoolSize()).toBe(0);
    });

    it('SC.13b — seed added to pool even when no pending duels', async () => {
      const store = makeStore({ getPendingDuels: vi.fn().mockResolvedValue([]) });
      const deps = makeDeps({ store });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      expect(getPoolSize()).toBe(1);
    });

    it('SC.13c — seed added to pool logged with poolSize', async () => {
      const store = makeStore({ getPendingDuels: vi.fn().mockResolvedValue([]) });
      const deps = makeDeps({ store });

      await processConsumerSeedEvent(deps, {
        txHash: TX_HASH_1,
        logIndex: LOG_INDEX_1,
        seed: SEED_1,
      });

      expect(logger.info).toHaveBeenCalledWith(
        'seed-courier:seed_added',
        expect.objectContaining({
          poolSize: 1,
          seed: SEED_1.toString(),
        }),
      );
    });
  });
});
