import { type Address, createPublicClient, http, parseAbiItem } from 'viem';

const saigon = {
  id: 202601,
  name: 'Saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
} as const;
const PROXY: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const VRF_COORDINATOR: Address = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';

const client = createPublicClient({ chain: saigon, transport: http() });

// Get blocks of recent duels via DuelCreated event
const head = await client.getBlockNumber();
const fromBlock = head - 10000n; // last ~5.5h

console.log(`Scanning blocks ${fromBlock} → ${head} on vault ${PROXY}`);
const created = await client.getLogs({
  address: PROXY,
  event: parseAbiItem(
    'event DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint8 tier, uint256 amount)',
  ),
  fromBlock,
  toBlock: head,
});
const resolved = await client.getLogs({
  address: PROXY,
  event: parseAbiItem(
    'event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee)',
  ),
  fromBlock,
  toBlock: head,
});

console.log(`\nDuelCreated events: ${created.length}`);
console.log(`DuelResolved events: ${resolved.length}`);
console.log('');
for (const log of created) {
  const id = log.args.duelId;
  const rLog = resolved.find((r) => r.args.duelId === id);
  console.log(
    `  Duel #${id}: created block ${log.blockNumber} | ${rLog ? `RESOLVED block ${rLog.blockNumber} (delta ${rLog.blockNumber! - log.blockNumber!} blocks)` : 'NO callback'}`,
  );
}

// Check coordinator activity recent
console.log(`\nChecking VRF coordinator ${VRF_COORDINATOR} for recent txs (any caller)...`);
const coordCode = await client.getCode({ address: VRF_COORDINATOR });
console.log(`Coordinator code present: ${coordCode ? 'yes' : 'NO (uninitialized?)'}`);
