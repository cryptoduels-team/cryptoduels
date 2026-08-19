#!/usr/bin/env node
/**
 * Check player vault balances on Saigon using hardcoded test addresses
 * (public addresses from globalSetup logs — no private keys).
 */
import { createPublicClient, formatUnits, http } from 'viem';

// From globalSetup.saigon logs (public addresses only, no keys):
const VAULT = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const USDC = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77';
const PLAYER_A = '0xaBBE31792BE2403967FF0DA0ee7E5e910D84cf52';
const PLAYER_B = '0x9b3F24fb5AE8a8A3214F49bB93517393F0466B29';
const OPERATOR = '0x257cAd0e46E98c155765060Bed21DF70EbB5D11e';

const client = createPublicClient({
  chain: {
    id: 202601,
    name: 'Saigon',
    nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
    rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
  },
  transport: http('https://saigon-testnet.roninchain.com/rpc'),
});

const balanceOfAbi = [
  {
    inputs: [{ name: 'account', type: 'address' }],
    name: 'balanceOf',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
];
const vaultBalAbi = [
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'balances',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
];
const escrowAbi = [
  {
    inputs: [],
    name: 'totalEscrow',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
];

const block = await client.getBlockNumber();
const [vaultUsdc, totalEscrow, pAVault, pBVault, pAUsdc, pBUsdc, opRon] = await Promise.all([
  client.readContract({
    address: USDC,
    abi: balanceOfAbi,
    functionName: 'balanceOf',
    args: [VAULT],
  }),
  client.readContract({ address: VAULT, abi: escrowAbi, functionName: 'totalEscrow' }),
  client.readContract({
    address: VAULT,
    abi: vaultBalAbi,
    functionName: 'balances',
    args: [PLAYER_A],
  }),
  client.readContract({
    address: VAULT,
    abi: vaultBalAbi,
    functionName: 'balances',
    args: [PLAYER_B],
  }),
  client.readContract({
    address: USDC,
    abi: balanceOfAbi,
    functionName: 'balanceOf',
    args: [PLAYER_A],
  }),
  client.readContract({
    address: USDC,
    abi: balanceOfAbi,
    functionName: 'balanceOf',
    args: [PLAYER_B],
  }),
  client.getBalance({ address: OPERATOR }),
]);

console.log('Block:', block.toString());
console.log('');
console.log('Vault USDC (ERC20 balance):', formatUnits(vaultUsdc, 6), 'USDC');
console.log('Vault totalEscrow:', formatUnits(totalEscrow, 6), 'USDC');
console.log('');
console.log('PlayerA vault balance:', formatUnits(pAVault, 6), 'USDC');
console.log('PlayerB vault balance:', formatUnits(pBVault, 6), 'USDC');
console.log('Sum(player vault balances):', formatUnits(pAVault + pBVault, 6), 'USDC');
console.log('');
console.log('PlayerA USDC wallet:', formatUnits(pAUsdc, 6), 'USDC');
console.log('PlayerB USDC wallet:', formatUnits(pBUsdc, 6), 'USDC');
console.log('Operator RON:', formatUnits(opRon, 18), 'RON');
