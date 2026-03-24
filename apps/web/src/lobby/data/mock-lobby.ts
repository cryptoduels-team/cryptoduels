import { assertMockMode } from '@/shared/lib/env';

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

export const MOCK_GAMES: MockGame[] = [
  {
    id: 0,
    name: 'Coin Flip',
    description: 'Cara o cruz. Azar puro, resultado instantáneo.',
    iconName: 'CoinVertical',
    duration: '~8s por duelo',
  },
  {
    id: 1,
    name: 'Dice Roll',
    description: 'Lanza el dado. El número más alto gana.',
    iconName: 'DiceFive',
    duration: '~9s por duelo',
  },
  {
    id: 2,
    name: 'Higher / Lower',
    description: 'Saca un número del 1–100. El más alto gana.',
    iconName: 'ArrowsDownUp',
    duration: '~8s por duelo',
  },
];

// Amounts and prizes match docs/ECONOMY.md exactly. IDs are 1-indexed to match packages/shared/src/constants/tiers.ts
export const MOCK_TIERS: MockTier[] = [
  { id: 1, amount: '1.00', prizePool: '1.90', fee: '0.10', feeLabel: '5% fee', feeBps: 500 },
  { id: 2, amount: '5.00', prizePool: '9.60', fee: '0.40', feeLabel: '4% fee', feeBps: 400 },
  { id: 3, amount: '10.00', prizePool: '19.30', fee: '0.70', feeLabel: '3.5% fee', feeBps: 350 },
  { id: 4, amount: '25.00', prizePool: '48.50', fee: '1.50', feeLabel: '3% fee', feeBps: 300 },
  { id: 5, amount: '50.00', prizePool: '97.50', fee: '2.50', feeLabel: '2.5% fee', feeBps: 250 },
  { id: 6, amount: '100.00', prizePool: '196.00', fee: '4.00', feeLabel: '2% fee', feeBps: 200 },
];

export const MOCK_STATS: MockStats = {
  wins: 12,
  losses: 8,
  earnings: '145.50',
  playersOnline: 47,
  avgWaitTime: '~12s',
};
