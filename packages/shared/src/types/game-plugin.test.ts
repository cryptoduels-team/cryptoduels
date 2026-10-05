import { describe, expect, it } from 'vitest';
import { GameType } from './duel.js';
import {
  CoinFlipPlugin,
  createDefaultRegistry,
  DicePlugin,
  GamePluginRegistry,
  HigherLowerPlugin,
  RockPaperScissorsPlugin,
  UnregisteredGameTypeError,
} from './game-plugin.js';

const P1 = '0x1111111111111111111111111111111111111111' as const;
const P2 = '0x2222222222222222222222222222222222222222' as const;

/** Run fn and return the thrown value (undefined when nothing was thrown). */
function captureError(fn: () => unknown): unknown {
  try {
    fn();
    return undefined;
  } catch (err) {
    return err;
  }
}

describe('CoinFlipPlugin', () => {
  const plugin = new CoinFlipPlugin();

  it('has gameType COIN_FLIP', () => {
    expect(plugin.gameType).toBe(GameType.COIN_FLIP);
  });

  // No ties: bit 0 is the face, bit 8 decides who holds it, the holder wins,
  // and the side each player was assigned must always agree with the face.
  it('awards the win to the player holding the face that came up', () => {
    for (const seed of [0n, 1n, 2n, 3n, 255n, 256n, 257n, 2n ** 256n - 1n]) {
      const [p1Side, p2Side] = plugin.getAssignment(seed);
      const face = seed % 2n;
      const winner = plugin.resolve(seed, P1, P2);
      expect(p1Side).not.toBe(p2Side);
      expect(winner === P1 ? p1Side : p2Side).toBe(face);
    }
  });

  it('lets either player win, depending on who holds the face', () => {
    const winners = new Set([0n, 1n, 256n, 257n].map((s) => plugin.resolve(s, P1, P2)));
    expect(winners.size).toBe(2);
  });
});

describe('DicePlugin', () => {
  const plugin = new DicePlugin();

  it('has gameType DICE', () => {
    expect(plugin.gameType).toBe(GameType.DICE);
  });

  // The pair is drawn distinct, so there is no tie to break: the higher roll wins.
  it('awards the win to the higher roll, never to an equal one', () => {
    for (const seed of [0n, 5n, 29n, 30n, 1280n, 2n ** 256n - 1n]) {
      const [p1Val, p2Val] = plugin.getAssignment(seed);
      expect(p1Val).not.toBe(p2Val);
      expect(plugin.resolve(seed, P1, P2)).toBe(p1Val > p2Val ? P1 : P2);
    }
  });

  it('lets either player win', () => {
    const winners = new Set([0n, 1n, 2n, 3n, 4n, 5n].map((s) => plugin.resolve(s, P1, P2)));
    expect(winners.size).toBe(2);
  });
});

describe('HigherLowerPlugin', () => {
  const plugin = new HigherLowerPlugin();

  it('has gameType HIGHER_LOWER', () => {
    expect(plugin.gameType).toBe(GameType.HIGHER_LOWER);
  });

  it('awards the win to the higher value, never to an equal one', () => {
    for (const seed of [0n, 50n, 99n, 9900n, 12800n, 2n ** 256n - 1n]) {
      const [p1Val, p2Val] = plugin.getAssignment(seed);
      expect(p1Val).not.toBe(p2Val);
      expect(plugin.resolve(seed, P1, P2)).toBe(p1Val > p2Val ? P1 : P2);
    }
  });

  it('lets either player win', () => {
    const winners = new Set([0n, 1n, 99n, 100n].map((s) => plugin.resolve(s, P1, P2)));
    expect(winners.size).toBe(2);
  });
});

