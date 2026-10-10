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
  it('G1 — no testnetVrfAddress (mainnet/official VRF) → no-op, no on-chain read', async () => {
    const { publicClient, readContract } = makeClient(COORD);
    await expect(
      verifyVrfCoordinatorAlignment({ publicClient: publicClient as never, vaultAddress: VAULT }),
    ).resolves.toBeUndefined();
    expect(readContract).not.toHaveBeenCalled();
  });

  it('G2 — aligned coordinator → resolves, single on-chain read', async () => {
    const { publicClient, readContract } = makeClient(COORD);
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        testnetVrfAddress: COORD,
      }),
    ).resolves.toBeUndefined();
    expect(readContract).toHaveBeenCalledTimes(1);
  });

  it('G3 — mismatch → throws naming both addresses (the live Saigon failure mode)', async () => {
    const { publicClient } = makeClient(OTHER);
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        testnetVrfAddress: COORD,
      }),
    ).rejects.toThrow(
      `VRF coordinator mismatch: vault resolves via ${OTHER} but worker fulfills ${COORD}`,
    );
  });

  it('G4 — same address, different checksum case → aligned', async () => {
    // Real-world EIP-55 checksum (viem getAddress) vs plain lowercase on-chain read.
    const checksummed = getAddress(COORD);
    const { publicClient } = makeClient(COORD);
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        testnetVrfAddress: checksummed,
      }),
    ).resolves.toBeUndefined();
  });

  it('G5 — RPC read failure → error propagates (bootstrap exits fail-fast)', async () => {
    const { publicClient } = makeClient(new Error('rpc down'));
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        testnetVrfAddress: COORD,
      }),
    ).rejects.toThrow('rpc down');
  });

  it('G6 — watch detects hot drift and notifies onDrift every tick', async () => {
    vi.useFakeTimers();
    try {
      const onDrift = vi.fn();
      const { publicClient, readContract } = makeClient(COORD);
      const stop = await verifyAndWatchVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        testnetVrfAddress: COORD,
        intervalMs: 1_000,
        onDrift,
      });

      // Aligned at start → no drift.
      await vi.advanceTimersByTimeAsync(2_000);
      expect(onDrift).not.toHaveBeenCalled();

      // The vault's coordinator changes (UUPS upgrade cutover) → drift on next tick.
      readContract.mockResolvedValue(OTHER);
      await vi.advanceTimersByTimeAsync(1_100);
      await vi.advanceTimersByTimeAsync(0);
      expect(onDrift).toHaveBeenCalledWith(OTHER);
      expect(onDrift.mock.calls.length).toBeGreaterThanOrEqual(1);

      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('G7 — watch stop() halts re-checks; mainnet (no address) is a no-op stop', async () => {
    vi.useFakeTimers();
    try {
      const onDrift = vi.fn();
      const { publicClient, readContract } = makeClient(COORD);
      const stop = await verifyAndWatchVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        testnetVrfAddress: COORD,
        intervalMs: 1_000,
        onDrift,
      });

      stop();
      readContract.mockResolvedValue(OTHER);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(onDrift).not.toHaveBeenCalled();

      // Mainnet: verifyAndWatch without testnetVrfAddress → no-op stop, no throw.
      const { publicClient: pc2 } = makeClient(COORD);
      const noopStop = await verifyAndWatchVrfCoordinatorAlignment({
        publicClient: pc2 as never,
        vaultAddress: VAULT,
      });
      expect(() => noopStop()).not.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });
});
