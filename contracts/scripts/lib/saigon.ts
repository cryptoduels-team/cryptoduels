import type { Chain } from 'viem';

// Multicall3 is deployed at the canonical deterministic address on Saigon
// (verified on-chain: 3808 bytes of code). Declaring it here lets viem batch
// reads through `publicClient.multicall` instead of one `eth_call` per item —
// the difference between ~1 RPC round-trip and N for a scan over the duel
// counter, which matters as the counter grows past a few hundred.
export const MULTICALL3_ADDRESS = '0xcA11bde05977b3631167028862bE2a173976CA11' as const;

// Single source of truth for the Saigon testnet chain definition.
// Extracted from 32 inline copies across contracts/scripts/ (Engram #5361).
export const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://saigon-testnet.roninchain.com/rpc'] },
  },
  contracts: {
    multicall3: { address: MULTICALL3_ADDRESS },
  },
};
