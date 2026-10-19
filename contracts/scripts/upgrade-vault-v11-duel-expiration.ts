/**
 * UUPS upgrade v11 for CryptoDuelsVault on Saigon — duel expiration (ADR-0021).
 *
 * Adds `duelExpirationBlocks` (default 300 blocks = 10 min at 2 s/block) and the permissionless
 * `expireDuel()` refund path. Storage layout is slot-compatible with deployed
 * proxies: the new var is appended pre-gap with `__gap` shrunk 29 → 28 (same
 * pattern as the V8 `fallbackRevealAt` insertion — the inserted slot was a
 * never-written gap entry, always zero).
 *
 * Script modeled on upgrade-vault-v10-vrf-stability.ts:
 *   1. Pre-flight: verify coordinator 0xa60c1e07..., read IMPL_SLOT
 *   2. activeDuelCount==0 gate — REVERT if any active duels
 *   3. storage:check via contracts/scripts/storage-layout/cli.ts
 *   4. Deploy new impl with encodeDeployData([VRF_COORDINATOR])
 *   5. upgradeToAndCall(newImpl, '0x')
 *   6. reinitializeV9() — seeds duelExpirationBlocks=300 (initializer version
 *      9 is free: the live proxy is at version 6; script "v9/v10" labels are
 *      source versions, not initializer versions)
 *   7. Post-verify: implementation slot, bytecode fingerprint (immutables-aware),
 *      preserved storage, duelExpirationBlocks == 300
 *
 * Usage:
 *   cd contracts && DEPLOYER_PRIVATE_KEY=0x... npx tsx scripts/upgrade-vault-v11-duel-expiration.ts
 *   (or with the vars set in .env / .env.integration.saigon.secrets)
 *
 * Requires DEPLOYER_PRIVATE_KEY in env (holder of DEFAULT_ADMIN_ROLE on the proxy).
 */

import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  encodeDeployData,
  type Hex,
  http,
  keccak256,
  parseGwei,
  toBytes,
  toHex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
import {
  type LoadedArtifact,
  verifyDeployedBytecodeWithImmutables,
} from './lib/verify-deployed-bytecode.js';

// jscpd:ignore-start — This file is a FROZEN OPERATIONAL RUNBOOK (deliberately
// parallel to upgrade-vault-vN-*.ts): each executed upgrade keeps its exact
// script as the record of what ran on-chain. Shared extraction would rewrite
// history after the fact.

const PROXY_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const VRF_COORDINATOR: Address = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
const IMPL_SLOT: Hex = toHex(BigInt(keccak256(toBytes('eip1967.proxy.implementation'))) - 1n, {
  size: 32,
}) as Hex;

const ZERO_ADDRESS: Address = '0x0000000000000000000000000000000000000000';
const MIN_PRIORITY_FEE = parseGwei('20'); // EIP-1559 floor per contracts/AGENTS.md

/** Value reinitializeV9 seeds — must match the contract's seeding constant. */
const EXPECTED_EXPIRATION_BLOCKS = 300n; // 10 min at the measured 2 s/block

