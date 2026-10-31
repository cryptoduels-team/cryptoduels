import { describe, expect, it } from 'vitest';
import type { DuelRecord, FilterId } from '@/history/data/types';
import { applyFilter } from './filters';

const sample: DuelRecord[] = [
  buildDuel({ id: '1', gameId: 'coin-flip', result: 'won' }),
  buildDuel({ id: '2', gameId: 'coin-flip', result: 'lost' }),
  buildDuel({ id: '3', gameId: 'dice-roll', result: 'won' }),
  buildDuel({ id: '4', gameId: 'higher-lower', result: 'lost' }),
  buildDuel({ id: '5', gameId: 'higher-lower', result: 'won' }),
];

function buildDuel(partial: Pick<DuelRecord, 'id' | 'gameId' | 'result'>): DuelRecord {
  return {
    id: partial.id,
    gameId: partial.gameId,
    result: partial.result,
    gameName: 'Test',
    opponent: '0x0000000000000000000000000000000000000000',
    opponentShort: '0x0000…0000',
    amount: '1.00',
    relativeTime: '1h ago',
    txHash: '0xdeadbeef',
  };
}

describe('applyFilter', () => {
  it('FIL-1: filter "all" returns the full list unchanged', () => {
    const out = applyFilter(sample, 'all');
    expect(out).toEqual(sample);
  });

  it('FIL-2: filter "wins" returns only result==="won"', () => {
    const out = applyFilter(sample, 'wins');
    expect(out.length).toBe(3);
    expect(out.every((d) => d.result === 'won')).toBe(true);
  });

  it('FIL-3: filter "losses" returns only result==="lost"', () => {
    const out = applyFilter(sample, 'losses');
    expect(out.length).toBe(2);
    expect(out.every((d) => d.result === 'lost')).toBe(true);
  });

  it.each(['coin-flip', 'dice-roll', 'higher-lower'] as const)(
    'FIL-4: filter "%s" returns only that gameId',
    (gameId) => {
      const out = applyFilter(sample, gameId);
      expect(out.every((d) => d.gameId === gameId)).toBe(true);
    },
  );

  it('FIL-5: empty input returns empty for any filter', () => {
    const filters: FilterId[] = ['all', 'wins', 'losses', 'coin-flip', 'dice-roll', 'higher-lower'];
    for (const f of filters) {
      expect(applyFilter([], f)).toEqual([]);
    }
  });

  it('FIL-6: filtering does not mutate the input array', () => {
    const before = [...sample];
    applyFilter(sample, 'wins');
    expect(sample).toEqual(before);
  });

  it('FIL-7: filtered subset preserves original order', () => {
    const out = applyFilter(sample, 'wins');
    expect(out.map((d) => d.id)).toEqual(['1', '3', '5']);
  });
});
