import { getAddress } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import {
  verifyAndWatchVrfCoordinatorAlignment,
  verifyVrfCoordinatorAlignment,
} from './vrf-coordinator-guard.js';

const VAULT = '0x00000000000000000000000000000000000000a1' as const;
const COORD = '0x00000000000000000000000000000000000000b2' as const;
const OTHER = '0x00000000000000000000000000000000000000c3' as const;

/** readContract mock factory — returns whatever the vault's vrfCoordinator() reads. */
function makeClient(onChainCoordinator: `0x${string}` | Error) {
  const readContract = vi.fn().mockImplementation(() => {
    if (onChainCoordinator instanceof Error) return Promise.reject(onChainCoordinator);
    return Promise.resolve(onChainCoordinator);
  });
  return { publicClient: { readContract }, readContract };
}

describe('verifyVrfCoordinatorAlignment', () => {
  it('skips without an on-chain read when no coordinator is configured', async () => {
    const { publicClient, readContract } = makeClient(COORD);
    await expect(
      verifyVrfCoordinatorAlignment({ publicClient: publicClient as never, vaultAddress: VAULT }),
    ).resolves.toBeUndefined();
    expect(readContract).not.toHaveBeenCalled();
  });

  it('reads the vault once and resolves when the coordinator is aligned', async () => {
    const { publicClient, readContract } = makeClient(COORD);
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        expectedCoordinator: COORD,
      }),
    ).resolves.toBeUndefined();
    expect(readContract).toHaveBeenCalledTimes(1);
  });

  it('throws naming both addresses on mismatch (the live Saigon failure mode)', async () => {
    const { publicClient } = makeClient(OTHER);
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        expectedCoordinator: COORD,
      }),
    ).rejects.toThrow(
      `VRF coordinator mismatch: vault resolves via ${OTHER} but worker fulfills ${COORD}`,
    );
  });

  it('treats the same address with a different checksum case as aligned', async () => {
    // Real-world EIP-55 checksum (viem getAddress) vs the plain lowercase on-chain read.
    const checksummed = getAddress(COORD);
    const { publicClient } = makeClient(COORD);
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        expectedCoordinator: checksummed,
      }),
    ).resolves.toBeUndefined();
  });

  it('propagates an RPC read failure (bootstrap then exits fail-fast)', async () => {
    const { publicClient } = makeClient(new Error('rpc down'));
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        expectedCoordinator: COORD,
      }),
    ).rejects.toThrow('rpc down');
  });
});

describe('verifyAndWatchVrfCoordinatorAlignment', () => {
  it('detects hot drift after a coordinator cutover and notifies onDrift every tick', async () => {
    vi.useFakeTimers();
    try {
      const onDrift = vi.fn();
      const { publicClient, readContract } = makeClient(COORD);
      const stop = await verifyAndWatchVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        expectedCoordinator: COORD,
        intervalMs: 1_000,
        onDrift,
      });

      await vi.advanceTimersByTimeAsync(2_000);
      expect(onDrift).not.toHaveBeenCalled();

      // UUPS cutover: the vault now resolves via a different coordinator.
      readContract.mockResolvedValue(OTHER);
      await vi.advanceTimersByTimeAsync(1_100);
      await vi.advanceTimersByTimeAsync(0);
      expect(onDrift).toHaveBeenCalledWith(OTHER);

      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops re-checking after stop() and yields a no-op stop when nothing is configured', async () => {
    vi.useFakeTimers();
    try {
      const onDrift = vi.fn();
      const { publicClient, readContract } = makeClient(COORD);
      const stop = await verifyAndWatchVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        expectedCoordinator: COORD,
        intervalMs: 1_000,
        onDrift,
      });

      stop();
      readContract.mockResolvedValue(OTHER);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(onDrift).not.toHaveBeenCalled();

      const { publicClient: idleClient } = makeClient(COORD);
      const noopStop = await verifyAndWatchVrfCoordinatorAlignment({
        publicClient: idleClient as never,
        vaultAddress: VAULT,
      });
      expect(() => noopStop()).not.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });
});