describe('RockPaperScissorsPlugin', () => {
  const plugin = new RockPaperScissorsPlugin();

  it('has gameType ROCK_PAPER_SCISSORS', () => {
    expect(plugin.gameType).toBe(GameType.ROCK_PAPER_SCISSORS);
  });

  // 0=rock, 1=paper, 2=scissors (JD B1: single mapping, matches the winner
  // table below). Paper beats rock, rock beats scissors, scissors beats paper. distinctPair(seed, 3) produces 6 ordered pairs
  // (a,b) with a!=b from {0,1,2}. Value assignment: p1Val = a, p2Val = b.
  describe('fairness: values, pairs, and winner table', () => {
    it('always assigns values in [0,3) and never equal, over a large deterministic sample', () => {
      const seeds = [...Array.from({ length: 500 }, (_, i) => BigInt(i)), 0n, 1n, 2n ** 256n - 1n];
      for (const seed of seeds) {
        const [p1Val, p2Val] = plugin.getAssignment(seed);
        expect(p1Val).toBeGreaterThanOrEqual(0n);
        expect(p1Val).toBeLessThan(3n);
        expect(p2Val).toBeGreaterThanOrEqual(0n);
        expect(p2Val).toBeLessThan(3n);
        expect(p1Val).not.toBe(p2Val);
      }
    });

    it('all six ordered pairs appear exactly once in each period of 6 consecutive seeds', () => {
      const allPairs: [bigint, bigint][] = [
        [0n, 1n],
        [0n, 2n],
        [1n, 0n],
        [1n, 2n],
        [2n, 0n],
        [2n, 1n],
      ];

      function periodKey(p: [bigint, bigint]): string {
        return `${p[0]},${p[1]}`;
      }

      // Period 1: seeds 0..5
      const periodA = new Map<string, number>();
      for (let i = 0; i < 6; i++) {
        const [p1Val, p2Val] = plugin.getAssignment(BigInt(i));
        const key = periodKey([p1Val, p2Val]);
        periodA.set(key, (periodA.get(key) ?? 0) + 1);
      }
      for (const expected of allPairs) {
        const key = periodKey(expected);
        expect(periodA.get(key)).toBe(1);
      }
      expect(periodA.size).toBe(6);

      // Period 2: seeds 1000..1005 (distant separation)
      const periodB = new Map<string, number>();
      for (let i = 0; i < 6; i++) {
        const [p1Val, p2Val] = plugin.getAssignment(BigInt(1000 + i));
        const key = periodKey([p1Val, p2Val]);
        periodB.set(key, (periodB.get(key) ?? 0) + 1);
      }
      for (const expected of allPairs) {
        const key = periodKey(expected);
        expect(periodB.get(key)).toBe(1);
      }
      expect(periodB.size).toBe(6);
    });

    it('resolves the correct winner for every one of the six ordered pairs', () => {
      // Value assignment: 0=rock, 1=paper, 2=scissors.
      // rock(0) beats scissors(2), paper(1) beats rock(0), scissors(2) beats paper(1).
      // Seed index 0..5 maps to the six distinct pairs via distinctPair(seed, 3):
      //   0:(0,1)  1:(0,2)  2:(1,0)  3:(1,2)  4:(2,0)  5:(2,1)
      // Each seed is the period index so distinctPair maps 1-to-1.
      const expected: [bigint, bigint, `0x${string}`][] = [
        [0n, 1n, P2], // rock(0) vs paper(1)    -> paper wins -> P2
        [0n, 2n, P1], // rock(0) vs scissors(2) -> rock wins  -> P1
        [1n, 0n, P1], // paper(1) vs rock(0)   -> paper wins -> P1
        [1n, 2n, P2], // paper(1) vs scissors(2) -> scissors wins -> P2
        [2n, 0n, P2], // scissors(2) vs rock(0)  -> rock wins  -> P2
        [2n, 1n, P1], // scissors(2) vs paper(1) -> scissors wins -> P1
      ];
      for (let i = 0; i < 6; i++) {
        const [expectedP1Val, expectedP2Val, expectedWinner] = expected[i];
        const [p1Val, p2Val] = plugin.getAssignment(BigInt(i));
        expect(p1Val).toBe(expectedP1Val);
        expect(p2Val).toBe(expectedP2Val);
        expect(plugin.resolve(BigInt(i), P1, P2)).toBe(expectedWinner);
      }
    });

    it('each player wins exactly 3 of the 6 pairs', () => {
      let p1Wins = 0;
      let p2Wins = 0;
      for (let i = 0; i < 6; i++) {
        plugin.getAssignment(BigInt(i));
        const winner = plugin.resolve(BigInt(i), P1, P2);
        if (winner === P1) p1Wins++;
        else p2Wins++;
      }
      expect(p1Wins).toBe(3);
      expect(p2Wins).toBe(3);
    });
  });
});

