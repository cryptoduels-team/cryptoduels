/**
 * buildDuelResultFromEvent — the on-chain settlement link belongs to the chain
 * the duel ran on. Pure function, no mocks: the chain is an input.
 */

import { describe, expect, it } from 'vitest';
import { buildDuelResultFromEvent } from '@/duels/lib/build-duel-result';

const SAIGON_TX = '0x2b3fdeee9344689087b73643e847bed04c397ed2a0a6373f0c883eab68a6033c';
const MAINNET_TX = '0x5436dae1f3b0e9d1c6b1a2f6a2d5f1c9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3';

const baseInput = {
  winner: '0xplayer000000000000000000000000000000000a' as const,
  seed: 1n,
  playerAddr: '0xplayer000000000000000000000000000000000a' as const,
  opponentAddr: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const,
  plugin: undefined,
  tierCfg: undefined,
  tierAmount: '1.00',
};

describe('BDR — txUrl follows the chain of the duel', () => {
  it('BDR.1 — a Saigon duel links to the Saigon explorer', () => {
    const { duelResult } = buildDuelResultFromEvent({
      ...baseInput,
      txHash: SAIGON_TX,
      chainId: 202601,
    });

    expect(duelResult.txUrl).toBe(`https://saigon-explorer.roninchain.com/tx/${SAIGON_TX}`);
  });

  it('BDR.2 — a mainnet duel links to the mainnet explorer', () => {
    const { duelResult } = buildDuelResultFromEvent({
      ...baseInput,
      txHash: MAINNET_TX,
      chainId: 2020,
    });

    expect(duelResult.txUrl).toBe(`https://app.roninchain.com/tx/${MAINNET_TX}`);
  });

  it('BDR.3 — a missing or malformed hash produces no link and keeps the raw hash', () => {
    for (const txHash of ['', '0xnot-a-hash']) {
      const { duelResult } = buildDuelResultFromEvent({
        ...baseInput,
        txHash,
        chainId: 202601,
      });

      expect(duelResult.txUrl).toBeUndefined();
      expect(duelResult.txHash).toBe(txHash);
    }
  });

  it('BDR.4 — a valid hash on an unknown chain produces no link', () => {
    // The third consumer of the helper: if this one ever stops failing closed, the
    // player gets a button to an explorer that never held the settlement.
    const { duelResult } = buildDuelResultFromEvent({
      ...baseInput,
      txHash: `0x${'ab'.repeat(32)}`,
      chainId: 999_999_999,
    });

    expect(duelResult.txUrl).toBeUndefined();
  });
});
