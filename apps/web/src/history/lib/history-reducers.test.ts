import type { PaginationState, SortingState } from '@tanstack/react-table';
import { describe, expect, it } from 'vitest';
import type { DuelRecord, HistoryStats } from '@/history/data/types';
import type { DataAction, TableAction } from '@/history/lib/history-reducers';
import {
  dataReducer,
  EMPTY_DATA_STATE,
  EMPTY_TABLE_STATE,
  tableReducer,
} from '@/history/lib/history-reducers';

const SAMPLE_DUELS: DuelRecord[] = [
  {
    id: 'd1',
    gameId: 'coin-flip',
    gameName: 'Cara o cruz',
    tier: 3,
    opponent: '0x0000000000000000000000000000000000000001',
    opponentShort: '0x0000…0001',
    result: 'won',
    amount: '1.00',
    relativeTime: '5m ago',
    txHash: '0xabc',
  },
];

const SAMPLE_STATS: HistoryStats = {
  totalDuels: 1,
  wins: 1,
  losses: 0,
  winRate: '100%',
  volumeNet: 0,
  volumeUsdc: '0,00',
};

describe('dataReducer', () => {
  it('initial state has empty duels, empty stats, loaded=false', () => {
    expect(EMPTY_DATA_STATE.duels).toEqual([]);
    expect(EMPTY_DATA_STATE.loaded).toBe(false);
  });

  it('LOADED action sets duels, stats, and loaded=true atomically', () => {
    const next = dataReducer(EMPTY_DATA_STATE, {
      type: 'LOADED',
      duels: SAMPLE_DUELS,
      stats: SAMPLE_STATS,
    });
    expect(next).toEqual({ duels: SAMPLE_DUELS, stats: SAMPLE_STATS, loaded: true });
  });

  it('LOADED with empty arrays still flips loaded=true', () => {
    const next = dataReducer(EMPTY_DATA_STATE, {
      type: 'LOADED',
      duels: [],
      stats: { totalDuels: 0, wins: 0, losses: 0, winRate: '0%', volumeNet: 0, volumeUsdc: '0,00' },
    });
    expect(next.loaded).toBe(true);
    expect(next.duels).toEqual([]);
  });

  it('returns same reference for unknown actions (immutability discipline)', () => {
    // Invalid action — cast through unknown to exercise the default case.
    const next = dataReducer(EMPTY_DATA_STATE, {
      type: 'UNKNOWN',
    } as unknown as DataAction);
    expect(next).toBe(EMPTY_DATA_STATE);
  });
});

describe('tableReducer', () => {
  it('initial state: filter=all, empty sorting, page 0 size 8, empty search', () => {
    expect(EMPTY_TABLE_STATE.activeFilter).toBe('all');
    expect(EMPTY_TABLE_STATE.sorting).toEqual([]);
    expect(EMPTY_TABLE_STATE.pagination.pageIndex).toBe(0);
    expect(EMPTY_TABLE_STATE.pagination.pageSize).toBe(8);
    expect(EMPTY_TABLE_STATE.search).toBe('');
  });

  it('SET_FILTER updates filter AND resets pagination to page 0', () => {
    const dirty = tableReducer(EMPTY_TABLE_STATE, {
      type: 'SET_PAGINATION',
      updater: { pageIndex: 3, pageSize: 8 },
    });
    expect(dirty.pagination.pageIndex).toBe(3);

    const next = tableReducer(dirty, { type: 'SET_FILTER', filter: 'wins' });
    expect(next.activeFilter).toBe('wins');
    expect(next.pagination.pageIndex).toBe(0);
    expect(next.pagination.pageSize).toBe(8);
  });

  it('SET_PAGINATION with raw value replaces pagination', () => {
    const next = tableReducer(EMPTY_TABLE_STATE, {
      type: 'SET_PAGINATION',
      updater: { pageIndex: 2, pageSize: 8 },
    });
    expect(next.pagination).toEqual({ pageIndex: 2, pageSize: 8 });
  });

  it('SET_PAGINATION with updater function (TanStack Table contract) applies function to prev', () => {
    const next = tableReducer(EMPTY_TABLE_STATE, {
      type: 'SET_PAGINATION',
      updater: (prev: PaginationState) => ({ ...prev, pageIndex: 5 }),
    });
    expect(next.pagination).toEqual({ pageIndex: 5, pageSize: 8 });
  });

  it('SET_SORTING with raw value replaces sorting', () => {
    const sorted: SortingState = [{ id: 'amount', desc: true }];
    const next = tableReducer(EMPTY_TABLE_STATE, { type: 'SET_SORTING', updater: sorted });
    expect(next.sorting).toEqual(sorted);
  });

  it('SET_SORTING with updater function applies function to prev', () => {
    const next = tableReducer(EMPTY_TABLE_STATE, {
      type: 'SET_SORTING',
      updater: () => [{ id: 'opponent', desc: false }],
    });
    expect(next.sorting).toEqual([{ id: 'opponent', desc: false }]);
  });

  it('SET_FILTER with same filter still resets pagination (idempotent reset is safe)', () => {
    const dirty = tableReducer(EMPTY_TABLE_STATE, {
      type: 'SET_PAGINATION',
      updater: { pageIndex: 4, pageSize: 8 },
    });
    const next = tableReducer(dirty, { type: 'SET_FILTER', filter: 'all' });
    expect(next.pagination.pageIndex).toBe(0);
  });

  it('returns same reference for unknown actions', () => {
    // Invalid action — cast through unknown to exercise the default case.
    const next = tableReducer(EMPTY_TABLE_STATE, {
      type: 'UNKNOWN',
    } as unknown as TableAction);
    expect(next).toBe(EMPTY_TABLE_STATE);
  });

  it('SET_SEARCH updates the search string', () => {
    const next = tableReducer(EMPTY_TABLE_STATE, { type: 'SET_SEARCH', search: 'abc' });
    expect(next.search).toBe('abc');
  });
});
