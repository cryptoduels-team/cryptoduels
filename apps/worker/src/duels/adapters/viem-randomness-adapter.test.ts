/**
 * Tests for ViemRandomnessAdapter.fulfillPending — the testnet VRF coordinator.
 *
 * Rule under test: fulfillPending() must refuse to run without a configured
 * coordinator instead of simulating against an empty address. Mainnet builds
 * this adapter too (bootstrap.ts:134) with `testnetVrfAddress` empty, so the
 * refusal lives in the call, not in the constructor.
 *
 * Doubles are viem clients passed as injected deps (the transport edge), never
 * `vi.mock('viem')` — see docs/testing/TESTING-GUIDELINES.md §5.
 */

import { getAddress } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../../config.js';
import type { OperatorDeps } from '../operator-deps.js';
import {
  ViemRandomnessAdapter,
  VrfCoordinatorUnconfiguredError,
} from './viem-randomness-adapter.js';

const COORDINATOR = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
/** Derived, never hand-typed: a typo here would hide a normalisation regression. */
const COORDINATOR_CHECKSUMMED = getAddress(COORDINATOR);
/**
 * The object the simulation hands back. It carries a field the contract call does
 * not know about, so only a request forwarded unmodified can still have it when the
 * write happens — a rebuilt object would lose it.
 */
const SIMULATED_REQUEST = { to: COORDINATOR, data: '0x', forwarded: 'sentinel' } as const;

function makeDeps(testnetVrfAddress: string): {
  deps: OperatorDeps;
  simulateContract: ReturnType<typeof vi.fn>;
  writeContract: ReturnType<typeof vi.fn>;
  enqueue: ReturnType<typeof vi.fn>;
} {
  const simulateContract = vi.fn().mockResolvedValue({ request: SIMULATED_REQUEST });
  const writeContract = vi.fn().mockResolvedValue('0xdeadbeef');
  const enqueue = vi.fn((_id: string, run: (nonce: number) => Promise<`0x${string}`>) => run(7));

  return {
    simulateContract,
    writeContract,
    enqueue,
    deps: {
      publicClient: { simulateContract },
      walletClient: { writeContract },
      nonceQueue: { enqueue },
      cfg: { testnetVrfAddress } as unknown as Config,
      account: { address: '0x1111111111111111111111111111111111111111' },
    } as unknown as OperatorDeps,
  };
}

describe('ViemRandomnessAdapter.fulfillPending', () => {
  it('refuses to run when TESTNET_VRF_ADDRESS is empty', async () => {
    const { deps, simulateContract, writeContract, enqueue } = makeDeps('');
    const adapter = new ViemRandomnessAdapter(deps);

    await expect(adapter.fulfillPending('fulfill:1')).rejects.toThrow(
      VrfCoordinatorUnconfiguredError,
    );
    expect(enqueue).not.toHaveBeenCalled();
    expect(simulateContract).not.toHaveBeenCalled();
    expect(writeContract).not.toHaveBeenCalled();
  });

  it('refuses an invalid coordinator before taking a nonce', async () => {
    const { deps, enqueue } = makeDeps('0xnot-a-40-hex-address');
    const adapter = new ViemRandomnessAdapter(deps);

    await expect(adapter.fulfillPending('fulfill:3')).rejects.toThrow(/invalid/i);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('simulates and writes against the configured coordinator', async () => {
    const { deps, simulateContract, writeContract } = makeDeps(COORDINATOR);
    const adapter = new ViemRandomnessAdapter(deps);

    await expect(adapter.fulfillPending('fulfill:2')).resolves.toBe('0xdeadbeef');

    expect(simulateContract).toHaveBeenCalledTimes(1);
    expect(simulateContract.mock.calls[0]?.[0]).toMatchObject({
      address: COORDINATOR_CHECKSUMMED,
      functionName: 'fulfillPending',
      nonce: 7,
    });
    // The write must reuse the simulated request: a second build could drift.
    // The write must forward the simulated request by identity: a rebuilt object
    // would drop the sentinel field and ship something the simulation never approved.
    expect(writeContract).toHaveBeenCalledTimes(1);
    expect(writeContract.mock.calls[0]?.[0]).toBe(SIMULATED_REQUEST);
  });

  it('accepts a lowercase coordinator and sends it checksummed', async () => {
    const { deps, simulateContract } = makeDeps(COORDINATOR.toLowerCase());
    const adapter = new ViemRandomnessAdapter(deps);

    await expect(adapter.fulfillPending('fulfill:4')).resolves.toBe('0xdeadbeef');
    expect(simulateContract.mock.calls[0]?.[0]).toMatchObject({
      address: COORDINATOR_CHECKSUMMED,
    });
  });
});
