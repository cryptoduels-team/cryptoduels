export const queryKeys = {
  wallet: {
    all: ['wallet'] as const,
    balance: (address: string) => ['wallet', 'balance', address] as const,
    escrow: (address: string) => ['wallet', 'escrow', address] as const,
    allowance: (address: string) => ['wallet', 'allowance', address] as const,
  },

  duels: {
    all: ['duels'] as const,
    active: (address: string) => ['duels', 'active', address] as const,
    detail: (duelId: string) => ['duels', 'detail', duelId] as const,
    history: (address: string, filters?: Record<string, unknown>) =>
      ['duels', 'history', address, filters] as const,
  },

  transactions: {
    all: ['transactions'] as const,
    list: (address: string) => ['transactions', 'list', address] as const,
  },

  config: {
    all: ['config'] as const,
    feeTiers: () => ['config', 'feeTiers'] as const,
    supportedGames: () => ['config', 'supportedGames'] as const,
  },

  chain: {
    all: ['blockNumber'] as const,
    safeBlock: (chainId: number) => ['blockNumber', 'safe', chainId] as const,
  },
} as const;
