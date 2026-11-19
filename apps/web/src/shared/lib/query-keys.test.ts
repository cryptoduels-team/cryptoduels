/** query-keys.ts — TanStack Query key registry. Funciones puras: cada entrada
 *  devuelve una tupla `as const` que actúa como discriminator. Tests verifican
 *  shape exacto + estabilidad referencial cuando aplica. */

import { describe, expect, it } from 'vitest';

import { queryKeys } from './query-keys.js';

describe('queryKeys — wallet', () => {
  it('QK.1 — wallet.all is the canonical ["wallet"] tuple', () => {
    expect(queryKeys.wallet.all).toEqual(['wallet']);
  });

  it('QK.2 — balance/escrow/allowance include address in the key tuple', () => {
    const addr = '0xabcdef0123456789abcdef0123456789abcdef01';
    expect(queryKeys.wallet.balance(addr)).toEqual(['wallet', 'balance', addr]);
    expect(queryKeys.wallet.escrow(addr)).toEqual(['wallet', 'escrow', addr]);
    expect(queryKeys.wallet.allowance(addr)).toEqual(['wallet', 'allowance', addr]);
  });
});

describe('queryKeys — duels', () => {
  it('QK.3 — duels.all + active/detail variants', () => {
    expect(queryKeys.duels.all).toEqual(['duels']);
    expect(queryKeys.duels.active('0xfoo')).toEqual(['duels', 'active', '0xfoo']);
    expect(queryKeys.duels.detail('duel-1')).toEqual(['duels', 'detail', 'duel-1']);
  });

  it('QK.4 — duels.history serializes optional filters object', () => {
    const filters = { status: 'won', game: 0 };
    expect(queryKeys.duels.history('0xfoo', filters)).toEqual([
      'duels',
      'history',
      '0xfoo',
      filters,
    ]);
    // Without filters, the 4th slot is undefined (key still serializable)
    expect(queryKeys.duels.history('0xfoo')).toEqual(['duels', 'history', '0xfoo', undefined]);
  });
});

describe('queryKeys — chain', () => {
  it('QK.7 — chain.safeBlock keeps the raw blockNumber tuple shape with chainId', () => {
    expect(queryKeys.chain.safeBlock(2020)).toEqual(['blockNumber', 'safe', 2020]);
    expect(queryKeys.chain.safeBlock(202601)).toEqual(['blockNumber', 'safe', 202601]);
  });
});

describe('queryKeys — transactions + config', () => {
  it('QK.5 — transactions.all + list', () => {
    expect(queryKeys.transactions.all).toEqual(['transactions']);
    expect(queryKeys.transactions.list('0xfoo')).toEqual(['transactions', 'list', '0xfoo']);
  });

  it('QK.6 — config.feeTiers + supportedGames are parameterless tuples', () => {
    expect(queryKeys.config.all).toEqual(['config']);
    expect(queryKeys.config.feeTiers()).toEqual(['config', 'feeTiers']);
    expect(queryKeys.config.supportedGames()).toEqual(['config', 'supportedGames']);
  });
});
