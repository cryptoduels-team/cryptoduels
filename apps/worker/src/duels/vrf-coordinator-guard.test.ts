import { describe, expect, it, vi } from 'vitest';
import { verifyVrfCoordinatorAlignment } from './vrf-coordinator-guard.js';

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
    ).rejects.toThrow(/mismatch/i);
  });

  it('G4 — same address, different checksum case → aligned', async () => {
    const upper = COORD.toUpperCase().replace('0X', '0x') as `0x${string}`;
    const { publicClient } = makeClient(COORD);
    await expect(
      verifyVrfCoordinatorAlignment({
        publicClient: publicClient as never,
        vaultAddress: VAULT,
        testnetVrfAddress: upper,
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
});
