/**
 * UUPS proxy upgrade v4 for CryptoDuelsVault on Saigon testnet.
 *
 * Replaces the broken `block.basefee * 2 + 20 gwei` VRF gas formula (valid on
 * pre-L2 sidechain, stranded callbacks post-OP-Stack-hardfork 2026-05-12) with
 * a configurable `block.basefee + vrfGasPriceOffset`. Default offset 30 gwei
 * is set atomically with the upgrade via `reinitializeV2()`.
 *
 * See engram #1543, sdd/vault-vrf-gas-formula-l2/*. Unblocks Saigon E2E specs
 * `04-full-duel.saigon` and `05-withdraw.saigon` W2.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v4-vrf-gas.ts
 *
 * Requires `DEPLOYER_PRIVATE_KEY` in `.env` (the EOA that owns the proxy).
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
  encodeFunctionData,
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
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
};

// --- Constants ---
const PROXY_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const VRF_COORDINATOR: Address = '0xa155c6e5d0a5e6b6885a80279177dd5aea099743';
const IMPL_SLOT: Hex = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

// L2 priority floor 20 gwei + 5 gwei buffer.
// Live network gas price comes from `publicClient.getGasPrice()` for the
// upgrade tx itself; this fallback only kicks in if the RPC fails.
const GAS_PRICE_FALLBACK = parseGwei('25');

// Default offset that `reinitializeV2()` will set inside the proxy.
const EXPECTED_OFFSET = parseGwei('30');

// Minimal ABI for upgrade + verification.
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
  {
    inputs: [],
    name: 'reinitializeV2',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [],
    name: 'vrfGasPriceOffset',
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
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const account = privateKeyToAccount(pk as `0x${string}`);

  console.log('\n=== CryptoDuelsVault UUPS Upgrade v4 (VRF gas formula L2) ===');
  console.log(`Proxy:           ${PROXY_ADDRESS}`);
  console.log(`VRF Coordinator: ${VRF_COORDINATOR}`);
  console.log(`Deployer:        ${account.address}`);
  console.log(`RPC:             ${rpcUrl}`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });

  // Live gas price for the upgrade tx (avoid the same anti-pattern this upgrade fixes).
  let gasPrice: bigint;
  try {
    gasPrice = await publicClient.getGasPrice();
    console.log(`Gas price (live): ${gasPrice} wei`);
  } catch (e) {
    gasPrice = GAS_PRICE_FALLBACK;
    console.log(`Gas price (fallback): ${gasPrice} wei — RPC getGasPrice failed (${(e as Error).message})`);
  }

  // 1. Read current implementation
  const currentImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!currentImplRaw) throw new Error(`getStorageAt returned undefined for IMPL_SLOT on ${PROXY_ADDRESS}`);
  const currentImpl = `0x${currentImplRaw.slice(-40)}` as Address;
  console.log(`\nCurrent implementation: ${currentImpl}`);

  // 2. Load compiled artifact (type-guarded — `as Hex` would silently accept malformed input).
  const artifactPath = resolve(
    import.meta.dirname ?? '.',
    '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json',
  );
  const artifact = loadArtifact(artifactPath);
  console.log(`Artifact loaded. Bytecode length: ${artifact.bytecode.length} chars`);

  // 3. Deploy new implementation
  console.log('\nDeploying new implementation...');
  const deployData = encodeDeployData({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [VRF_COORDINATOR],
  });

  const deployHash = await walletClient.sendTransaction({ data: deployData, gasPrice });
  console.log(`Deploy tx sent: ${deployHash}`);
  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  if (deployReceipt.status !== 'success') throw new Error(`Deploy tx reverted! Hash: ${deployHash}`);

  const newImplAddress = deployReceipt.contractAddress;
  if (!newImplAddress) {
    throw new Error('Could not determine new implementation address from receipt');
  }
  console.log(`New implementation deployed: ${newImplAddress}`);
  console.log(`  Block: ${deployReceipt.blockNumber} | Gas: ${deployReceipt.gasUsed}`);

  // 4. Call upgradeToAndCall with reinitializeV2 encoded as data.
  // Atomic: implementation swap + V2 init in one tx. If the encoded call
  // reverts (e.g., already reinitialized), the upgrade reverts too — no half-state.
  console.log('\nUpgrading proxy with atomic reinitializeV2()...');
  const reinitData = encodeFunctionData({
    abi: UPGRADE_ABI,
    functionName: 'reinitializeV2',
    args: [],
  });
  console.log(`  reinitializeV2() selector + args: ${reinitData}`);

  const upgradeHash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'upgradeToAndCall',
    args: [newImplAddress, reinitData],
    gasPrice,
  });
  console.log(`Upgrade tx sent: ${upgradeHash}`);
  const upgradeReceipt = await publicClient.waitForTransactionReceipt({ hash: upgradeHash });
  if (upgradeReceipt.status !== 'success') throw new Error(`Upgrade tx reverted! Hash: ${upgradeHash}`);
  console.log(`Upgrade confirmed in block ${upgradeReceipt.blockNumber} | Gas: ${upgradeReceipt.gasUsed}`);

  // 5. Verify implementation slot
  console.log('\n=== Verification ===');
  const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!newImplRaw) throw new Error(`getStorageAt returned undefined for IMPL_SLOT after upgrade`);
  const verifiedImpl = `0x${newImplRaw.slice(-40)}` as Address;
  console.log(`Implementation slot: ${verifiedImpl}`);
  if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
    throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
  }
  console.log('  [OK] Implementation slot matches');

  // 6. Verify vrfCoordinator preserved (state intact)
  const vrfAddr = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'vrfCoordinator',
  })) as Address;
  console.log(`vrfCoordinator(): ${vrfAddr}`);
  if (vrfAddr.toLowerCase() !== VRF_COORDINATOR.toLowerCase()) {
    throw new Error(`VRF coordinator mismatch! Expected ${VRF_COORDINATOR}, got ${vrfAddr}`);
  }
  console.log('  [OK] VRF coordinator matches (state preserved through upgrade)');

  // 7. Verify vrfGasPriceOffset set by reinitializeV2
  const offset = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'vrfGasPriceOffset',
  })) as bigint;
  console.log(`vrfGasPriceOffset(): ${offset} wei = ${Number(offset) / 1e9} gwei`);
  if (offset !== EXPECTED_OFFSET) {
    throw new Error(`Offset mismatch! Expected ${EXPECTED_OFFSET} (30 gwei), got ${offset}`);
  }
  console.log('  [OK] vrfGasPriceOffset == 30 gwei (reinitializeV2 succeeded atomically)');

  // 8. Summary
  console.log('\n=== Upgrade v4 Complete ===');
  console.log(`Old implementation:  ${currentImpl}`);
  console.log(`New implementation:  ${newImplAddress}`);
  console.log(`Proxy:               ${PROXY_ADDRESS}`);
  console.log(`VRF gas formula:     block.basefee + 30 gwei (was: block.basefee * 2 + 20 gwei)`);
  console.log('\nTransaction hashes:');
  console.log(`  Deploy:           ${deployHash}`);
  console.log(`  Upgrade+reinit:   ${upgradeHash}`);
  console.log('\nNext step: lift skips in 04-full-duel.saigon.integration.spec.ts and 05-W2,');
  console.log('then run `node scripts/e2e-integration/run-saigon.mjs` to validate the unblocked specs.');
}

// ─── Helpers ──────────────────────────────────────────────────────────────

type LoadedArtifact = { bytecode: Hex; abi: readonly unknown[] };

function loadArtifact(path: string): LoadedArtifact {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf-8'));
  if (typeof raw !== 'object' || raw === null) {
    throw new Error(`Artifact at ${path} is not a JSON object`);
  }
  const obj = raw as Record<string, unknown>;
  const bytecode = obj.bytecode;
  const abi = obj.abi;
  if (typeof bytecode !== 'string' || !/^0x[0-9a-fA-F]*$/.test(bytecode)) {
    throw new Error(`Artifact bytecode missing or malformed: ${typeof bytecode}`);
  }
  if (!Array.isArray(abi)) {
    throw new Error(`Artifact abi missing or not an array: ${typeof abi}`);
  }
  return { bytecode: bytecode as Hex, abi };
}

main().catch((err) => {
  console.error('\nUpgrade failed:', err);
  process.exit(1);
});
