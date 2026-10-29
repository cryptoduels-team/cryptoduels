import { describe, expect, it } from 'vitest';
import type { DuelRecord, FilterId } from '@/history/data/types';
import { applyFilter, applySearch } from './filters';

const sample: DuelRecord[] = [
  buildDuel({
    id: '1',
    gameId: 'coin-flip',
    result: 'won',
    txHash: '0xdead000000000000000000000000000000000000000000000000000000000001',
  }),
  buildDuel({ id: '2', gameId: 'coin-flip', result: 'lost' }),
  buildDuel({ id: '3', gameId: 'dice-roll', result: 'won' }),
  buildDuel({ id: '4', gameId: 'higher-lower', result: 'lost' }),
  buildDuel({ id: '5', gameId: 'higher-lower', result: 'won' }),
];

function buildDuel(
  partial: Pick<DuelRecord, 'id' | 'gameId' | 'result'> & { txHash?: string },
): DuelRecord {
  return {
    id: partial.id,
    gameId: partial.gameId,
    tier: 1,
    result: partial.result,
    gameName: 'Test',
    opponent: '0x0000000000000000000000000000000000000000',
    opponentShort: '0x0000…0000',
    amount: '1.00',
    relativeTime: '1h ago',
    txHash:
      partial.txHash ?? `0x0000${partial.id}00000000000000000000000000000000000000000000000000000`,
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
    const filters: FilterId[] = [
      'all',
      'wins',
      'losses',
      'refunds',
      'coin-flip',
      'dice-roll',
      'higher-lower',
    ];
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

  it('FIL-8: filter "refunds" returns empty (no refunds exist yet)', () => {
    const out = applyFilter(sample, 'refunds');
    expect(out).toEqual([]);
  });
});

describe('applySearch', () => {
  it('S.1: empty search string returns full list', () => {
    const out = applySearch(sample, '');
    expect(out).toEqual(sample);
  });

  it('S.2: search matches txHash prefix (case-insensitive)', () => {
    const out = applySearch(sample, 'DEAD');
    expect(out.length).toBe(1);
    expect(out[0].id).toBe('1');
  });

  it('S.3: search matches opponentShort', () => {
    const out = applySearch(sample, '0000');
    expect(out.length).toBe(sample.length);
  });

  it('S.4: no match returns empty array', () => {
    const out = applySearch(sample, 'zzzzz');
    expect(out).toEqual([]);
  });
});
