/**
 * Read-only verification: derives deployer address from DEPLOYER_PRIVATE_KEY
 * in .env, then queries the Vault on Saigon to check if that address holds
 * DEFAULT_ADMIN_ROLE (required for upgradeToAndCall).
 *
 * Signs nothing, sends nothing. Pure read.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/verify-vault-admin.ts
 */

import 'dotenv/config';
import { type Address, type Chain, createPublicClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
};

const PROXY_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
// AccessControl DEFAULT_ADMIN_ROLE is bytes32(0)
const DEFAULT_ADMIN_ROLE =
  '0x0000000000000000000000000000000000000000000000000000000000000000' as const;

const ACCESS_CONTROL_ABI = [
  {
    inputs: [
      { name: 'role', type: 'bytes32' },
      { name: 'account', type: 'address' },
    ],
    name: 'hasRole',
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) {
    console.error('❌ Missing DEPLOYER_PRIVATE_KEY in contracts/.env');
    process.exit(1);
  }

  const rpcUrl = process.env.SAIGON_RPC_URL || saigon.rpcUrls.default.http[0];

  const account = privateKeyToAccount(pk as `0x${string}`);
  const deployerAddress = account.address;

  console.log('\n=== Vault Admin Verification (read-only) ===');
  console.log(`Proxy:            ${PROXY_ADDRESS}`);
  console.log(`Deployer (.env):  ${deployerAddress}`);
  console.log(`RPC:              ${rpcUrl}`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });

  const balance = await publicClient.getBalance({ address: deployerAddress });
  const ron = Number(balance) / 1e18;
  console.log(`RON balance:      ${ron.toFixed(4)} RON`);

  if (ron < 0.05) {
    console.warn('⚠️  Low RON balance — Saigon faucet: https://faucet.roninchain.com');
  }

  const isAdmin = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: ACCESS_CONTROL_ABI,
    functionName: 'hasRole',
    args: [DEFAULT_ADMIN_ROLE, deployerAddress],
  });

  console.log(`\nDEFAULT_ADMIN_ROLE: ${isAdmin ? '✅ YES' : '❌ NO'}`);

  if (!isAdmin) {
    console.error(
      '\n❌ This wallet does NOT hold DEFAULT_ADMIN_ROLE on the Vault. ' +
        'Upgrade will revert with AccessControlUnauthorizedAccount.',
    );
    process.exit(1);
  }

  console.log('\n✅ Wallet authorized to upgrade. Safe to proceed.');
}

main().catch((err) => {
  console.error('\nVerification failed:', err);
  process.exit(1);
});
