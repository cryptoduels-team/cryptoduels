import { GameType } from './duel.js'

export interface GamePlugin {
  readonly gameType: GameType
  resolve(seed: bigint, player1: `0x${string}`, player2: `0x${string}`): `0x${string}`
}

export class CoinFlipPlugin implements GamePlugin {
  readonly gameType = GameType.COIN_FLIP as const

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    return seed % 2n === 0n ? p1 : p2
  }
}

export class DicePlugin implements GamePlugin {
  readonly gameType = GameType.DICE as const

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    const d1 = (seed % 6n) + 1n
    const d2 = ((seed >> 8n) % 6n) + 1n
    if (d1 !== d2) return d1 > d2 ? p1 : p2
    return (seed >> 16n) % 2n === 0n ? p1 : p2
  }
}

export class HigherLowerPlugin implements GamePlugin {
  readonly gameType = GameType.HIGHER_LOWER as const

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    const v1 = (seed % 100n) + 1n
    const v2 = ((seed >> 8n) % 100n) + 1n
    if (v1 !== v2) return v1 > v2 ? p1 : p2
    return (seed >> 16n) % 2n === 0n ? p1 : p2
  }
}

export class GamePluginRegistry {
  private readonly plugins = new Map<GameType, GamePlugin>()

  register(plugin: GamePlugin): void {
    if (this.plugins.has(plugin.gameType)) {
      throw new Error(`Plugin already registered for game type: ${plugin.gameType}`)
    }
    this.plugins.set(plugin.gameType, plugin)
  }

  resolve(gameType: GameType, seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    const plugin = this.plugins.get(gameType)
    if (!plugin) throw new Error(`No plugin registered for game type: ${gameType}`)
    return plugin.resolve(seed, p1, p2)
  }

  has(gameType: GameType): boolean {
    return this.plugins.has(gameType)
  }
}

export function createDefaultRegistry(): GamePluginRegistry {
  const registry = new GamePluginRegistry()
  registry.register(new CoinFlipPlugin())
  registry.register(new DicePlugin())
  registry.register(new HigherLowerPlugin())
  return registry
}
