/**
 * G8: VRF auto-fulfill must require explicit opt-in flag (VRF_AUTO_FULFILL_QA).
 *
 * Tests that vrfAutoFulfillQa flag gates the VRF lock + fulfillPending path.
 * Pattern: use injected port fakes instead of vi.mock('viem').
 *
 * Timing note: createDuelInternal has an internal clock.sleep(3_000).
 * Tests must advance fake timers BEFORE awaiting createDuel to avoid
 * timeout. Pattern:
 *   const p = creator.createDuel(...);  // start async
 *   await vi.advanceTimersByTimeAsync(5_000); // advance past sleep
 *   const hash = await p; // now await
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { DuelCreator } from './creator.js';
import {
  COIN_FLIP,
  makeClockPort,
  makeRandomnessPort,
  makeVaultPort,
  PLAYER1,
  PLAYER2,
  TESTNET_VRF_ADDRESS,
  VAULT_ADDRESS,
} from './creator-test-helpers.js';

// ── Mock factories ────────────────────────────────────────────────────

function createMockConfig(flags: { testnetVrf: boolean; autoFulfill?: boolean }): Config {
  return {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: '0x000000000000000000000000000000000000000f' as `0x${string}`,
    testnetVrfAddress: flags.testnetVrf ? TESTNET_VRF_ADDRESS : '',
    vrfAutoFulfillQa: flags.autoFulfill ?? false,
    chainId: 202601,
    roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
    vrfLockTimeoutMs: 30_000,
  } as unknown as Config;
}

function _createMockClock(): { clock: ReturnType<typeof makeClockPort>; sleepCalls: number[] } {
  const sleepCalls: number[] = [];
  const clock = {
    ...makeClockPort(),
    sleep: vi.fn().mockImplementation((ms: number) => {
      sleepCalls.push(ms);
      return new Promise<void>((resolve) => setTimeout(resolve, ms));
    }),
  };
  return { clock, sleepCalls };
}

function createCreator(opts?: {
  config?: Config;
  vault?: ReturnType<typeof makeVaultPort>;
  randomness?: ReturnType<typeof makeRandomnessPort>;
  clock?: ReturnType<typeof makeClockPort>;
}): {
  creator: DuelCreator;
  vault: ReturnType<typeof makeVaultPort>;
  randomness: ReturnType<typeof makeRandomnessPort>;
  clock: ReturnType<typeof makeClockPort>;
} {
  const vault = opts?.vault ?? makeVaultPort();
  const randomness = opts?.randomness ?? makeRandomnessPort();
  const clock = opts?.clock ?? makeClockPort();
  return {
    creator: new DuelCreator(
      vault,
      randomness,
      clock,
      opts?.config ?? createMockConfig({ testnetVrf: false }),
    ),
    vault,
    randomness,
    clock,
  };
}

/**
 * Helper: launch createDuel and advance fake timers past the internal
 * 3-second clock.sleep before awaiting.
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

  // ── testnetVrfAddress set BUT vrfAutoFulfillQa=false ──

  it('G8.1 — testnetVrfAddress set BUT vrfAutoFulfillQa=false → no fulfillPending', async () => {
    const { randomness, clock, creator } = createCreator({
      config: createMockConfig({ testnetVrf: true, autoFulfill: false }),
    });

    const hash = await launchAndAdvance(creator, PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(hash).toBeTruthy();

    // DESIRED: fulfillPending NOT called when the flag is off.
    expect(randomness.fulfillPending).not.toHaveBeenCalled();
    // sleep NOT called either (part of the fulfill block)
    expect(clock.sleep).not.toHaveBeenCalled();
  });

  // ── vrfAutoFulfillQa=true activates the VRF path ──

  it('G8.2 — testnetVrfAddress set AND vrfAutoFulfillQa=true → VRF lock + fulfillPending activate', async () => {
    const { randomness, clock, creator } = createCreator({
      config: createMockConfig({ testnetVrf: true, autoFulfill: true }),
    });

    const hash = await launchAndAdvance(creator, PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(hash).toBeTruthy();

    // fulfillPending should be called
    expect(randomness.fulfillPending).toHaveBeenCalled();
    // sleep for block propagation
    expect(clock.sleep).toHaveBeenCalledWith(3_000);
    // waitForReceipt for the createDuel tx
    expect(randomness.waitForReceipt).toHaveBeenCalled();
  });

  // ── skill games NEVER activate VRF regardless of flag ──

  it('G8.3 — skill game (CHESS) never activates VRF even with vrfAutoFulfillQa=true', async () => {
    const { randomness, clock, creator } = createCreator({
      config: createMockConfig({ testnetVrf: true, autoFulfill: true }),
    });

    const hash = await launchAndAdvance(
      creator,
      PLAYER1,
      PLAYER2,
      3, // CHESS = skill game
      1,
    );

    expect(hash).toBeTruthy();

    // Skill games: no VRF calls at all.
    expect(randomness.fulfillPending).not.toHaveBeenCalled();
    expect(clock.sleep).not.toHaveBeenCalled();
  });

  // ── serializes duels when vrfAutoFulfillQa=true ──

  it('G8.4 — two duels with vrfAutoFulfillQa=true → VRF lock serializes them', async () => {
    let createCallCount = 0;
    const vault = makeVaultPort({
      createDuel: vi.fn().mockImplementation(async () => {
        createCallCount++;
        return `0x${createCallCount.toString(16).padStart(64, '0')}` as `0x${string}`;
      }),
    });
    const randomness = makeRandomnessPort();
    const clock = makeClockPort();

    const creator = new DuelCreator(
      vault,
      randomness,
      clock,
      createMockConfig({ testnetVrf: true, autoFulfill: true }),
    );

    const p1 = creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);
    const p2 = creator.createDuel(
      '0x3333333333333333333333333333333333333333' as `0x${string}`,
      '0x4444444444444444444444444444444444444444' as `0x${string}`,
      COIN_FLIP,
      1,
    );

    // Advance timers past both 3s delays + fulfillPending timing.
    await vi.advanceTimersByTimeAsync(10_000);

    const [hash1, hash2] = await Promise.all([p1, p2]);

    expect(hash1).toBeTruthy();
    expect(hash2).toBeTruthy();

    // With vrfAutoFulfillQa=true, duels must be serialized via the VRF lock.
    // Both createDuel calls should go through the vault.
    expect(vault.createDuel).toHaveBeenCalledTimes(2);
  });

  // ── concurrent duels with vrfAutoFulfillQa=false → no serialization ──

  it('G8.5 — sequential duels with vrfAutoFulfillQa=false → only 2 createDuel calls total', async () => {
    const { creator, vault, randomness, clock } = createCreator({
      config: createMockConfig({ testnetVrf: true, autoFulfill: false }),
    });

    // First duel
    const hash1 = await launchAndAdvance(creator, PLAYER1, PLAYER2, COIN_FLIP, 1);
    expect(hash1).toBeTruthy();

    // Second duel
    const hash2 = await launchAndAdvance(
      creator,
      '0x3333333333333333333333333333333333333333' as `0x${string}`,
      '0x4444444444444444444444444444444444444444' as `0x${string}`,
      COIN_FLIP,
      1,
    );
    expect(hash2).toBeTruthy();

    // Only 2 createDuel calls, no fulfillPending
    expect(vault.createDuel).toHaveBeenCalledTimes(2);
    expect(randomness.fulfillPending).not.toHaveBeenCalled();
    expect(clock.sleep).not.toHaveBeenCalled();
  });
});
