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
    name: 'emergencyTimeoutBlocks',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

async function main() {
  const duelId = BigInt(process.env.WAIT_DUEL_ID ?? '0');
  if (duelId === 0n) throw new Error('WAIT_DUEL_ID env var required');
  const client = createPublicClient({ chain: saigon, transport: http() });
  const timeout = (await client.readContract({
    address: PROXY,
    abi: ABI,
    functionName: 'emergencyTimeoutBlocks',
  })) as bigint;
  const duel = (await client.readContract({
    address: PROXY,
    abi: ABI,
    functionName: 'duels',
    args: [duelId],
  })) as readonly [Address, Address, bigint, number, number, number, bigint, Hex];
  const createdBlock = duel[6];
  const target = createdBlock + timeout;
  while (true) {
    const head = await client.getBlockNumber();
    const d = (await client.readContract({
      address: PROXY,
      abi: ABI,
      functionName: 'duels',
      args: [duelId],
    })) as readonly [Address, Address, bigint, number, number, number, bigint, Hex];
    const status = d[5];
    if (status !== 1) {
      console.log(`✓ #${duelId} status=${status} (terminal)`);
      break;
    }
    const remaining = Number(target - head);
    if (remaining <= 0) {
      console.log(`✓ #${duelId} cancelable (block ${head} >= ${target})`);
      break;
    }
    console.log(
      `block ${head} | #${duelId} ACTIVE | remaining ${remaining} blocks (~${((remaining * 2) / 60).toFixed(1)} min)`,
    );
    await new Promise((r) => setTimeout(r, 60000));
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
