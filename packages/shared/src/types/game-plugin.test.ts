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

  it('returns p1 when seed is even', () => {
    expect(plugin.resolve(2n, P1, P2)).toBe(P1);
  });

  it('returns p2 when seed is odd', () => {
    expect(plugin.resolve(3n, P1, P2)).toBe(P2);
  });

  it('returns p1 when seed is 0', () => {
    expect(plugin.resolve(0n, P1, P2)).toBe(P1);
  });
});

describe('DicePlugin', () => {
  const plugin = new DicePlugin();

  it('has gameType DICE', () => {
    expect(plugin.gameType).toBe(GameType.DICE);
  });

  it('returns p1 when d1 > d2', () => {
    expect(plugin.resolve(5n, P1, P2)).toBe(P1);
  });

  it('returns p2 when d1 < d2', () => {
    expect(plugin.resolve(1280n, P1, P2)).toBe(P2);
  });

  it('uses tiebreaker on tie', () => {
    const result = plugin.resolve(0n, P1, P2);
    expect([P1, P2]).toContain(result);
  });
});

describe('HigherLowerPlugin', () => {
  const plugin = new HigherLowerPlugin();

  it('has gameType HIGHER_LOWER', () => {
    expect(plugin.gameType).toBe(GameType.HIGHER_LOWER);
  });

  it('returns p1 when v1 > v2', () => {
    expect(plugin.resolve(50n, P1, P2)).toBe(P1);
  });

  it('returns p2 when v1 < v2', () => {
    expect(plugin.resolve(12800n, P1, P2)).toBe(P2);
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

  it('resolves coin flip correctly', () => {
    const registry = createDefaultRegistry();
    expect(registry.resolve(GameType.COIN_FLIP, 2n, P1, P2)).toBe(P1);
    expect(registry.resolve(GameType.COIN_FLIP, 3n, P1, P2)).toBe(P2);
  });

  it('resolves dice correctly', () => {
    const registry = createDefaultRegistry();
    const result = registry.resolve(GameType.DICE, 5n, P1, P2);
    expect([P1, P2]).toContain(result);
  });

  it('resolves higher-lower correctly', () => {
    const registry = createDefaultRegistry();
    expect(registry.resolve(GameType.HIGHER_LOWER, 50n, P1, P2)).toBe(P1);
  });
});
