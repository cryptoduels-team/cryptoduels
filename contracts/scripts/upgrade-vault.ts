/**
 * UUPS proxy upgrade script for CryptoDuelsVault on Saigon testnet.
 *
 * Calls `upgradeToAndCall(newImpl, "")` on the proxy from the deployer
 * (who holds DEFAULT_ADMIN_ROLE and thus passes _authorizeUpgrade).
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/upgrade-vault.ts --network saigon
 */

import 'dotenv/config';
import { type Address, createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

// --- Saigon chain definition ---
const saigon = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://saigon-testnet.roninchain.com/rpc'] },
  },
} as const;

// --- Addresses from deployments ---
const PROXY_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const NEW_IMPL_ADDRESS: Address = '0x5b25b34c5671667751e336956913e201ac41404b';

// Minimal ABI for upgradeToAndCall (UUPS)
const UPGRADE_ABI = [
  {
    inputs: [
      { name: 'newImplementation', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    name: 'upgradeToAndCall',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
] as const;

// ERC-1967 implementation slot
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc' as const;

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) {
    throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
  }

  const account = privateKeyToAccount(pk as `0x${string}`);
  console.log(`Upgrading vault proxy ${PROXY_ADDRESS}`);
  console.log(`New implementation: ${NEW_IMPL_ADDRESS}`);
  console.log(`Deployer (admin): ${account.address}`);

  const publicClient = createPublicClient({
    chain: saigon,
    transport: http(),
  });

  const walletClient = createWalletClient({
    account,
    chain: saigon,
    transport: http(),
  });

  // Read current implementation
  const currentImplRaw = await publicClient.getStorageAt({
    address: PROXY_ADDRESS,
    slot: IMPL_SLOT,
  });
  const currentImpl = `0x${currentImplRaw?.slice(-40)}` as Address;
  console.log(`Current implementation: ${currentImpl}`);

  if (currentImpl.toLowerCase() === NEW_IMPL_ADDRESS.toLowerCase()) {
    console.log('Already upgraded to the new implementation. Nothing to do.');
    return;
  }

  // Send upgradeToAndCall tx
  const hash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'upgradeToAndCall',
    args: [NEW_IMPL_ADDRESS, '0x'],
  });

  console.log(`Upgrade tx sent: ${hash}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`Upgrade confirmed in block ${receipt.blockNumber}, status: ${receipt.status}`);

  // Verify new implementation
  const newImplRaw = await publicClient.getStorageAt({
    address: PROXY_ADDRESS,
    slot: IMPL_SLOT,
  });
  const verifiedImpl = `0x${newImplRaw?.slice(-40)}` as Address;
  console.log(`Verified implementation: ${verifiedImpl}`);

  if (verifiedImpl.toLowerCase() !== NEW_IMPL_ADDRESS.toLowerCase()) {
    throw new Error(
      `Upgrade verification failed! Expected ${NEW_IMPL_ADDRESS}, got ${verifiedImpl}`,
    );
  }

  console.log('Upgrade successful!');
}

main().catch((err) => {
  console.error('Upgrade failed:', err);
  process.exit(1);
});
