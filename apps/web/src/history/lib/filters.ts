import type { DuelRecord, FilterId } from '@/history/data/types';

/**
 * Pure filter function for the duel history table. Mirrors the inline switch
 * that previously lived in `HistoryContent.tsx`. Extracting it lets us cover
 * each branch with a focused unit test instead of mounting the whole page.
 *
 * Order is preserved (stable filter): the surviving items appear in the same
 * order they had in `duels`, which matters for the "most recent first" UX
 * ordering set upstream.
 */
export function applyFilter(duels: readonly DuelRecord[], filter: FilterId): DuelRecord[] {
  switch (filter) {
    case 'all':
      return [...duels];
    case 'wins':
      return duels.filter((d) => d.result === 'won');
    case 'losses':
      return duels.filter((d) => d.result === 'lost');
    case 'refunds':
      return []; // No refunds exist yet; keeps the branch safe for future data.
    case 'coin-flip':
    case 'dice-roll':
    case 'higher-lower':
    case 'rock-paper-scissors':
      return duels.filter((d) => d.gameId === filter);
  }
}

/**
 * Client-side search: matches on txHash (prefix) and opponentShort.
 * Case-insensitive substring matching.
 */
export function applySearch(duels: DuelRecord[], search: string): DuelRecord[] {
  if (!search) return [...duels];
  const q = search.toLowerCase();
  return duels.filter(
    (d) => d.txHash.toLowerCase().includes(q) || d.opponentShort.toLowerCase().includes(q),
  );
}
