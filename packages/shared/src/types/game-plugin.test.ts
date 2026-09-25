import { describe, expect, it } from 'vitest';
import { GameType } from './duel.js';
import {
  CoinFlipPlugin,
  createDefaultRegistry,
  DicePlugin,
  GamePluginRegistry,
  HigherLowerPlugin,
} from './game-plugin.js';

const P1 = '0x1111111111111111111111111111111111111111' as const;
const P2 = '0x2222222222222222222222222222222222222222' as const;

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
  });

  it('resolves every instant game without ever assigning the same value twice', () => {
    const registry = createDefaultRegistry();
    for (const gameType of [GameType.COIN_FLIP, GameType.DICE, GameType.HIGHER_LOWER]) {
      for (const seed of [0n, 1n, 2n, 3n, 50n, 256n, 9900n, 2n ** 256n - 1n]) {
        const [first, second] = registry.getAssignment(gameType, seed);
        expect(first).not.toBe(second);
        const winner = registry.resolve(gameType, seed, P1, P2);
        expect([P1, P2]).toContain(winner);
      }
    }
  });
});
