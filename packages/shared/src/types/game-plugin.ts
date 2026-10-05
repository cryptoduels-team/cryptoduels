import { GameType } from './duel';

/** Which dueler wins — nominal alias so the win rule never degrades to naked strings. */
export type WinnerSide = 'p1' | 'p2';

/** Labeled assignment tuple: p1's value first, p2's second — never swap. */
export type DuelAssignment = [p1Value: bigint, p2Value: bigint];

/** Thrown when a duel game type has no registered plugin. */
export class UnregisteredGameTypeError extends Error {
  readonly gameType: number;

  constructor(gameType: number) {
    super(`No plugin registered for game type: ${gameType}`);
    this.name = 'UnregisteredGameTypeError';
    this.gameType = gameType;
  }
}

export interface GamePlugin {
  readonly gameType: GameType;
  /**
   * Single source of the per-game win rule: which dueler wins given the seed
   * and the seed-derived assignment. `resolve()` is structurally derived from
   * this — never reimplement the rule outside the plugin.
   */
  winnerFromAssignment(seed: bigint, p1Value: bigint, p2Value: bigint): WinnerSide;
  resolve(seed: bigint, player1: `0x${string}`, player2: `0x${string}`): `0x${string}`;
  getAssignment(seed: bigint): DuelAssignment;
}

/** Derive resolve() from the plugin's own win rule — the only glue allowed. */
function resolveViaPlugin(
  plugin: GamePlugin,
  seed: bigint,
  p1: `0x${string}`,
  p2: `0x${string}`,
): `0x${string}` {
  const [p1Value, p2Value] = plugin.getAssignment(seed);
  return plugin.winnerFromAssignment(seed, p1Value, p2Value) === 'p1' ? p1 : p2;
}

/**
 * Construct a disjoint pair (a, b) where a != b.
 * Mirrors GameResolver._distinctPair so the TypeScript implementation
 * is mathematically identical to the on-chain logic.
 */
/**
 * Construct a disjoint pair (a, b) where a != b — mathematically identical to
 * GameResolver._distinctPair on-chain. Maps seed % (options*(options-1)) onto
 * the ordered-pair bijection so every (a,b), a!=b, appears exactly once per
 * period of options*(options-1) seeds.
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

  // The holder wins: bit 8 of the seed picks who holds the face from bit 0.
  // Assignment values (the faces) do NOT decide the winner.
  winnerFromAssignment(seed: bigint, _p1Value: bigint, _p2Value: bigint): WinnerSide {
    return (seed >> 8n) % 2n === 0n ? 'p1' : 'p2';
  }

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    return resolveViaPlugin(this, seed, p1, p2);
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

  // distinctPair guarantees no tie: the higher roll wins.
  winnerFromAssignment(_seed: bigint, p1Value: bigint, p2Value: bigint): WinnerSide {
    return p1Value > p2Value ? 'p1' : 'p2';
  }

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    return resolveViaPlugin(this, seed, p1, p2);
  }

  getAssignment(seed: bigint): [bigint, bigint] {
    return distinctPair(seed, 6n);
  }
}

export class HigherLowerPlugin implements GamePlugin {
  readonly gameType = GameType.HIGHER_LOWER;

  // distinctPair guarantees no tie: the higher value wins.
  winnerFromAssignment(_seed: bigint, p1Value: bigint, p2Value: bigint): WinnerSide {
    return p1Value > p2Value ? 'p1' : 'p2';
  }

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    return resolveViaPlugin(this, seed, p1, p2);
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

  // Cyclic mod-3 relation, NOT numeric comparison: p1 wins when
  // (p1Val - p2Val + 3) % 3 === 1, encoding rock > scissors > paper > rock.
  winnerFromAssignment(_seed: bigint, p1Value: bigint, p2Value: bigint): WinnerSide {
    return (p1Value - p2Value + 3n) % 3n === 1n ? 'p1' : 'p2';
  }

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    return resolveViaPlugin(this, seed, p1, p2);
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
    if (!plugin) throw new UnregisteredGameTypeError(gameType);
    return plugin.resolve(seed, p1, p2);
  }

  getAssignment(gameType: GameType, seed: bigint): DuelAssignment {
    const plugin = this.plugins.get(gameType);
    if (!plugin) throw new UnregisteredGameTypeError(gameType);
    return plugin.getAssignment(seed);
  }

  has(gameType: GameType): boolean {
    return this.plugins.has(gameType);
  }

  /** The registered plugin for a duel game type — throws if unregistered. */
  get(gameType: GameType): GamePlugin {
    const plugin = this.plugins.get(gameType);
    if (!plugin) throw new UnregisteredGameTypeError(gameType);
    return plugin;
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