const UPGRADE_ABI = [
  {
    type: 'function',
    name: 'upgradeToAndCall',
    stateMutability: 'payable',
    inputs: [
      { name: 'newImplementation', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'reinitializeV9',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'duelExpirationBlocks',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'vrfCoordinator',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'vrfGasPriceOffset',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'emergencyTimeoutBlocks',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'duelCounter',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'activeDuelCount',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'feeReceiverRON',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'feeReceiverTreasury',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'feeReceiverOps',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
] as const;

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in env');
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const account = privateKeyToAccount(pk as `0x${string}`);

  console.log('\n=== CryptoDuelsVault UUPS Upgrade v11 (duel expiration, ADR-0021) ===');
  console.log(`Proxy:           ${PROXY_ADDRESS}`);
  console.log(`Deployer/Admin:  ${account.address}`);
  console.log(`Coordinator:     ${VRF_COORDINATOR} (preserved)`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });

  // Pre-flight: read the CURRENT coordinator — the new implementation must
  // preserve it as the constructor immutable. The ledger documents that the
  // live coordinator is the TestnetVRFCoordinator v3 (0xEa89B2d4...), NOT the
  // canonical Chainlink one — asserting the canonical address here would
  // brick the vault's VRF path.
  const currentCoord = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'vrfCoordinator',
  })) as Address;
  if (currentCoord === ZERO_ADDRESS) {
    throw new Error('On-chain vrfCoordinator is the zero address — aborting.');
  }
  console.log(`  [OK] vrfCoordinator (to preserve as immutable): ${currentCoord}`);

  // Read current implementation.
  const currentImplRaw = await publicClient.getStorageAt({
    address: PROXY_ADDRESS,
    slot: IMPL_SLOT,
  });
  if (!currentImplRaw) throw new Error('getStorageAt returned undefined for IMPL slot');
  const currentImpl = `0x${currentImplRaw.slice(-40)}` as Address;
  console.log(`  [OK] Current implementation: ${currentImpl}`);

  // Gate: activeDuelCount must be 0 — upgrade blocked if any active duels.
  const activeDuelCount = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'activeDuelCount',
  })) as bigint;
  if (activeDuelCount > 0n) {
    throw new Error(
      `REVERT — activeDuelCount is ${activeDuelCount} (must be 0 for upgrade). Wait for duels to resolve or cancel.`,
    );
  }
  console.log(`  [OK] activeDuelCount: ${activeDuelCount} (gate passed)`);

  // Storage layout check — run the existing storage-layout CLI tool.
  // Fail-loud: a failing layout check means the upgrade MUST NOT proceed.
  console.log('\nRunning storage layout check...');
  const { execSync } = await import('node:child_process');
  execSync('npx tsx scripts/storage-layout/cli.ts --check', {
    cwd: resolve(import.meta.dirname ?? '.', '..'),
    stdio: 'inherit',
  });
  console.log('  [OK] Storage layout check passed');

  // EIP-1559 gas estimation — NEVER hardcode gasPrice (contracts/AGENTS.md).
  const feeData = await publicClient.estimateFeesPerGas();
  const maxPriorityFeePerGas =
    feeData.maxPriorityFeePerGas > MIN_PRIORITY_FEE
      ? feeData.maxPriorityFeePerGas
      : MIN_PRIORITY_FEE;
  const maxFeePerGas = feeData.maxFeePerGas;
  console.log(
    `EIP-1559 gas:   maxFeePerGas=${maxFeePerGas} wei, maxPriorityFeePerGas=${maxPriorityFeePerGas} wei`,
  );

  // Load compiled artifact.
  const artifactPath = resolve(
    import.meta.dirname ?? '.',
    '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json',
  );
  const artifact = loadArtifact(artifactPath);
  console.log(`Artifact loaded. Bytecode length: ${artifact.bytecode.length} chars`);

  // Deploy V11 implementation preserving the LIVE coordinator immutable.
  console.log('\nDeploying V11 implementation...');
  const deployData = encodeDeployData({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [currentCoord],
  });
  const deployHash = await walletClient.sendTransaction({
    data: deployData,
    maxFeePerGas,
    maxPriorityFeePerGas,
  });
  console.log(`Deploy tx: ${deployHash}`);
  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  if (deployReceipt.status !== 'success') throw new Error(`Deploy reverted! Hash: ${deployHash}`);
  const newImplAddress = deployReceipt.contractAddress;
  if (!newImplAddress)
    throw new Error('Could not determine new implementation address from receipt');
  console.log(`New implementation: ${newImplAddress}`);
  console.log(`  Block: ${deployReceipt.blockNumber} | Gas: ${deployReceipt.gasUsed}`);

  // upgradeToAndCall with empty calldata — state-mutating init is a separate,
  // verified step below (ADR-0021 has one, unlike v9/v10 which had none).
  console.log('\nUpgrading proxy (upgradeToAndCall, empty calldata)...');
  let upgradeHash: `0x${string}`;
  try {
    upgradeHash = await walletClient.writeContract({
      address: PROXY_ADDRESS,
      abi: UPGRADE_ABI,
      functionName: 'upgradeToAndCall',
      args: [newImplAddress, '0x'],
      maxFeePerGas,
      maxPriorityFeePerGas,
    });
    console.log(`Upgrade tx: ${upgradeHash}`);
    const upgradeReceipt = await publicClient.waitForTransactionReceipt({ hash: upgradeHash });
    if (upgradeReceipt.status !== 'success')
      throw new Error(`Upgrade reverted! Hash: ${upgradeHash}`);
    console.log(
      `Upgrade confirmed block ${upgradeReceipt.blockNumber} | Gas: ${upgradeReceipt.gasUsed}`,
    );
  } catch (upgradeErr) {
    // Impl contract is now orphaned on-chain — log its address for manual cleanup before rethrowing.
    console.error(
      `ORPHANED IMPL: ${newImplAddress} deployed but proxy upgrade failed. ` +
        `Deploy tx: ${deployHash}. Manual cleanup may be needed.`,
    );
    throw upgradeErr;
  }

  // NEW for ADR-0021: seed duelExpirationBlocks via reinitializeV9.
  // The live proxy is at initializer version 6 (V7/V8 upgrades added no
  // reinitializers), so version 9 is the first free slot. While the value is
  // 0, expireDuel reverts DuelExpirationNotSeeded — a skipped init is safe
  // (expiration disabled), never instant-expiry.
  console.log('\nSeeding duelExpirationBlocks (reinitializeV9)...');
  const preSeed = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'duelExpirationBlocks',
  })) as bigint;
  if (preSeed !== 0n) {
    console.log(`  [SKIP] already seeded: ${preSeed.toString()} (idempotent re-run)`);
  } else {
    const initHash = await walletClient.writeContract({
      address: PROXY_ADDRESS,
      abi: UPGRADE_ABI,
      functionName: 'reinitializeV9',
      args: [],
      maxFeePerGas,
      maxPriorityFeePerGas,
    });
    console.log(`Init tx: ${initHash}`);
    const initReceipt = await publicClient.waitForTransactionReceipt({ hash: initHash });
    if (initReceipt.status !== 'success')
      throw new Error(`reinitializeV9 reverted! Hash: ${initHash}`);
    console.log(`Init confirmed block ${initReceipt.blockNumber} | Gas: ${initReceipt.gasUsed}`);
  }

  // Post-verify: implementation pointer, bytecode fingerprint, preserved storage.
  console.log('\n=== Post-Upgrade Verification ===');
  const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!newImplRaw) throw new Error('getStorageAt returned undefined post-upgrade');
  const verifiedImpl = `0x${newImplRaw.slice(-40)}` as Address;
  if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
    throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
  }
  console.log(`  [OK] Implementation slot: ${verifiedImpl}`);

  // Bytecode fingerprint via immutable-aware helper.
  const liveCode = await publicClient.getBytecode({ address: newImplAddress });
  if (!liveCode) throw new Error(`getBytecode returned undefined for ${newImplAddress}`);
  const fp = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
  if (!fp.match) {
    throw new Error(
      `V11 bytecode fingerprint mismatch — expected ${fp.expectedHash}, got ${fp.actualHash}. ` +
        `Stale artifact? Re-run 'pnpm --filter contracts compile' before re-deploying.`,
    );
  }
  console.log(`  [OK] V11 bytecode fingerprint matches (masked ${fp.maskedBytes} immutable bytes)`);

  // Verify preserved storage fields.
  const postCoord = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'vrfCoordinator',
  })) as Address;
  if (postCoord.toLowerCase() !== currentCoord.toLowerCase()) {
    throw new Error(
      `Coordinator mismatch post-upgrade! Expected ${currentCoord}, got ${postCoord}`,
    );
  }
  console.log(`  [OK] vrfCoordinator preserved: ${postCoord}`);

  const offset = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'vrfGasPriceOffset',
  })) as bigint;
  console.log(`  [OK] vrfGasPriceOffset preserved: ${offset} wei (${Number(offset) / 1e9} gwei)`);

  const timeout = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'emergencyTimeoutBlocks',
  })) as bigint;
  console.log(`  [OK] emergencyTimeoutBlocks preserved: ${timeout}`);

  const counter = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'duelCounter',
  })) as bigint;
  console.log(`  [OK] duelCounter preserved: ${counter}`);

  const feeRON = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'feeReceiverRON',
  })) as Address;
  const feeTreasury = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'feeReceiverTreasury',
  })) as Address;
  const feeOps = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'feeReceiverOps',
  })) as Address;
  const ZERO: Address = '0x0000000000000000000000000000000000000000';
  if (feeRON === ZERO || feeTreasury === ZERO || feeOps === ZERO) {
    throw new Error(
      `Fee receivers corrupted post-upgrade — RON=${feeRON} Treasury=${feeTreasury} Ops=${feeOps}.`,
    );
  }
  console.log(
    `  [OK] fee receivers preserved: RON=${feeRON} Treasury=${feeTreasury} Ops=${feeOps}`,
  );

  // NEW: the seeded expiration window.
  const seeded = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'duelExpirationBlocks',
  })) as bigint;
  if (seeded !== EXPECTED_EXPIRATION_BLOCKS) {
    throw new Error(
      `duelExpirationBlocks post-init is ${seeded.toString()} — expected ${EXPECTED_EXPIRATION_BLOCKS.toString()}.`,
    );
  }
  console.log(`  [OK] duelExpirationBlocks seeded: ${seeded} (10 min at 2 s/block)`);

  console.log('\n=== Upgrade v11 complete (ADR-0021 live on Saigon) ===');
}

function loadArtifact(path: string): LoadedArtifact {
  return JSON.parse(readFileSync(path, 'utf8')) as LoadedArtifact;
}

// jscpd:ignore-end

main().catch((err) => {
  console.error('\nUPGRADE FAILED:', err);
  process.exit(1);
});
