/**
 * Fixture factories for BDD scenarios.
 *
 * Provides deterministic data builders so feature files never need to
 * manually construct players, duels, events, or WS messages.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { resolveTierId } from '../../apps/worker/tests/bdd-helpers.js';
import type { BDDPlayer } from '../../apps/worker/tests/bdd-helpers.js';

// ── Type exports ──────────────────────────────────────────────────────

export interface FixedDuelFixture {
  readonly id: string;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly prize: bigint;
  readonly gameType: GameType;
  readonly status: string;
}

export interface FixedChainEventFixture {
  readonly txHash: string;
  readonly logIndex: number;
  readonly blockNumber: bigint;
  readonly eventType: string;
}

export interface FixedWSMessageFixture {
  readonly type: string;
  readonly payload: Record<string, unknown>;
  readonly correlationId: string;
  readonly timestamp: number;
}

/**
 * Game board fixture for deterministic skill-game scenarios.
 *
 * Holds pieces, moves, and clocks so chess/pong scenarios can assert
 * game state without needing a real game engine.
 */
export interface FixedGameBoardFixture {
  readonly type: string;
  readonly pieces: string[][];
  readonly moves: Array<{ from: string; to: string }>;
  readonly whiteTime: number;
  readonly blackTime: number;
}

// ── Player fixture ────────────────────────────────────────────────────

/**
 * Create a player fixture with a deterministic address, tier, and balance.
 *
 * Usage:
 *   const player = makePlayerFixture().build('Alice', 'TIER_2', 100n);
 */
export function makePlayerFixture(): {
  build: (
    label: string,
    tierName?: string,
    balance?: bigint,
  ) => { player: BDDPlayer; label: string; balance: bigint };
} {
  return {
    build(label, tierName = 'TIER_1', balance = 100n) {
      const tierId = resolveTierId(tierName);
      const padded = label.padEnd(40, 'a').slice(0, 40);

      // TEST FIXTURE: label-based address for BDD scenarios.
      // Deterministic address from padded label — not a real wallet.
      const address = `0x${padded}` satisfies `0x${string}`;

      const player: BDDPlayer = { address, tierId, gameType: 0 as GameType };

      return { player, label, balance };
    },
  };
}

// ── Duel fixture ──────────────────────────────────────────────────────

/**
 * Create a duel fixture with deterministic participants, prize, and status.
 *
 * Usage:
 *   const duel = makeDuelFixture().build('duel-1', p1, p2, 50n, 0);
 */
export function makeDuelFixture(): {
  build: (
    id: string,
    player1: `0x${string}`,
    player2: `0x${string}`,
    prize?: bigint,
    gameType?: GameType,
    status?: string,
  ) => FixedDuelFixture;
} {
  return {
    build(id, player1, player2, prize = 50n, gameType = 0 as GameType, status = 'ACTIVE') {
      return { id, player1, player2, prize, gameType, status };
    },
  };
}

// ── Chain event fixture ───────────────────────────────────────────────

/**
 * Create an on-chain event fixture with transaction hash and block number.
 *
 * Usage:
 *   const event = makeChainEventFixture().build('DuelCreated', 55_000_000n);
 */
export function makeChainEventFixture(): {
  build: (
    eventType: string,
    blockNumber?: bigint,
  ) => FixedChainEventFixture;
} {
  return {
    build(eventType, blockNumber = 55_000_000n) {
      const padded = ('ff'.repeat(32)).padEnd(66, '0');
      return {
        txHash: '0x' + ('ee'.repeat(31)) + (blockNumber.toString(16).padStart(2, '0')),
        logIndex: 0,
        blockNumber,
        eventType,
      };
    },
  };
}

// ── WS message fixture ────────────────────────────────────────────────

/**
 * Create a WebSocket message fixture with correlation ID.
 *
 * Usage:
 *   const msg = makeWSMessageFixture().build('match', { tierId: 1 });
 */
let fixtureSeq = 0;

/** Generate a deterministic correlationId. */
function makeCorrelationId(): string {
  return `corr-${++fixtureSeq}`;
}

export function makeWSMessageFixture(): {
  build: (type: string, payload?: Record<string, unknown>) => FixedWSMessageFixture;
} {
  return {
    build(type, payload = {}) {
      return {
        type,
        payload,
        correlationId: makeCorrelationId(),
        timestamp: Date.now(),
      };
    },
  };
}

// ── Chess board fixture ──────────────────────────────────────────────

/**
 * Create a chess board fixture for skill-game scenarios.
 *
 * Usage:
 *   const board = makeGameBoardFixture().forChess();
 */
export function makeGameBoardFixture(): {
  forChess: (moves?: Array<{ from: string; to: string }>) => FixedGameBoardFixture;
  forPong: () => FixedGameBoardFixture;
} {
  const defaultPieces: string[][] = [
    ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
    ['p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
    ['', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', ''],
    ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
    ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'],
  ];

  return {
    forChess(moves: Array<{ from: string; to: string }> = []) {
      return {
        type: 'chess',
        pieces: defaultPieces.slice(),
        moves: moves.slice(),
        whiteTime: 600,
        blackTime: 600,
      };
    },
    forPong() {
      return {
        type: 'pong',
        pieces: [
          ['0', '', '', ''],
          ['', 'ball', '', ''],
          ['', '', '', ''],
        ],
        moves: [],
        whiteTime: 600,
        blackTime: 600,
      };
    },
  };
}