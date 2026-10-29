import type { PaginationState, SortingState, Updater } from '@tanstack/react-table';
import type { DuelRecord, FilterId, HistoryStats } from '@/history/data/types';

export const PAGE_SIZE = 8;

export interface DataState {
  duels: DuelRecord[];
  stats: HistoryStats;
  loaded: boolean;
}

export type DataAction = {
  type: 'LOADED';
  duels: DuelRecord[];
  stats: HistoryStats;
};

export const EMPTY_DATA_STATE: DataState = {
  duels: [],
  stats: { totalDuels: 0, wins: 0, losses: 0, winRate: '0%', volumeNet: 0, volumeUsdc: '0,00' },
  loaded: false,
};

export function dataReducer(state: DataState, action: DataAction): DataState {
  switch (action.type) {
    case 'LOADED':
      return { duels: action.duels, stats: action.stats, loaded: true };
    default:
      return state;
  }
}

export interface TableState {
  activeFilter: FilterId;
  sorting: SortingState;
  pagination: PaginationState;
  search: string;
}

export type TableAction =
  | { type: 'SET_FILTER'; filter: FilterId }
  | { type: 'SET_SORTING'; updater: Updater<SortingState> }
  | { type: 'SET_PAGINATION'; updater: Updater<PaginationState> }
  | { type: 'SET_SEARCH'; search: string };

export const EMPTY_TABLE_STATE: TableState = {
  activeFilter: 'all',
  sorting: [],
  pagination: { pageIndex: 0, pageSize: PAGE_SIZE },
  search: '',
};

function applyUpdater<T>(updater: Updater<T>, prev: T): T {
  return typeof updater === 'function' ? (updater as (prev: T) => T)(prev) : updater;
}

export function tableReducer(state: TableState, action: TableAction): TableState {
  switch (action.type) {
    case 'SET_FILTER':
      return {
        ...state,
        activeFilter: action.filter,
        pagination: { ...state.pagination, pageIndex: 0 },
      };
    case 'SET_SORTING':
      return { ...state, sorting: applyUpdater(action.updater, state.sorting) };
    case 'SET_PAGINATION':
      return { ...state, pagination: applyUpdater(action.updater, state.pagination) };
    case 'SET_SEARCH':
      return { ...state, search: action.search };
    default:
      return state;
  }
}
