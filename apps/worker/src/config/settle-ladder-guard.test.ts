/**
 * ADR-0033 S2 — the settle ladder must be reachable before expiration opens.
 *
 * `FALLBACK_MIN_AGE + FALLBACK_REVEAL_DISTANCE` is the earliest block at which the
 * permissionless fallback can settle a chance duel. If that is not strictly below
 * `duelExpirationBlocks`, the refund always wins and every chance duel silently
 * refunds instead of resolving — the Saigon incident of 2026-11-12, where duel 10
 * expired at +322 with zero `FallbackAnnounced` events.
 *
 * A worker that boots into that configuration is worse than a worker that refuses
 * to boot: it looks healthy while every instant game fails.
 */
import { describe, expect, it, vi } from 'vitest';
import { assertSettleLadderReachable } from './vault-timeout-alignment.js';

const VAULT = '0x7779d43095d3eee830b77aee9914e340d4253f20' as const;

function client(values: {
  minAge?: bigint | Error;
  revealDistance?: bigint | Error;
  expiration?: bigint | Error;
}) {
  return {
    readContract: vi.fn(async ({ functionName }: { functionName: string }) => {
      const pick = (v: bigint | Error | undefined): bigint => {
        if (v instanceof Error) throw v;
        if (v === undefined) throw new Error(`unexpected read: ${functionName}`);
        return v;
      };
      if (functionName === 'FALLBACK_MIN_AGE') return pick(values.minAge);
      if (functionName === 'FALLBACK_REVEAL_DISTANCE') return pick(values.revealDistance);
      if (functionName === 'duelExpirationBlocks') return pick(values.expiration);
      throw new Error(`unexpected read: ${functionName}`);
    }),
  };
}

describe('assertSettleLadderReachable', () => {
  it('throws when announce + reveal reach the expiration deadline (the shipped inversion)', async () => {
    await expect(
      assertSettleLadderReachable({
        publicClient: client({ minAge: 300n, revealDistance: 50n, expiration: 300n }) as never,
        vaultAddress: VAULT,
      }),
    ).rejects.toThrow(/settle ladder unreachable/i);
  });

  it('passes when the ladder finishes strictly before expiration', async () => {
    await expect(
      assertSettleLadderReachable({
        publicClient: client({ minAge: 300n, revealDistance: 50n, expiration: 900n }) as never,
        vaultAddress: VAULT,
      }),
    ).resolves.toBeUndefined();
  });

  it('skips the check when expiration is disabled (0) — no race exists', async () => {
    await expect(
      assertSettleLadderReachable({
        publicClient: client({ minAge: 300n, revealDistance: 50n, expiration: 0n }) as never,
        vaultAddress: VAULT,
      }),
    ).resolves.toBeUndefined();
  });

  it('does not block boot on a transient RPC failure', async () => {
    await expect(
      assertSettleLadderReachable({
        publicClient: client({
          minAge: new Error('rpc timeout'),
          revealDistance: 50n,
          expiration: 900n,
        }) as never,
        vaultAddress: VAULT,
      }),
    ).resolves.toBeUndefined();
  });
});
