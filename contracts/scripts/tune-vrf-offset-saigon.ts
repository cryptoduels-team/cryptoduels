import 'dotenv/config';
import { type Address, createPublicClient, createWalletClient, http, parseGwei } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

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
    name: 'setVrfGasPriceOffset',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'newOffset', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'vrfGasPriceOffset',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const NEW_OFFSET_GWEI = Number(process.env.NEW_VRF_OFFSET_GWEI ?? '50');
const newOffset = parseGwei(NEW_OFFSET_GWEI.toString());

const pk = process.env.DEPLOYER_PRIVATE_KEY!;
const account = privateKeyToAccount(pk as `0x${string}`);
const publicClient = createPublicClient({ chain: saigon, transport: http() });
const walletClient = createWalletClient({ account, chain: saigon, transport: http() });

const before = (await publicClient.readContract({
  address: PROXY,
  abi: ABI,
  functionName: 'vrfGasPriceOffset',
})) as bigint;
console.log(`Before: ${before} wei (${Number(before) / 1e9} gwei)`);
console.log(`Target: ${newOffset} wei (${NEW_OFFSET_GWEI} gwei)`);

if (before === newOffset) {
  console.log('No change needed.');
  process.exit(0);
}

// EIP-1559 transaction fees — never hardcode gasPrice (contracts/AGENTS.md).
const feeData = await publicClient.estimateFeesPerGas();
const minPriorityFee = parseGwei('20');
const maxPriorityFeePerGas =
  feeData.maxPriorityFeePerGas > minPriorityFee
    ? feeData.maxPriorityFeePerGas
    : minPriorityFee;
const tx = await walletClient.writeContract({
  address: PROXY,
  abi: ABI,
  functionName: 'setVrfGasPriceOffset',
  args: [newOffset],
  maxFeePerGas: feeData.maxFeePerGas,
  maxPriorityFeePerGas,
});
console.log(`tx: ${tx}`);
const rcpt = await publicClient.waitForTransactionReceipt({ hash: tx });
if (rcpt.status !== 'success') throw new Error(`setVrfGasPriceOffset reverted! ${tx}`);

const after = (await publicClient.readContract({
  address: PROXY,
  abi: ABI,
  functionName: 'vrfGasPriceOffset',
})) as bigint;
console.log(`After:  ${after} wei (${Number(after) / 1e9} gwei) ✓`);
