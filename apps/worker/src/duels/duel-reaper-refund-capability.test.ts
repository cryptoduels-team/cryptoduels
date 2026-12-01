/**
 * The reaper must be able to refund. Production proved it could not.
 *
 * Observed on Saigon, duel 10 (2026-11-12):
 *   duel:reaper_expire_failed — "the injected client has no writeContract —
 *   a read-only client cannot refund a duel"
 *
 * The safety net existed, ran, decided, and then could not move the money. These
 * tests pin both halves: the runtime guard that refuses to pretend, and the fact
 * that a client which can write actually reaches `expireDuel`.
 */

import { parseEther } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { DUEL_FIELD } from '../operator/abi.js';
import { makeNonceQueue } from './creator-test-helpers.js';
import { attemptExpire } from './duel-reaper-attempts.js';
import type { WorkerDuel } from './state.js';

const VAULT = '0x7779d43095d3eee830b77aee9914e340d4253f20' as const;

const duel: WorkerDuel = {
  duelId: 10n,
  player1: '0x00000000000000000000000000000000000000a1',
  player2: '0x00000000000000000000000000000000000000a2',
  gameType: 1 as WorkerDuel['gameType'],
  tierId: 1,
  entryAmount: parseEther('1'),
  status: 'ACTIVE',
  seed: null,
  winner: null,
  createdAt: Date.now() - 40 * 60_000,
  resolvedAt: null,
};

/** A client whose read of the on-chain duel reports ACTIVE (status 1). */
function withActiveDuel(client: unknown) {
  const tuple = Array.from({ length: 12 }, () => 0n) as unknown as unknown[];
  tuple[DUEL_FIELD.STATUS] = 1n;
  return {
    ...(client as Record<string, unknown>),
    readContract: vi.fn().mockResolvedValue(tuple),
  };
}

function deps(client: unknown) {
  return {
    creator: { cancelDuel: vi.fn() },
    publicClient: withActiveDuel(client),
    duelState: { remove: vi.fn(), get: vi.fn() },
    matchmaking: {},
    sessions: { notifyPlayer: vi.fn() },
    vaultAddress: VAULT,
    nonceQueue: makeNonceQueue() as never,
  } as never;
}

describe('attemptExpire refunds, or says it cannot', () => {
  it('reports the read-only client and returns false instead of pretending it expired', async () => {
    // A read-only client is what production actually injected. It must not throw
    // out of a periodic timer, but it must say why nothing happened: silence here
    // is how a broken keeper looked like an idle one.
    const readOnly = { readContract: vi.fn(), getBalance: vi.fn() };
    const errorSpy = vi.spyOn(logger, 'error');

    const result = await attemptExpire(deps(readOnly), duel, '10', Date.now());

    expect(result).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith(
      'reaper:expire_tx_failed',
      expect.objectContaining({
        action: 'duel:reaper_expire_failed',
        error: expect.stringMatching(/read-only client cannot refund a duel/),
      }),
    );
    errorSpy.mockRestore();
  });

  it('calls expireDuel when the client can write', async () => {
    const writeContract = vi.fn().mockResolvedValue('0xabc');
    const client = {
      readContract: vi.fn(),
      writeContract,
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
    };

    await attemptExpire(deps(client), duel, '10', Date.now());

    expect(writeContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: VAULT, functionName: 'expireDuel', args: [10n] }),
    );
  });

  it('refuses to expire without a vault address rather than sending nowhere', async () => {
    const client = { readContract: vi.fn(), writeContract: vi.fn() };
    const withoutVault = Object.assign({}, deps(client), { vaultAddress: undefined }) as never;
    await expect(attemptExpire(withoutVault, duel, '10', Date.now())).resolves.toBe(false);
  });
});
