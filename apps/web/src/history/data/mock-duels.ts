import { assertMockMode } from '@/shared/lib/env';
import type { DuelRecord, HistoryStats } from './types';

// @security Mock data must never execute in production.
assertMockMode('mock-duels');

/**
 * Mock duels — frame 10 aligned.
 *
 * Rules (SPEC §5 / L8):
 *  - No PPT (rock-paper-scissors) — retired 2026-10-25.
 *  - Game names match GAME_META / design: "Cara o cruz", "Dados", "Mayor o menor".
 *  - Rival column always shows a name or truncated address.
 */
export const MOCK_DUELS: DuelRecord[] = [
  {
    id: '1F4A',
    gameId: 'coin-flip',
    gameName: 'Cara o cruz',
    tier: 3,
    opponent: '0xB2e1A3C84b91F5d8E4c29D0f6A3b7E2d4c7D9F1a',
    opponentShort: '0xB2e1...4c7D',
    result: 'won',
    amount: '9.60',
    relativeTime: 'Hace 2 horas',
    txHash: '0xabc1000000000000000000000000000000000000000000000000000000000001',
  },
  {
    id: '1F49',
    gameId: 'dice-roll',
    gameName: 'Dados',
    tier: 2,
    opponent: '0x91aF3D2E8B4c7F1A5d9E3b6C2a8F0d4E2e8B5c3d',
    opponentShort: '0x91aF...2e8B',
    result: 'lost',
    amount: '5.00',
    relativeTime: 'Hace 3 horas',
    txHash: '0xabc2000000000000000000000000000000000000000000000000000000000002',
  },
  {
    id: '1F48',
    gameId: 'higher-lower',
    gameName: 'Mayor o menor',
    tier: 1,
    opponent: '0xC3d4E5F6A7b8C9D0e1F2a3B4c5D6e7F8A7b8C9D0',
    opponentShort: '0xC3d4...7f1A',
    result: 'won',
    amount: '19.30',
    relativeTime: 'Hace 5 horas',
    txHash: '0xabc3000000000000000000000000000000000000000000000000000000000003',
  },
  {
    id: '1F47',
    gameId: 'coin-flip',
    gameName: 'Cara o cruz',
    tier: 3,
    opponent: '0x58eBF4A2D1C3E5B7f9D0A2b4C6d8E0f2A4b6C8d0',
    opponentShort: '0x58eB...9c3D',
    result: 'won',
    amount: '1.90',
    relativeTime: 'Hace 8 horas',
    txHash: '0xabc4000000000000000000000000000000000000000000000000000000000004',
  },
  {
    id: '1F46',
    gameId: 'dice-roll',
    gameName: 'Dados',
    tier: 1,
    opponent: '0xA7f2B3C4D5E6F7A8b9C0d1E2f3A4b5C6d7E8f9A0',
    opponentShort: '0xA7f2...4b6E',
    result: 'lost',
    amount: '25.00',
    relativeTime: 'Hace 1 d',
    txHash: '0xabc5000000000000000000000000000000000000000000000000000000000005',
  },
  {
    id: '1F45',
    gameId: 'higher-lower',
    gameName: 'Mayor o menor',
    tier: 2,
    opponent: '0x2cD8E9F0A1B2c3D4e5F6a7B8c9D0e1F2a3B4c5D6',
    opponentShort: '0x2cD8...5a9F',
    result: 'won',
    amount: '48.50',
    relativeTime: 'Hace 1 d',
    txHash: '0xabc6000000000000000000000000000000000000000000000000000000000006',
  },
  {
    id: '1F44',
    gameId: 'coin-flip',
    gameName: 'Cara o cruz',
    tier: 3,
    opponent: '0x6fA3B4C5D6E7F8a9B0c1D2e3F4a5B6c7D8e9F0a1',
    opponentShort: '0x6fA3...1e7B',
    result: 'won',
    amount: '9.60',
    relativeTime: 'Hace 2 d',
    txHash: '0xabc8000000000000000000000000000000000000000000000000000000000008',
  },
  {
    id: '1F43',
    gameId: 'dice-roll',
    gameName: 'Dados',
    tier: 5,
    opponent: '0x9a00b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8',
    opponentShort: '0x9a00...f7a8',
    result: 'won',
    amount: '96.00',
    relativeTime: 'Hace 1 sem',
    txHash: '0xabcf00000000000000000000000000000000000000000000000000000000000f',
  },
];

export const MOCK_HISTORY_STATS: HistoryStats = {
  totalDuels: 248,
  wins: 165,
  losses: 83,
  winRate: '66,7%',
  volumeNet: 312.4,
  volumeUsdc: '2.846,00',
};
