/**
 * Pre-flight check (read-only, no secrets) for Saigon Vault — extended for V3
 * verification (lastActiveDuelId + inDuel state for the affected players).
 */
import { createPublicClient, type Hex, http, keccak256, toBytes, toHex } from 'viem';

const saigon = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
} as const;

const PROXY = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e' as const;
const PLAYER_A = '0xabbe31792be2403967ff0da0ee7e5e910d84cf52' as const;
const PLAYER_B = '0x9b3f24fb5ae8a8a3214f49bb93517393f0466b29' as const;

const ABI = [
  {
    inputs: [],
    name: 'vrfGasPriceOffset',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'vrfCoordinator',
    outputs: [{ type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'duelCounter',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'inDuel',
    outputs: [{ type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'lastActiveDuelId',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'balances',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: 'tierId', type: 'uint8' }],
    name: 'tiers',
    outputs: [
      { name: 'amount', type: 'uint256' },
      { name: 'feeBps', type: 'uint16' },
      { name: 'active', type: 'bool' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'paused',
    outputs: [{ type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

async function main() {
  const k = keccak256(toBytes('eip1967.proxy.implementation'));
  const slot = toHex(BigInt(k) - 1n, { size: 32 }) as Hex;
  const client = createPublicClient({ chain: saigon, transport: http() });

  const impl = await client.getStorageAt({ address: PROXY, slot });
  console.log('Implementation address: 0x' + impl!.slice(-40));

  const offset = await client.readContract({
    address: PROXY,
    abi: ABI,
    functionName: 'vrfGasPriceOffset',
  });
  console.log('vrfGasPriceOffset:', offset.toString(), 'wei');

  const counter = await client.readContract({
    address: PROXY,
    abi: ABI,
    functionName: 'duelCounter',
  });
  console.log('duelCounter:', counter.toString());

  const isPaused = await client.readContract({ address: PROXY, abi: ABI, functionName: 'paused' });
  console.log('paused:', isPaused);

  console.log('\n=== Players ===');
  for (const player of [PLAYER_A, PLAYER_B] as const) {
    const indue = await client.readContract({
      address: PROXY,
      abi: ABI,
      functionName: 'inDuel',
      args: [player],
    });
    let lastActive: bigint | string = 'N/A (selector missing)';
    try {
      lastActive = (await client.readContract({
        address: PROXY,
        abi: ABI,
        functionName: 'lastActiveDuelId',
        args: [player],
      })) as bigint;
    } catch {
      /* selector not present — V3 not active */
    }
    const bal = await client.readContract({
      address: PROXY,
      abi: ABI,
      functionName: 'balances',
      args: [player],
    });
    console.log(`  ${player}: inDuel=${indue} lastActiveDuelId=${lastActive} balance=${bal} USDC`);
  }

  console.log('\n=== Tier 1 config ===');
  const tier1 = await client.readContract({
    address: PROXY,
    abi: ABI,
    functionName: 'tiers',
    args: [1],
  });
  console.log('  amount:', tier1[0].toString(), 'feeBps:', tier1[1], 'active:', tier1[2]);

  const block = await client.getBlockNumber();
  console.log('\nCurrent block:', block.toString());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
