import { type Address, createPublicClient, type Hex, http } from 'viem';

const saigon = {
  id: 202601,
  name: 'Saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
} as const;
const PROXY: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const ABI = [
  {
    type: 'function',
    name: 'duels',
    stateMutability: 'view',
    inputs: [{ type: 'uint256' }],
    outputs: [
      { name: 'player1', type: 'address' },
      { name: 'player2', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tier', type: 'uint8' },
      { name: 'status', type: 'uint8' },
      { name: 'createdBlock', type: 'uint256' },
      { name: 'vrfRequestHash', type: 'bytes32' },
    ],
  },
  {
    type: 'function',
    name: 'duelCounter',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'emergencyTimeoutBlocks',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;
const STATUS_NAMES = ['NONE', 'ACTIVE', 'RESOLVED', 'CANCELLED'];

const client = createPublicClient({ chain: saigon, transport: http() });
const counter = await client.readContract({
  address: PROXY,
  abi: ABI,
  functionName: 'duelCounter',
});
const timeout = await client.readContract({
  address: PROXY,
  abi: ABI,
  functionName: 'emergencyTimeoutBlocks',
});
const head = await client.getBlockNumber();
console.log(`Head: ${head} | duelCounter: ${counter} | emergencyTimeoutBlocks: ${timeout}`);
console.log('');

const startId = Number(counter) > 5 ? Number(counter) - 5 : 1;
for (let i = startId; i <= Number(counter); i++) {
  const d = (await client.readContract({
    address: PROXY,
    abi: ABI,
    functionName: 'duels',
    args: [BigInt(i)],
  })) as readonly [Address, Address, bigint, number, number, number, bigint, Hex];
  const [p1, p2, amount, gameType, tier, status, createdBlock, vrfHash] = d;
  const elapsed = Number(head - createdBlock);
  const canCancel = elapsed >= Number(timeout);
  console.log(
    `Duel #${i}: ${STATUS_NAMES[status]} | gameType=${gameType} tier=${tier} amount=${amount} | createdBlock=${createdBlock} elapsed=${elapsed} ${canCancel ? '✓ cancelable' : '⌛'} | vrfHash=${vrfHash.slice(0, 10)}...`,
  );
}
