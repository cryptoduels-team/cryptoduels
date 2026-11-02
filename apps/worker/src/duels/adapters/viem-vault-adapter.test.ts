/**
 * The vault adapter is the viem boundary, so it is the one place where a fake
 * client object is the honest seam: no module mocking, no `vi.mock('viem')`.
 *
 * These tests pin the invariant that the migration could have silently broken:
 * the simulate must run INSIDE the nonce-queue callback and must receive the
 * nonce the queue assigned (DUELS-CONSTITUTION §3, INV-NonceQueueSerialization
 * layer 2). Simulating outside the queue lets concurrent createDuel calls
 * simulate against a stale nonce.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../../config.js';
import { type VaultAdapterDeps, ViemVaultAdapter } from './viem-vault-adapter.js';

const ASSIGNED_NONCE = 7;
const TX_HASH = `0x${'ab'.repeat(32)}` as const;
const VAULT = `0x${'11'.repeat(20)}` as const;
const ACCOUNT = { address: `0x${'22'.repeat(20)}`, type: 'json-rpc' } as const;

function makeAdapter() {
  const callOrder: string[] = [];
  const simulateContract = vi.fn(async () => {
    callOrder.push('simulate');
    return { request: { to: VAULT, data: '0xdead' } };
  });
  const writeContract = vi.fn(async () => {
    callOrder.push('write');
    return TX_HASH;
  });
  const enqueue = vi.fn(async (_key: string, fn: (nonce: number) => Promise<unknown>) => {
    callOrder.push('enqueue');
    return fn(ASSIGNED_NONCE);
  });

  const deps = {
    publicClient: { simulateContract, waitForTransactionReceipt: vi.fn() },
    walletClient: { writeContract, account: ACCOUNT },
    nonceQueue: { enqueue },
    cfg: { vaultAddress: VAULT, testnetVrfAddress: '' } as Config,
    account: ACCOUNT,
  };

  return {
    adapter: new ViemVaultAdapter(deps as unknown as VaultAdapterDeps),
    simulateContract,
    writeContract,
    enqueue,
    callOrder,
  };
}

describe('ViemVaultAdapter.createDuel — INV-NonceQueueSerialization', () => {
  it('simulates with the nonce the queue assigned, after the queue granted it', async () => {
    const { adapter, simulateContract, writeContract, enqueue, callOrder } = makeAdapter();

    const hash = await adapter.createDuel({
      player1: `0x${'33'.repeat(20)}`,
      player2: `0x${'44'.repeat(20)}`,
      gameType: 0 as GameType,
      tierId: 1,
      value: 0n,
      txKey: 'createDuel:test',
    });

    expect(hash).toBe(TX_HASH);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(simulateContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'createDuel', nonce: ASSIGNED_NONCE }),
    );
    expect(writeContract).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['enqueue', 'simulate', 'write']);
  });
});
