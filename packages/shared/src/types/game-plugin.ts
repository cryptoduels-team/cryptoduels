import { GameType } from './duel.js';

export interface GamePlugin {
  readonly gameType: GameType;
  resolve(seed: bigint, player1: `0x${string}`, player2: `0x${string}`): `0x${string}`;
  getAssignment(seed: bigint): [bigint, bigint]; // [p1Value, p2Value]
}

/**
 * Construct a disjoint pair (a, b) where a != b.
 * Mirrors GameResolver._distinctPair so the TypeScript implementation
 * is mathematically identical to the on-chain logic.
 */
function distinctPair(seed: bigint, options: bigint): [bigint, bigint] {
  const pairs = options * (options - 1n);
  const n = seed % pairs;
  const first = n / (options - 1n);
  let second = n % (options - 1n);
  if (second >= first) {
    second += 1n;
  }
  return [first, second];
}

export class CoinFlipPlugin implements GamePlugin {
  readonly gameType = GameType.COIN_FLIP;

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    return (seed >> 8n) % 2n === 0n ? p1 : p2;
  }

  getAssignment(seed: bigint): [bigint, bigint] {
    const face = seed % 2n;
    const holder = (seed >> 8n) % 2n;
    if (holder === 0n) {
      return [face, face === 0n ? 1n : 0n];
    }
    return [face === 0n ? 1n : 0n, face];
  }
}

export class DicePlugin implements GamePlugin {
  readonly gameType = GameType.DICE;

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    const [p1Val, p2Val] = distinctPair(seed, 6n);
    return p1Val > p2Val ? p1 : p2;
  }

  getAssignment(seed: bigint): [bigint, bigint] {
    return distinctPair(seed, 6n);
  }
}

export class HigherLowerPlugin implements GamePlugin {
  readonly gameType = GameType.HIGHER_LOWER;

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    const [p1Val, p2Val] = distinctPair(seed, 100n);
    return p1Val > p2Val ? p1 : p2;
  }

  getAssignment(seed: bigint): [bigint, bigint] {
    return distinctPair(seed, 100n);
  }
}

/**
 * Rock-Paper-Scissors: system-assigned, no player choice.
 *
 * Uses _distinctPair(seed, 3) on-chain so p1 and p2 always get different
 * elements — ties are structurally impossible.
 *
 * Winner rule: p1 wins when (p1 - p2 + 3) % 3 === 1, which encodes the
 * classic relation: rock beats scissors (1-0=1), scissors beats paper (2-1=1),
 * paper beats rock (0-2+3=1).
 */
export class RockPaperScissorsPlugin implements GamePlugin {
  readonly gameType = GameType.ROCK_PAPER_SCISSORS;

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    const [p1Val, p2Val] = distinctPair(seed, 3n);
    // p1 wins when (p1Val - p2Val + 3) % 3 === 1
    return (p1Val - p2Val + 3n) % 3n === 1n ? p1 : p2;
  }

  getAssignment(seed: bigint): [bigint, bigint] {
    return distinctPair(seed, 3n);
  }
}

export class GamePluginRegistry {
  private readonly plugins = new Map<GameType, GamePlugin>();

  register(plugin: GamePlugin): void {
    if (this.plugins.has(plugin.gameType)) {
      throw new Error(`Plugin already registered for game type: ${plugin.gameType}`);
    }
    this.plugins.set(plugin.gameType, plugin);
  }

  resolve(gameType: GameType, seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    const plugin = this.plugins.get(gameType);
    if (!plugin) throw new Error(`No plugin registered for game type: ${gameType}`);
    return plugin.resolve(seed, p1, p2);
  }

  getAssignment(gameType: GameType, seed: bigint): [bigint, bigint] {
    const plugin = this.plugins.get(gameType);
    if (!plugin) throw new Error(`No plugin registered for game type: ${gameType}`);
    return plugin.getAssignment(seed);
  }

  has(gameType: GameType): boolean {
    return this.plugins.has(gameType);
  }
}

export function createDefaultRegistry(): GamePluginRegistry {
  const registry = new GamePluginRegistry();
  registry.register(new CoinFlipPlugin());
  registry.register(new DicePlugin());
  registry.register(new HigherLowerPlugin());
  registry.register(new RockPaperScissorsPlugin());
  return registry;
}
