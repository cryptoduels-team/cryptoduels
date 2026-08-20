import 'dotenv/config';
import { type Address, createPublicClient, type Hex, http, keccak256, toBytes } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const saigon = {
  id: 202601,
  name: 'Saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
} as const;
const PROXY: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const OPERATOR_ROLE: Hex = keccak256(toBytes('OPERATOR_ROLE'));
const DEFAULT_ADMIN_ROLE: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000000';

const HAS_ROLE_ABI = [
  {
    type: 'function',
    name: 'hasRole',
    stateMutability: 'view',
    inputs: [{ type: 'bytes32' }, { type: 'address' }],
    outputs: [{ type: 'bool' }],
  },
] as const;

const pk = process.env.DEPLOYER_PRIVATE_KEY!;
const account = privateKeyToAccount(pk as `0x${string}`);
const client = createPublicClient({ chain: saigon, transport: http() });

const isAdmin = await client.readContract({
  address: PROXY,
  abi: HAS_ROLE_ABI,
  functionName: 'hasRole',
  args: [DEFAULT_ADMIN_ROLE, account.address],
});
const isOperator = await client.readContract({
  address: PROXY,
  abi: HAS_ROLE_ABI,
  functionName: 'hasRole',
  args: [OPERATOR_ROLE, account.address],
});

console.log(`Deployer ${account.address}:`);
console.log(`  DEFAULT_ADMIN_ROLE: ${isAdmin}`);
console.log(`  OPERATOR_ROLE: ${isOperator}`);
