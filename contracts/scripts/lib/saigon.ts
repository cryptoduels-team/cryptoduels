import type { Chain } from 'viem';

// Single source of truth for the Saigon testnet chain definition.
// Extracted from 32 inline copies across contracts/scripts/ (Engram #5361).
export const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://saigon-testnet.roninchain.com/rpc'] },
  },
};
