/**
 * G8: VRF auto-fulfill must require explicit opt-in flag (VRF_AUTO_FULFILL).
 *
 * Current bug: `createDuel` activates the VRF lock + fulfillPending path
 * whenever cfg.testnetVrfAddress is truthy — even in production where the
 * coordinator address is set but fulfillPending() does not exist.
 *
 * Fix: add `autoTestnetVrfFulfill: boolean` to Config (default false).
 * Only when BOTH testnetVrfAddress is set AND autoTestnetVrfFulfill is true
 * should the VRF lock and fulfillPending be used.
 *
 * These tests write the DESIRED contract. They must FAIL (RED) because
 * the production creator.ts line 98 only checks testnetVrfAddress —
 * it does NOT check autoTestnetVrfFulfill.
 *
 * Pattern: use `as unknown as Config` with autoTestnetVrfFulfill override
 * because the field does not yet exist in the Config type.
 *
 * Timing note: createDuelInternal has an internal setTimeout(3_000).
 * Tests must advance fake timers BEFORE awaiting createDuel to avoid
 * timeout. Pattern from creator-vrf-lock.test.ts:
 *   const p = creator.createDuel(...);  // start async
 *   await vi.advanceTimersByTimeAsync(5_000); // advance past setTimeout
 *   const hash = await p; // now await
 */

