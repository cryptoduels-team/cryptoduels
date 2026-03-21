// Game plugin registry — will be populated as games are implemented
// Each game registers its plugin here during app initialization.

interface GamePluginStub {
  readonly id: number;
  readonly name: string;
}

export const gameRegistry = new Map<number, GamePluginStub>();
