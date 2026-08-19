#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
/**
 * Check player vault balances and vault USDC balance on Saigon.
 * Reads addresses from ADDRESSES constant in shared package.
 * No private keys needed.
 */
import { createPublicClient, formatUnits, http } from 'viem';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');

// Read addresses from shared constants (same way start-frontend.saigon does it)
const sharedSrc = readFileSync(
  resolve(REPO_ROOT, 'packages/shared/src/constants/addresses.ts'),
  'utf8',
);
const saigonBlock = sharedSrc.match(/saigon:\s*Object\.freeze[^}]*?\{([\s\S]*?)\}\)/);
const body = saigonBlock[1];
const VAULT = body.match(/vault:\s*'(0x[a-fA-F0-9]{40})'/)[1];
const USDC = body.match(/usdc:\s*'(0x[a-fA-F0-9]{40})'/)[1];

// Read player addresses from the env file written by globalSetup
const envFile = readFileSync(resolve(REPO_ROOT, '.env.integration.saigon'), 'utf8');
const envVars = {};
for (const line of envFile.split('\n')) {
  const m = line.trim().match(/^([A-Z_0-9]+)=(.+)$/);
  if (m) envVars[m[1]] = m[2].trim();
}
const PLAYER_A = envVars.PLAYER_A_ADDRESS;
const PLAYER_B = envVars.PLAYER_B_ADDRESS;

console.log('Vault:', VAULT);
console.log('USDC:', USDC);
console.log('PlayerA:', PLAYER_A);
console.log('PlayerB:', PLAYER_B);

const client = createPublicClient({
  chain: {
    id: 202601,
    name: 'Saigon',
    nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
    rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
  },
  transport: http('https://saigon-testnet.roninchain.com/rpc'),
});

const erc20BalanceAbi = [
  {
    inputs: [{ name: 'account', type: 'address' }],
    name: 'balanceOf',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
];
const vaultBalanceAbi = [
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'balances',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
];
const totalEscrowAbi = [
  {
    inputs: [],
    name: 'totalEscrow',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
];

const [vaultUsdc, vaultBal, playerAVault, playerBVault] = await Promise.all([
  client.readContract({
    address: USDC,
    abi: erc20BalanceAbi,
    functionName: 'balanceOf',
    args: [VAULT],
  }),
  client.readContract({ address: VAULT, abi: totalEscrowAbi, functionName: 'totalEscrow' }),
  client.readContract({
    address: VAULT,
    abi: vaultBalanceAbi,
    functionName: 'balances',
    args: [PLAYER_A],
  }),
  client.readContract({
    address: VAULT,
    abi: vaultBalanceAbi,
    functionName: 'balances',
    args: [PLAYER_B],
  }),
]);

console.log('\nCurrent state:');
console.log('Vault USDC balance:', formatUnits(vaultUsdc, 6), 'USDC');
console.log('Vault totalEscrow:', formatUnits(vaultBal, 6), 'USDC');
console.log('PlayerA vault balance:', formatUnits(playerAVault, 6), 'USDC');
console.log('PlayerB vault balance:', formatUnits(playerBVault, 6), 'USDC');
console.log('Sum(player balances):', formatUnits(playerAVault + playerBVault, 6), 'USDC');
