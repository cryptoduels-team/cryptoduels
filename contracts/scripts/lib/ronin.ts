import type { Chain } from 'viem';

// Ronin mainnet chain definition.
export const ronin: Chain = {
  id: 2020,
  name: 'Ronin Mainnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://api.roninchain.com/rpc'] },
  },
};
