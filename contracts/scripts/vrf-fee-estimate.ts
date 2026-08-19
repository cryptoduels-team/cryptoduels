import { type Address, createPublicClient, formatEther, http, parseGwei } from 'viem';

const saigon = {
  id: 202601,
  name: 'Saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
} as const;
const COORDINATOR: Address = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
const VAULT: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const CALLBACK_GAS_LIMIT = 500_000n;

const COORDINATOR_ABI = [
  {
    type: 'function',
    name: 'estimateRequestRandomFee',
    stateMutability: 'view',
    inputs: [
      { name: '_callbackGasLimit', type: 'uint256' },
      { name: '_gasPrice', type: 'uint256' },
    ],
    outputs: [{ type: 'uint256' }],
  },
] as const;
const VAULT_ABI = [
  {
    type: 'function',
    name: 'vrfGasPriceOffset',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const client = createPublicClient({ chain: saigon, transport: http() });
const head = await client.getBlock();
const baseFee = head.baseFeePerGas ?? 0n;
const offset = (await client.readContract({
  address: VAULT,
  abi: VAULT_ABI,
  functionName: 'vrfGasPriceOffset',
})) as bigint;
const gasPrice = baseFee + offset;

console.log(`Block: ${head.number}`);
console.log(`baseFee: ${baseFee} wei (${Number(baseFee) / 1e9} gwei)`);
console.log(`vrfGasPriceOffset: ${offset} wei (${Number(offset) / 1e9} gwei)`);
console.log(
  `gasPriceToFulfill = baseFee + offset = ${gasPrice} wei (${Number(gasPrice) / 1e9} gwei)`,
);
console.log('');

const fee = (await client.readContract({
  address: COORDINATOR,
  abi: COORDINATOR_ABI,
  functionName: 'estimateRequestRandomFee',
  args: [CALLBACK_GAS_LIMIT, gasPrice],
})) as bigint;
console.log(
  `estimateRequestRandomFee(500_000, ${Number(gasPrice) / 1e9} gwei) = ${fee} wei = ${formatEther(fee)} RON`,
);
console.log('');
console.log(`Our test msg.value: 0.05 RON = ${parseGwei('50000000')} wei`);
console.log(`Sufficient? ${50_000_000_000_000_000n >= fee ? '✓ YES' : '✗ NO'}`);
console.log('');

// Test with different offsets
console.log('Fee sensitivity to offset:');
for (const offGwei of [1, 20, 30, 50, 100, 500]) {
  const gp = baseFee + BigInt(offGwei) * 10n ** 9n;
  const f = (await client.readContract({
    address: COORDINATOR,
    abi: COORDINATOR_ABI,
    functionName: 'estimateRequestRandomFee',
    args: [CALLBACK_GAS_LIMIT, gp],
  })) as bigint;
  console.log(
    `  offset=${offGwei} gwei → gasPrice=${Number(gp) / 1e9} gwei → fee=${formatEther(f)} RON`,
  );
}