describe('GamePluginRegistry', () => {
  it('resolves via registered plugin', () => {
    const registry = new GamePluginRegistry();
    registry.register(new CoinFlipPlugin());
    expect(registry.resolve(GameType.COIN_FLIP, 2n, P1, P2)).toBe(P1);
  });

  it('throws when no plugin registered for game type', () => {
    const registry = new GamePluginRegistry();
    expect(() => registry.resolve(GameType.DICE, 1n, P1, P2)).toThrow(
      'No plugin registered for game type',
    );
  });

  it('throws when registering duplicate plugin', () => {
    const registry = new GamePluginRegistry();
    registry.register(new CoinFlipPlugin());
    expect(() => registry.register(new CoinFlipPlugin())).toThrow('already registered');
  });

  it('has() returns true for registered plugins', () => {
    const registry = new GamePluginRegistry();
    registry.register(new CoinFlipPlugin());
    expect(registry.has(GameType.COIN_FLIP)).toBe(true);
    expect(registry.has(GameType.DICE)).toBe(false);
  });
});

describe('createDefaultRegistry', () => {
  it('has plugins for all instant games', () => {
    const registry = createDefaultRegistry();
    expect(registry.has(GameType.COIN_FLIP)).toBe(true);
    expect(registry.has(GameType.DICE)).toBe(true);
    expect(registry.has(GameType.HIGHER_LOWER)).toBe(true);
    expect(registry.has(GameType.ROCK_PAPER_SCISSORS)).toBe(true);
  });

  it('exposes each registered plugin via get()', () => {
    const registry = createDefaultRegistry();
    expect(registry.get(GameType.COIN_FLIP).gameType).toBe(GameType.COIN_FLIP);

    const thrown = captureError(() => registry.get(GameType.CHESS as never));
    expect(thrown).toBeInstanceOf(UnregisteredGameTypeError);
    // The typed payload carries the offending game type (R3-get-throw).
    expect((thrown as UnregisteredGameTypeError).gameType).toBe(GameType.CHESS as never);
  });

  it('resolves every instant game without ever assigning the same value twice', () => {
    const registry = createDefaultRegistry();
    for (const gameType of [
      GameType.COIN_FLIP,
      GameType.DICE,
      GameType.HIGHER_LOWER,
      GameType.ROCK_PAPER_SCISSORS,
    ]) {
      for (const seed of [0n, 1n, 2n, 3n, 50n, 256n, 9900n, 2n ** 256n - 1n]) {
        const [first, second] = registry.getAssignment(gameType, seed);
        expect(first).not.toBe(second);
        const winner = registry.resolve(gameType, seed, P1, P2);
        expect([P1, P2]).toContain(winner);
      }
    }
  });

  // Single-source win rule: resolve() must be exactly getAssignment() +
  // winnerFromAssignment() — the two views of the win rule are glued
  // structurally, so the golden seed test cross-checks via the plugin's own
  // rule instead of a reimplementation.
  it('resolve() derives from winnerFromAssignment() for every registered plugin', () => {
    const registry = createDefaultRegistry();
    for (const gameType of [
      GameType.COIN_FLIP,
      GameType.DICE,
      GameType.HIGHER_LOWER,
      GameType.ROCK_PAPER_SCISSORS,
    ]) {
      const plugin = registry.get(gameType);
      for (const seed of [0n, 1n, 2n, 3n, 255n, 256n, 9900n, 2n ** 256n - 1n]) {
        const [p1Value, p2Value] = plugin.getAssignment(seed);
        const rule = plugin.winnerFromAssignment(seed, p1Value, p2Value);
        expect(['p1', 'p2']).toContain(rule);
        expect(registry.resolve(gameType, seed, P1, P2)).toBe(rule === 'p1' ? P1 : P2);
      }
    }
  });
});
