/**
 * Lobby types and tier data shared between mock and real modes.
 *
 * These are NOT mock data — they define structural types and tier
 * configuration used by both mock and real implementations.
 * Tier amounts match docs/product/ECONOMY.md exactly.
 */

import { GAME_META } from '@cryptoduels/shared/constants/games';

export interface MockGame {
  readonly id: number;
  readonly name: string;
  readonly description: string;
  readonly iconName: string;
  readonly duration: string;
}

export interface MockTier {
  readonly id: number;
  readonly amount: string;
  readonly prizePool: string;
  readonly fee: string;
  readonly feeLabel: string;
  readonly feeBps: number;
}

export interface MockStats {
  readonly wins: number;
  readonly losses: number;
  readonly earnings: string;
  readonly playersOnline: number;
  readonly avgWaitTime: string;
}

// Icon names are mock-specific (Phosphor icon strings for ICON_MAP in GameCard).
// name/description/durationSeconds are derived from the shared GAME_META source of truth.
const GAME_ICONS: Record<number, string> = {
  0: 'CoinVertical',
  1: 'DiceFive',
  2: 'ArrowsDownUp',
  5: 'Sword',
};

export const MOCK_GAMES: readonly MockGame[] = Object.freeze(
  // Playable games only: retired ones never surface as lobby data
  // (docs/product/GAMES.md).
  Object.values(GAME_META)
    .filter((meta) => !meta.retired)
    .map((meta) => ({
      id: meta.id,
      name: meta.name,
      description: meta.description,
      iconName: GAME_ICONS[meta.id] ?? 'CoinVertical',
      duration: `~${meta.durationSeconds}s por duelo`,
    })),
);

// Amounts and prizes match docs/product/ECONOMY.md exactly. IDs are 1-indexed to match packages/shared/src/constants/tiers.ts
export const MOCK_TIERS: readonly MockTier[] = Object.freeze([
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
]);

// MOCK_STATS lives in mock-lobby.ts (behind assertMockMode guard) — not here.