import type { PublicClient, WalletClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import { DuelCreator } from './creator.js';

// ── Constants ──────────────────────────────────────────────────────────

const VAULT_ADDRESS = '0x000000000000000000000000000000000000dead' as `0x${string}`;
const VRF_ADDRESS = '0x000000000000000000000000000000000000000f' as `0x${string}`;
const TESTNET_VRF_ADDRESS =
  '0x000000000000000000000000000000000000beef' as `0x${string}`;
const FAKE_TX_HASH = `0x${'ab'.repeat(32)}` as `0x${string}`;

const COIN_FLIP = 0; // GameType.COIN_FLIP (numeric — matches existing vrf-lock tests)

// ── Mock factories ────────────────────────────────────────────────────

function makeCfg(flags: { testnetVrf: boolean; autoFulfill?: boolean }): Config {
  return {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: flags.testnetVrf ? TESTNET_VRF_ADDRESS : '',
    autoTestnetVrfFulfill: flags.autoFulfill ?? false, // NEW FIELD
    chainId: 202601,
    roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
  } as unknown as Config;
}

function createMockPublicClient(overrides?: Record<string, unknown>): PublicClient {
  return {
    getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    readContract: vi.fn().mockResolvedValue(100_000_000_000_000n),
    simulateContract: vi.fn().mockResolvedValue({
      request: { to: VAULT_ADDRESS, data: '0x' },
    }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({
      status: 'success',
      blockNumber: 1000n,
    }),
    ...overrides,
  } as unknown as PublicClient;
}

function createMockWalletClient(): WalletClient {
  return {
    account: { address: `0x${'op'.repeat(20)}` },
    writeContract: vi.fn().mockResolvedValue(FAKE_TX_HASH),
  } as unknown as WalletClient;
}

function createMockNonceQueue(): NonceQueue {
  return {
    enqueue: vi.fn().mockImplementation(
      async (
        _key: string,
        execute: (nonce: number) => Promise<`0x${string}`>,
      ) => execute(0),
    ),
    sync: vi.fn().mockResolvedValue(undefined),
    drain: vi.fn().mockResolvedValue(undefined),
    pendingCount: 0,
  } as unknown as NonceQueue;
}

function createCreator(opts?: {
  config?: Config;
  publicClient?: PublicClient;
  walletClient?: WalletClient;
  nonceQueue?: NonceQueue;
}): DuelCreator {
  return new DuelCreator(
    opts?.walletClient ?? createMockWalletClient(),
    opts?.publicClient ?? createMockPublicClient(),
    opts?.nonceQueue ?? createMockNonceQueue(),
    opts?.config ?? makeCfg({ testnetVrf: false }),
  );
}

/**
 * Helper: launch createDuel and advance fake timers past the internal
 * 3-second setTimeout before awaiting. Required because with fake timers
 * the promise never resolves unless we advance.
 */
async function launchAndAdvance(
  creator: DuelCreator,
  p1: `0x${string}`,
  p2: `0x${string}`,
  gameType: 0 | 3,
  tierId: number,
): Promise<`0x${string}`> {
  const promise = creator.createDuel(p1, p2, gameType, tierId);
  // advance past the 3s delay in createDuelInternal
  await vi.advanceTimersByTimeAsync(5_000);
  return promise;
}

// ── G8: VRF Auto-Fulfill Tests ───────────────────────────────────────

describe('G8: VRF auto-fulfill requires explicit opt-in', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── RED-1: testnetVrfAddress set BUT autoTestnetVrfFulfill=false ──

  it('G8.1 — testnetVrfAddress set BUT autoTestnetVrfFulfill=false → no fulfillPending', async () => {
    const publicClient = createMockPublicClient();
    const walletClient = createMockWalletClient();
    let writeContractCalls = 0;
    const simulateCalls: string[] = [];

    (walletClient.writeContract as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        writeContractCalls++;
        return `0x${writeContractCalls.toString(16).padStart(64, '0')}` as `0x${string}`;
      },
    );

    (publicClient.simulateContract as ReturnType<typeof vi.fn>).mockImplementation(
      async ({ functionName }: { functionName?: string }) => {
        if (functionName) simulateCalls.push(functionName);
        return { request: { to: VAULT_ADDRESS, data: '0x' } };
      },
    );

    const creator = createCreator({
      config: makeCfg({ testnetVrf: true, autoFulfill: false }),
      publicClient,
      walletClient,
    });

    const hash = await launchAndAdvance(
      creator,
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      COIN_FLIP,
      1,
    );

    expect(hash).toBeTruthy();

    // DESIRED: only 1 writeContract call (createDuel), NO fulfillPending.
    expect(writeContractCalls).toBe(1);
    // fulfillPending must never be simulated when the flag is off.
    expect(simulateCalls).not.toContain('fulfillPending');
  });

  // ── GREEN/RED-2: autoTestnetVrfFulfill=true activates the VRF path ──

  it('G8.2 — testnetVrfAddress set AND autoTestnetVrfFulfill=true → VRF lock + fulfillPending activate', async () => {
    const publicClient = createMockPublicClient();
    const walletClient = createMockWalletClient();
    let writeContractCalls = 0;
    const simulateCalls: { fn?: string; addr?: `0x${string}` }[] = [];

    (walletClient.writeContract as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        writeContractCalls++;
        return `0x${writeContractCalls.toString(16).padStart(64, '0')}` as `0x${string}`;
      },
    );

    (publicClient.simulateContract as ReturnType<typeof vi.fn>).mockImplementation(
      async ({ functionName, address }: { functionName?: string; address?: `0x${string}` }) => {
        simulateCalls.push({ fn: functionName, addr: address });
        return { request: { to: VAULT_ADDRESS, data: '0x' } };
      },
    );

    const creator = createCreator({
      config: makeCfg({ testnetVrf: true, autoFulfill: true }),
      publicClient,
      walletClient,
    });

    const hash = await launchAndAdvance(
      creator,
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      COIN_FLIP,
      1,
    );

    expect(hash).toBeTruthy();

    // When autoTestnetVrfFulfill=true: expect createDuel + fulfillPending.
    // fulfillPending simulateContract MUST target the TESTNET VRF address.
    const fulfillOnTestnet = simulateCalls.filter(
      ({ fn, addr }) => fn === 'fulfillPending' && addr === TESTNET_VRF_ADDRESS,
    );
    // RED (until fix): this fails because the field doesn't exist yet.
    // Once fixed, this will PASS and the test becomes the GREEN contract.
    expect(fulfillOnTestnet.length).toBeGreaterThanOrEqual(1);
  });

  // ── RED-3: skill games NEVER activate VRF regardless of flag ──

  it('G8.3 — skill game (CHESS) never activates VRF even with autoTestnetVrfFulfill=true', async () => {
    const publicClient = createMockPublicClient();
    const walletClient = createMockWalletClient();
    let writeContractCalls = 0;

    (walletClient.writeContract as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        writeContractCalls++;
        return `0x${writeContractCalls.toString(16).padStart(64, '0')}` as `0x${string}`;
      },
    );

    const creator = createCreator({
      config: makeCfg({ testnetVrf: true, autoFulfill: true }),
      publicClient,
      walletClient,
    });

    const hash = await launchAndAdvance(
      creator,
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      3, // CHESS = skill game
      1,
    );

    expect(hash).toBeTruthy();

    // Skill games: exactly 1 call, no VRF at all.
    expect(writeContractCalls).toBe(1);
  });

  // ── RED-4: serializes duels when autoTestnetVrfFulfill=true ──

  it('G8.4 — two duels with autoTestnetVrfFulfill=true → VRF lock serializes them', async () => {
    const executionOrder: string[] = [];

    const publicClient = createMockPublicClient({
      simulateContract: vi.fn().mockImplementation(
        async ({ functionName }: { functionName?: string }) => {
          if (functionName) executionOrder.push(`simulate:${functionName}`);
          return { request: { to: VAULT_ADDRESS, data: '0x' } };
        },
      ),
      waitForTransactionReceipt: vi.fn().mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 50));
        return { status: 'success', blockNumber: 1000n };
      }),
    });

    const walletClient = createMockWalletClient();
    let writeCount = 0;

    (walletClient.writeContract as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        writeCount++;
        executionOrder.push(`write:${writeCount}`);
        return `0x${writeCount.toString(16).padStart(64, '0')}` as `0x${string}`;
      },
    );

    const creator = createCreator({
      config: makeCfg({ testnetVrf: true, autoFulfill: true }),
      publicClient,
      walletClient,
    });

    const p1 = creator.createDuel(
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      COIN_FLIP,
      1,
    );

    const p2 = creator.createDuel(
      '0x3333333333333333333333333333333333333333',
      '0x4444444444444444444444444444444444444444',
      COIN_FLIP,
      1,
    );

    // Advance timers past both 3s delays + fulfillPending timing.
    await vi.advanceTimersByTimeAsync(10_000);

    const [hash1, hash2] = await Promise.all([p1, p2]);

    expect(hash1).toBeTruthy();
    expect(hash2).toBeTruthy();

    // With autoTestnetVrfFulfill=true, duels must be serialized.
    // Expected exact write order: write:1 (createDuel A), write:2 (fulfillPending A),
    //                             write:3 (createDuel B), write:4 (fulfillPending B)
    const writes = executionOrder.filter((e) => e.startsWith('write:'));
    expect(writes).toEqual(['write:1', 'write:2', 'write:3', 'write:4']);
    // fulfillPending-A (write:2) must complete before createDuel-B (write:3) starts.
    expect(executionOrder.indexOf('write:2')).toBeLessThan(executionOrder.indexOf('write:3'));
  });

  // ── RED-5: concurrent duels with autoTestnetVrfFulfill=false → no serialization ──

  it('G8.5 — sequential duels with autoTestnetVrfFulfill=false → only 2 createDuel calls total', async () => {
    const publicClient = createMockPublicClient();
    const walletClient = createMockWalletClient();
    let writeContractCalls = 0;
    const simulateCalls: string[] = [];

    (walletClient.writeContract as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        writeContractCalls++;
        return `0x${writeContractCalls.toString(16).padStart(64, '0')}` as `0x${string}`;
      },
    );

    (publicClient.simulateContract as ReturnType<typeof vi.fn>).mockImplementation(
      async ({ functionName }: { functionName?: string }) => {
        if (functionName) simulateCalls.push(functionName);
        return { request: { to: VAULT_ADDRESS, data: '0x' } };
      },
    );

    const creator = createCreator({
      config: makeCfg({ testnetVrf: true, autoFulfill: false }),
      publicClient,
      walletClient,
    });

    // First duel
    const hash1 = await launchAndAdvance(
      creator,
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      COIN_FLIP,
      1,
    );
    expect(hash1).toBeTruthy();

    // Second duel
    const hash2 = await launchAndAdvance(
      creator,
      '0x3333333333333333333333333333333333333333',
      '0x4444444444444444444444444444444444444444',
      COIN_FLIP,
      1,
    );
    expect(hash2).toBeTruthy();

    // RED: production makes 4 calls (2 createDuel + 2 fulfillPending).
    // DESIRED: only 2 calls (2 createDuel, no fulfillPending ever).
    expect(writeContractCalls).toBe(2);
    // fulfillPending must never be simulated when the flag is off.
    expect(simulateCalls).not.toContain('fulfillPending');
  });
});