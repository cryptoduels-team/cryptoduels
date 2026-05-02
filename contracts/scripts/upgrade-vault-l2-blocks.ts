/**
 * UUPS proxy upgrade for CryptoDuelsVault on Saigon — L2 block recalibration.
 *
 * Deploys a new implementation with bumped CANCEL_DELAY (100→2000) and
 * EMERGENCY_TIMEOUT (300→6000) constants for Ronin L2 (~150ms blocks),
 * then calls upgradeToAndCall(newImpl, "0x") on the existing proxy.
 *
 * Storage layout is preserved: the bumped values are `constant` and do not
 * occupy a storage slot. All proxy state (balances, escrows, duels, tiers,
 * roles) survives the upgrade unchanged.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-l2-blocks.ts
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
  parseGwei,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
};

const PROXY_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const VRF_COORDINATOR: Address = '0xa155c6e5d0a5e6b6885a80279177dd5aea099743';

// ERC-1967 implementation slot (eip-1967)
const IMPL_SLOT: Hex = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

// Ronin Saigon EIP-1559 gas floor (Ronin docs ≥21 gwei post-L2)
const GAS_PRICE = parseGwei('21');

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
    name: 'CANCEL_DELAY',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'EMERGENCY_TIMEOUT',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'duelCounter',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'totalEscrow',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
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

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in contracts/.env');

  const rpcUrl = process.env.SAIGON_RPC_URL || saigon.rpcUrls.default.http[0];
  const account = privateKeyToAccount(pk as `0x${string}`);

  console.log('\n=== CryptoDuelsVault Upgrade — L2 Block Recalibration ===');
  console.log(`Proxy:           ${PROXY_ADDRESS}`);
  console.log(`Deployer:        ${account.address}`);
  console.log(`RPC:             ${rpcUrl}`);
  console.log(`Gas price:       21 gwei`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });

  // 1. Snapshot pre-upgrade state — tolerant of missing constants (older bytecode)
  console.log('\n--- Pre-upgrade snapshot ---');
  const oldImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  const oldImpl = `0x${oldImplRaw?.slice(-40)}` as Address;

  const tryRead = async <T>(fn: string): Promise<T | 'missing'> => {
    try {
      return (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: PROXY_ABI,
        functionName: fn as 'CANCEL_DELAY',
      })) as T;
    } catch {
      return 'missing';
    }
  };

  const oldCancelDelay = await tryRead<bigint>('CANCEL_DELAY');
  const oldEmergencyTimeout = await tryRead<bigint>('EMERGENCY_TIMEOUT');
  const oldDuelCounter = (await tryRead<bigint>('duelCounter')) as bigint;
  const oldEscrow = (await tryRead<bigint>('totalEscrow')) as bigint;

  console.log(`  Implementation:    ${oldImpl}`);
  console.log(`  CANCEL_DELAY:      ${oldCancelDelay}`);
  console.log(`  EMERGENCY_TIMEOUT: ${oldEmergencyTimeout}`);
  console.log(`  duelCounter:       ${oldDuelCounter}`);
  console.log(`  totalEscrow:       ${oldEscrow}`);

  // 2. Load freshly compiled artifact
  const artifactPath = resolve(
    import.meta.dirname ?? '.',
    '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json',
  );
  const artifact = JSON.parse(readFileSync(artifactPath, 'utf-8'));
  const bytecode = artifact.bytecode as Hex;
  console.log(`\nArtifact loaded. Bytecode length: ${bytecode.length} chars`);

  // 3. Deploy new implementation (constructor takes VRF coordinator)
  console.log('\nDeploying new implementation...');
  const deployData = encodeDeployData({ abi: artifact.abi, bytecode, args: [VRF_COORDINATOR] });
  const deployHash = await walletClient.sendTransaction({ data: deployData, gasPrice: GAS_PRICE });
  console.log(`Deploy tx: ${deployHash}`);

  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  if (deployReceipt.status !== 'success') throw new Error(`Deploy reverted: ${deployHash}`);
  const newImpl = deployReceipt.contractAddress;
  if (!newImpl) throw new Error('No contract address in deploy receipt');
  console.log(`New implementation: ${newImpl}`);
  console.log(`  Block: ${deployReceipt.blockNumber}, Gas: ${deployReceipt.gasUsed}`);

  // 4. Upgrade proxy
  console.log('\nUpgrading proxy...');
  const upgradeHash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'upgradeToAndCall',
    args: [newImpl, '0x'],
    gasPrice: GAS_PRICE,
  });
  console.log(`Upgrade tx: ${upgradeHash}`);

  const upgradeReceipt = await publicClient.waitForTransactionReceipt({ hash: upgradeHash });
  if (upgradeReceipt.status !== 'success') throw new Error(`Upgrade reverted: ${upgradeHash}`);
  console.log(`  Block: ${upgradeReceipt.blockNumber}, Gas: ${upgradeReceipt.gasUsed}`);

  // 5. Verify
  console.log('\n--- Post-upgrade verification ---');
  const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  const verifiedImpl = `0x${newImplRaw?.slice(-40)}` as Address;
  if (verifiedImpl.toLowerCase() !== newImpl.toLowerCase()) {
    throw new Error(`Impl mismatch: expected ${newImpl}, got ${verifiedImpl}`);
  }
  console.log(`  ✓ Implementation slot updated: ${verifiedImpl}`);

  const newCancelDelay = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'CANCEL_DELAY',
  });
  const newEmergencyTimeout = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'EMERGENCY_TIMEOUT',
  });
  console.log(`  CANCEL_DELAY:      ${oldCancelDelay} → ${newCancelDelay}`);
  console.log(`  EMERGENCY_TIMEOUT: ${oldEmergencyTimeout} → ${newEmergencyTimeout}`);

  if (newCancelDelay !== 2000n) throw new Error(`CANCEL_DELAY expected 2000, got ${newCancelDelay}`);
  if (newEmergencyTimeout !== 6000n)
    throw new Error(`EMERGENCY_TIMEOUT expected 6000, got ${newEmergencyTimeout}`);
  console.log('  ✓ New constants active');

  // Storage preservation check — these must match pre-upgrade snapshot
  const newDuelCounter = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'duelCounter',
  });
  const newEscrow = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'totalEscrow',
  });
  const newVrf = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'vrfCoordinator',
  });

  if (newDuelCounter !== oldDuelCounter)
    throw new Error(`duelCounter changed: ${oldDuelCounter} → ${newDuelCounter}`);
  if (newEscrow !== oldEscrow) throw new Error(`totalEscrow changed: ${oldEscrow} → ${newEscrow}`);
  if ((newVrf as string).toLowerCase() !== VRF_COORDINATOR.toLowerCase())
    throw new Error(`vrfCoordinator mismatch: ${newVrf}`);
  console.log(`  ✓ Storage preserved (duelCounter=${newDuelCounter}, totalEscrow=${newEscrow})`);
  console.log(`  ✓ vrfCoordinator preserved: ${newVrf}`);

  // 6. Summary
  console.log('\n=== Upgrade complete ===');
  console.log(`Old implementation: ${oldImpl}`);
  console.log(`New implementation: ${newImpl}`);
  console.log(`Deploy tx:  ${deployHash}`);
  console.log(`Upgrade tx: ${upgradeHash}`);
}

main().catch((err) => {
  console.error('\nUpgrade failed:', err);
  process.exit(1);
});
