import { assertMockMode } from '@/shared/lib/env';
import { GAME_META } from '@cryptoduels/shared/src/constants/games';

// @security Mock data must never execute in production.
assertMockMode('mock-lobby');

export interface MockGame {
  id: number;
  name: string;
  description: string;
  iconName: string;
  duration: string;
}

export interface MockTier {
  id: number;
  amount: string;
  prizePool: string;
  fee: string;
  feeLabel: string;
  feeBps: number;
}

export interface MockStats {
  wins: number;
  losses: number;
  earnings: string;
  playersOnline: number;
  avgWaitTime: string;
}

// Icon names are mock-specific (Phosphor icon strings for ICON_MAP in GameCard).
// name/description/durationSeconds are derived from the shared GAME_META source of truth.
const GAME_ICONS: Record<number, string> = {
  0: 'CoinVertical',
  1: 'DiceFive',
  2: 'ArrowsDownUp',
};

export const MOCK_GAMES: MockGame[] = Object.values(GAME_META).map((meta) => ({
  id: meta.id,
  name: meta.name,
  description: meta.description,
  iconName: GAME_ICONS[meta.id] ?? 'CoinVertical',
  duration: `~${meta.durationSeconds}s por duelo`,
}));

// Amounts and prizes match docs/ECONOMY.md exactly. IDs are 1-indexed to match packages/shared/src/constants/tiers.ts
export const MOCK_TIERS: MockTier[] = [
  { id: 1, amount: '1.00', prizePool: '1.90', fee: '0.10', feeLabel: '5% comisión', feeBps: 500 },
  { id: 2, amount: '5.00', prizePool: '9.60', fee: '0.40', feeLabel: '4% comisión', feeBps: 400 },
  {
    id: 3,
    amount: '10.00',
    prizePool: '19.30',
    fee: '0.70',
    feeLabel: '3.5% comisión',
    feeBps: 350,
  },
  { id: 4, amount: '25.00', prizePool: '48.50', fee: '1.50', feeLabel: '3% comisión', feeBps: 300 },
  {
    id: 5,
    amount: '50.00',
    prizePool: '97.50',
    fee: '2.50',
    feeLabel: '2.5% comisión',
    feeBps: 250,
  },
  {
    id: 6,
    amount: '100.00',
    prizePool: '196.00',
    fee: '4.00',
    feeLabel: '2% comisión',
    feeBps: 200,
  },
];

export const MOCK_STATS: MockStats = {
  wins: 12,
  losses: 8,
  earnings: '145.50',
  playersOnline: 47,
  avgWaitTime: '~12s',
};
