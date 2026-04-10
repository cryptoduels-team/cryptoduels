/**
 * UUPS proxy upgrade v3 for CryptoDuelsVault on Saigon testnet.
 *
 * Deploys a NEW implementation (with skill game functions:
 *   resolveSkillDuel, resolveSkillDuelDraw, isSkillGameType, setSkillGameType),
 * then calls `upgradeToAndCall(newImpl, "0x")` on the proxy,
 * and finally enables Chess (gameType 3) via setSkillGameType(3, true).
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v3.ts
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
  getContractAddress,
  type Hex,
  http,
  parseGwei,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

// --- Saigon chain definition (not in viem/chains) ---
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
const VRF_COORDINATOR: Address = '0xa155c6e5d0a5e6b6885a80279177dd5aea099743';

// ERC-1967 implementation slot
const IMPL_SLOT: Hex = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

// Ronin Saigon EIP-1559 gas floor
const GAS_PRICE = parseGwei('20');

// Minimal ABI for upgrade + verification + skill game functions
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
  {
    inputs: [{ name: 'gameType', type: 'uint8' }],
    name: 'isSkillGameType',
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { name: 'gameType', type: 'uint8' },
      { name: 'enabled', type: 'bool' },
    ],
    name: 'setSkillGameType',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'duels',
    outputs: [
      { name: 'player1', type: 'address' },
      { name: 'player2', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'gameType', type: 'uint8' },
      { name: 'status', type: 'uint8' },
      { name: 'winner', type: 'address' },
      { name: 'vrfRequestId', type: 'bytes32' },
      { name: 'createdAt', type: 'uint256' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

async function main() {
  // 1. Setup
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');

  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const account = privateKeyToAccount(pk as `0x${string}`);

  console.log(`\n=== CryptoDuelsVault UUPS Upgrade v3 (Skill Games) ===`);
  console.log(`Proxy:           ${PROXY_ADDRESS}`);
  console.log(`VRF Coordinator: ${VRF_COORDINATOR}`);
  console.log(`Deployer:        ${account.address}`);
  console.log(`RPC:             ${rpcUrl}`);
  console.log(`Gas price:       ${GAS_PRICE} wei (20 gwei)`);

  const publicClient = createPublicClient({
    chain: saigon,
    transport: http(rpcUrl),
  });

  const walletClient = createWalletClient({
    account,
    chain: saigon,
    transport: http(rpcUrl),
  });

  // 2. Read current implementation
  const currentImplRaw = await publicClient.getStorageAt({
    address: PROXY_ADDRESS,
    slot: IMPL_SLOT,
  });
  const currentImpl = `0x${currentImplRaw?.slice(-40)}` as Address;
  console.log(`\nCurrent implementation: ${currentImpl}`);

  // 3. Load compiled artifact
  const artifactPath = resolve(
    import.meta.dirname ?? '.',
    '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json',
  );
  const artifact = JSON.parse(readFileSync(artifactPath, 'utf-8'));
  const bytecode = artifact.bytecode as Hex;
  const abi = artifact.abi;

  console.log(`Artifact loaded. Bytecode length: ${bytecode.length} chars`);

  // 4. Deploy new implementation with VRF coordinator constructor arg
  console.log(`\nDeploying new implementation...`);

  const deployData = encodeDeployData({
    abi,
    bytecode,
    args: [VRF_COORDINATOR],
  });

  const nonce = await publicClient.getTransactionCount({
    address: account.address,
  });

  const deployHash = await walletClient.sendTransaction({
    data: deployData,
    gasPrice: GAS_PRICE,
  });

  console.log(`Deploy tx sent: ${deployHash}`);
  const deployReceipt = await publicClient.waitForTransactionReceipt({
    hash: deployHash,
  });

  if (deployReceipt.status !== 'success') {
    throw new Error(`Deploy tx reverted! Hash: ${deployHash}`);
  }

  const newImplAddress = deployReceipt.contractAddress;
  if (!newImplAddress) {
    const computed = getContractAddress({
      from: account.address,
      nonce: BigInt(nonce),
    });
    console.log(`No contractAddress in receipt, computed: ${computed}`);
    throw new Error('Could not determine new implementation address');
  }

  console.log(`New implementation deployed at: ${newImplAddress}`);
  console.log(`  Block: ${deployReceipt.blockNumber}`);
  console.log(`  Gas used: ${deployReceipt.gasUsed}`);

  // 5. Call upgradeToAndCall on proxy
  console.log(`\nUpgrading proxy to new implementation...`);

  const upgradeHash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'upgradeToAndCall',
    args: [newImplAddress, '0x'],
    gasPrice: GAS_PRICE,
  });

  console.log(`Upgrade tx sent: ${upgradeHash}`);
  const upgradeReceipt = await publicClient.waitForTransactionReceipt({
    hash: upgradeHash,
  });

  if (upgradeReceipt.status !== 'success') {
    throw new Error(`Upgrade tx reverted! Hash: ${upgradeHash}`);
  }

  console.log(`Upgrade confirmed in block ${upgradeReceipt.blockNumber}`);
  console.log(`  Gas used: ${upgradeReceipt.gasUsed}`);

  // 6. Verify: implementation slot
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
  console.log(`  ✓ Implementation slot matches`);

  // 7. Verify: vrfCoordinator still works (proxy state intact)
  const vrfAddr = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'vrfCoordinator',
  });
  console.log(`vrfCoordinator(): ${vrfAddr}`);

  if ((vrfAddr as string).toLowerCase() !== VRF_COORDINATOR.toLowerCase()) {
    throw new Error(`VRF coordinator mismatch! Expected ${VRF_COORDINATOR}, got ${vrfAddr}`);
  }
  console.log(`  ✓ VRF coordinator matches`);

  // 8. Verify: isSkillGameType(3) should return false before enabling
  const chessSkillBefore = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'isSkillGameType',
    args: [3],
  });
  console.log(`\nisSkillGameType(3) before: ${chessSkillBefore}`);

  if (chessSkillBefore !== false) {
    console.log(`  ⚠ Chess was already enabled as skill game type`);
  } else {
    console.log(`  ✓ Chess not yet enabled (expected)`);
  }

  // 9. Enable Chess (gameType 3) as skill game
  console.log(`\nEnabling Chess (gameType 3) as skill game...`);

  const setSkillHash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'setSkillGameType',
    args: [3, true],
    gasPrice: GAS_PRICE,
  });

  console.log(`setSkillGameType tx sent: ${setSkillHash}`);
  const setSkillReceipt = await publicClient.waitForTransactionReceipt({
    hash: setSkillHash,
  });

  if (setSkillReceipt.status !== 'success') {
    throw new Error(`setSkillGameType tx reverted! Hash: ${setSkillHash}`);
  }

  console.log(`setSkillGameType confirmed in block ${setSkillReceipt.blockNumber}`);
  console.log(`  Gas used: ${setSkillReceipt.gasUsed}`);

  // 10. Verify: isSkillGameType(3) should now return true
  const chessSkillAfter = await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: PROXY_ABI,
    functionName: 'isSkillGameType',
    args: [3],
  });
  console.log(`\nisSkillGameType(3) after: ${chessSkillAfter}`);

  if (chessSkillAfter !== true) {
    throw new Error(`setSkillGameType failed! isSkillGameType(3) still returns ${chessSkillAfter}`);
  }
  console.log(`  ✓ Chess enabled as skill game type`);

  // 11. Verify old state intact: read duels(0) to check proxy state
  try {
    const duel0 = await publicClient.readContract({
      address: PROXY_ADDRESS,
      abi: PROXY_ABI,
      functionName: 'duels',
      args: [0n],
    });
    console.log(`\nduels(0) read OK — proxy state intact`);
    console.log(`  player1: ${duel0[0]}`);
    console.log(`  status:  ${duel0[4]}`);
  } catch (e: unknown) {
    // If no duels exist yet, that's fine
    console.log(`\nduels(0) read: ${(e as { shortMessage?: string }).shortMessage || (e as Error).message}`);
    console.log(`  (No duels created yet — this is expected on fresh deployments)`);
  }

  // 12. Summary
  console.log(`\n=== Upgrade v3 Complete ===`);
  console.log(`Old implementation:  ${currentImpl}`);
  console.log(`New implementation:  ${newImplAddress}`);
  console.log(`Proxy:               ${PROXY_ADDRESS}`);
  console.log(`Chess skill enabled: true`);
  console.log(`\nTransaction hashes:`);
  console.log(`  Deploy:           ${deployHash}`);
  console.log(`  Upgrade:          ${upgradeHash}`);
  console.log(`  setSkillGameType: ${setSkillHash}`);
}

main().catch((err) => {
  console.error('\nUpgrade failed:', err);
  process.exit(1);
});
