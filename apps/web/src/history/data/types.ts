export type GameId = 'coin-flip' | 'dice-roll' | 'higher-lower' | 'rock-paper-scissors';
type DuelResult = 'won' | 'lost' | 'refunded';
export type FilterId = 'all' | 'wins' | 'losses' | 'refunds' | GameId;

export interface DuelRecord {
  id: string;
  gameId: GameId;
  gameName: string;
  tier: number;
  opponent: string; // Full address (0x...)
  opponentShort: string; // Truncated (0xB2e1...4c7D)
  result: DuelResult;
  amount: string; // Prize received or entry lost, e.g. "9.60"
  relativeTime: string; // e.g. "2h ago"
  txHash: string;
}

export interface HistoryStats {
  totalDuels: number;
  wins: number;
  losses: number;
  winRate: string; // e.g. "59.6%"
  volumeNet: number; // Net USDC (+/-)
  volumeUsdc: string; // Total USDC moved
}
