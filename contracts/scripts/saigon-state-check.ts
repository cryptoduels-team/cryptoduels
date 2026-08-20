import { createPublicClient, http } from 'viem';

const saigon = {
  id: 202601,
  name: 'Saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
} as const;
const client = createPublicClient({ chain: saigon, transport: http() });
const head = await client.getBlock();
const past = await client.getBlock({ blockNumber: head.number - 100n });
const dt = Number(head.timestamp - past.timestamp) / 100;
const cur = Number(head.number);
console.log('Current block:', cur, 'block time:', dt.toFixed(2), 's/block');
const d81 = cur - 49864182;
const d82 = cur - 49865658;
console.log(`Duel #81: ${d81} blocks elapsed (${((d81 * dt) / 60).toFixed(1)} min)`);
console.log(`Duel #82: ${d82} blocks elapsed (${((d82 * dt) / 60).toFixed(1)} min)`);
console.log('New emergencyTimeoutBlocks: 300 (10 min @ 2s)');
console.log(`#81 cancelable? ${d81 >= 300} | #82 cancelable? ${d82 >= 300}`);
