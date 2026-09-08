/**
 * Contract test for buildOnReceiptSuccess — the fast-path builder must ONLY
 * emit a callback when BOTH duelState and vaultAddress are present.
 *
 * Why (Judgment-Day finding): a fast-path built WITHOUT vaultAddress would
 * register the duel via handleDuelCreated (which then skips VRF timeout
 * tracking because created.ts requires publicClient + vaultAddress) and the
 * EventProcessor 3.5 min later would skip via the hasDuel idempotency guard —
 * leaving the duel registered but VRF timeout monitoring permanently skipped.
 */

import { describe, expect, it, vi } from 'vitest';
import type { DuelStateManager } from '../../duels/state.js';
import {
  buildOnReceiptSuccess,
  materializeDuelFromReceipt,
  type OnReceiptSource,
} from './materialize-duel-from-receipt.js';

const publicClient = {
  getTransactionReceipt: vi.fn(),
} as unknown as OnReceiptSource['publicClient'];

const duelState = {} as unknown as DuelStateManager;
const sessions = { notifyPlayer: vi.fn() } as unknown as OnReceiptSource['sessions'];

function baseDeps(): OnReceiptSource {
  return {
    publicClient,
    duelState,
    vaultAddress: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
    sessions,
  } as unknown as OnReceiptSource;
}

describe('buildOnReceiptSuccess — fast-path gating', () => {
  it('JD1 — full deps (duelState + vaultAddress) → callback emitted', () => {
    const cb = buildOnReceiptSuccess(baseDeps());
    expect(typeof cb).toBe('function');
  });

  it('JD2 — no vaultAddress → NO fast-path (EventProcessor handles VRF tracking)', () => {
    const { vaultAddress: _omitVault, ...rest } = baseDeps();
    void _omitVault;
    const cb = buildOnReceiptSuccess(rest as typeof rest & { vaultAddress?: never });
    expect(cb).toBeUndefined();
  });

  it('JD3 — no duelState → NO callback', () => {
    const { duelState: _omitState, ...rest } = baseDeps();
    void _omitState;
    const cb = buildOnReceiptSuccess(rest as typeof rest & { duelState?: never });
    expect(cb).toBeUndefined();
  });
});

describe('materializeDuelFromReceipt — graceful failure', () => {
  it('JD4 — receipt null → warn, no throw, returns', async () => {
    (publicClient.getTransactionReceipt as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(
      materializeDuelFromReceipt(
        baseDeps() as never,
        '0x0000000000000000000000000000000000000000000000000000000000000000',
      ),
    ).resolves.toBeUndefined();
  });
});
