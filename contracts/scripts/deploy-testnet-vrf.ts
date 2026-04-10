/**
 * Deploy TestnetVRFCoordinator + upgrade CryptoDuelsVault proxy to use it.
 *
 * Steps:
 *   1. Deploy TestnetVRFCoordinator (no constructor args)
 *   2. Deploy new CryptoDuelsVault implementation with TestnetVRF as constructor arg
 *   3. Call upgradeToAndCall on the proxy
 *   4. Verify vrfCoordinator() returns the new address
 *
 * Usage:
 *   cd contracts && npx tsx scripts/deploy-testnet-vrf.ts
 */

import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  type Address,
  type Chain,
  createPublicClient,
  createWalletClient,
  encodeDeployData,
  type Hex,
  http,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

// --- Saigon chain definition ---
const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://saigon-testnet.roninchain.com/rpc'] },
  },
};

// --- Constants ---
const PROXY_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const IMPL_SLOT: Hex = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

const PROXY_ABI = [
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
  {
    inputs: [],
    name: 'vrfCoordinator',
    outputs: [{ name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

function loadArtifact(name: string) {
  const dir = import.meta.dirname ?? '.';
  const path = resolve(dir, `../artifacts/contracts/${name}.sol/${name}.json`);
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function loadTestArtifact(name: string) {
  const dir = import.meta.dirname ?? '.';
  const path = resolve(dir, `../artifacts/contracts/test/${name}.sol/${name}.json`);
  return JSON.parse(readFileSync(path, 'utf-8'));
}

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');

  const account = privateKeyToAccount(pk as `0x${string}`);

  const publicClient = createPublicClient({ chain: saigon, transport: http() });
  const walletClient = createWalletClient({ account, chain: saigon, transport: http() });

  console.log(`\n=== TestnetVRFCoordinator Deploy + Vault Upgrade ===`);
  console.log(`Deployer: ${account.address}`);
  console.log(`Proxy:    ${PROXY_ADDRESS}`);

  // --- Step 1: Deploy TestnetVRFCoordinator ---
  console.log(`\n--- Step 1: Deploy TestnetVRFCoordinator ---`);

  const vrfArtifact = loadTestArtifact('TestnetVRFCoordinator');
  const vrfDeployData = encodeDeployData({
    abi: vrfArtifact.abi,
    bytecode: vrfArtifact.bytecode as Hex,
    args: [],
  });

  const vrfDeployHash = await walletClient.sendTransaction({ data: vrfDeployData });
  console.log(`Deploy tx: ${vrfDeployHash}`);

  const vrfReceipt = await publicClient.waitForTransactionReceipt({ hash: vrfDeployHash });
  if (vrfReceipt.status !== 'success') {
    throw new Error(`TestnetVRFCoordinator deploy reverted! Hash: ${vrfDeployHash}`);
  }

  const vrfAddress = vrfReceipt.contractAddress;
  if (!vrfAddress) throw new Error('No contractAddress in receipt');

  console.log(`TestnetVRFCoordinator deployed at: ${vrfAddress}`);
  console.log(`  Block: ${vrfReceipt.blockNumber}, Gas: ${vrfReceipt.gasUsed}`);

  // --- Step 2: Deploy new Vault implementation ---
  console.log(`\n--- Step 2: Deploy new CryptoDuelsVault implementation ---`);

  const currentImplRaw = await publicClient.getStorageAt({
    address: PROXY_ADDRESS,
    slot: IMPL_SLOT,
  });
  const currentImpl = `0x${currentImplRaw?.slice(-40)}` as Address;
  console.log(`Current implementation: ${currentImpl}`);

  const vaultArtifact = loadArtifact('CryptoDuelsVault');
  const vaultDeployData = encodeDeployData({
    abi: vaultArtifact.abi,
    bytecode: vaultArtifact.bytecode as Hex,
    args: [vrfAddress],
  });

  const vaultDeployHash = await walletClient.sendTransaction({ data: vaultDeployData });
  console.log(`Deploy tx: ${vaultDeployHash}`);

  const vaultReceipt = await publicClient.waitForTransactionReceipt({ hash: vaultDeployHash });
  if (vaultReceipt.status !== 'success') {
    throw new Error(`Vault implementation deploy reverted! Hash: ${vaultDeployHash}`);
  }

  const newImplAddress = vaultReceipt.contractAddress;
  if (!newImplAddress) throw new Error('No contractAddress in receipt');

  console.log(`New Vault implementation at: ${newImplAddress}`);
  console.log(`  Block: ${vaultReceipt.blockNumber}, Gas: ${vaultReceipt.gasUsed}`);

  // --- Step 3: Upgrade proxy ---
  console.log(`\n--- Step 3: Upgrade proxy to new implementation ---`);

  const upgradeHash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'upgradeToAndCall',
    args: [newImplAddress, '0x'],
  });

  console.log(`Upgrade tx: ${upgradeHash}`);
  const upgradeReceipt = await publicClient.waitForTransactionReceipt({ hash: upgradeHash });

  if (upgradeReceipt.status !== 'success') {
    throw new Error(`Upgrade tx reverted! Hash: ${upgradeHash}`);
  }

  console.log(`Upgrade confirmed in block ${upgradeReceipt.blockNumber}`);
  console.log(`  Gas: ${upgradeReceipt.gasUsed}`);

  // --- Step 4: Verify ---
  console.log(`\n=== Verification ===`);

  const newImplRaw = await publicClient.getStorageAt({
    address: PROXY_ADDRESS,
    slot: IMPL_SLOT,
  });
  const verifiedImpl = `0x${newImplRaw?.slice(-40)}` as Address;
  console.log(`Implementation slot: ${verifiedImpl}`);

  if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
    throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
  }
  console.log(`  OK — Implementation slot matches`);

  const vrfAddr = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'vrfCoordinator',
  });
  console.log(`vrfCoordinator(): ${vrfAddr}`);

  if ((vrfAddr as string).toLowerCase() !== vrfAddress.toLowerCase()) {
    throw new Error(`VRF mismatch! Expected ${vrfAddress}, got ${vrfAddr}`);
  }
  console.log(`  OK — VRF coordinator matches TestnetVRFCoordinator`);

  console.log(`\n=== Summary ===`);
  console.log(`TestnetVRFCoordinator: ${vrfAddress}`);
  console.log(`Old Vault impl:       ${currentImpl}`);
  console.log(`New Vault impl:       ${newImplAddress}`);
  console.log(`Proxy (unchanged):    ${PROXY_ADDRESS}`);
  console.log(`\nNext steps:`);
  console.log(`  1. Update Railway env: VRF_ADDRESS=${vrfAddress}`);
  console.log(`  2. Update Railway env: TESTNET_VRF_ADDRESS=${vrfAddress}`);
  console.log(`  3. Redeploy worker — it will call fulfillPending() after each createDuel`);
}

main().catch((err) => {
  console.error('\nDeploy failed:', err);
  process.exit(1);
});
