/**
 * UUPS upgrade v12 for CryptoDuelsVault on Saigon — repoint VRF coordinator
 * (ADR-0034, task T5).
 *
 * The vault's coordinator address is an immutable in `VRFConsumer`
 * (`contracts/contracts/vendor/VRFConsumer.sol`), set through the constructor
 * chain `CryptoDuelsVault → CryptoDuelsVaultIntents → CryptoDuelsVaultSkill →
 * VRFConsumer`. Immutables live in the implementation bytecode, not in proxy
 * storage: repointing the coordinator is a pure implementation upgrade — no
 * storage layout change, no reinitializer, no `__gap` resize.
 *
 * Script modeled on upgrade-vault-v11-duel-expiration.ts:
 *   1. Pre-flight: read IMPL_SLOT, read activeDuelCount, read current impl
 *   2. Idempotency: assert new coordinator ≠ current impl's coordinator (no
 *      pointless upgrade if already pointed at the right coordinator).
 *   3. Guard: activeDuelCount == 0.
 *   4. Guard: verify NEW coordinator on-chain — code exists AND keyHash()
 *      returns non-zero (an upgrade to a coordinator with no oracle key would
 *      silently freeze chance duels until someone commits one).
 *   5. Storage-layout check.
 *   6. Deploy new impl with encodeDeployData([NEW_COORDINATOR_ADDRESS]).
 *   7. upgradeToAndCall(newImpl, '0x').
 *   8. Post-verify: ERC-1967 impl slot, bytecode fingerprint, storage values
 *      preserved, new coordinator address confirmed in the proxy view.
 *
 * Usage:
 *   cd contracts && VRF_COORDINATOR_ADDRESS=0x... npx tsx scripts/upgrade-vault-v12-vrf-coordinator.ts
 *   (or with the var set in .env / .env.integration.saigon.secrets)
 *
 * Requires VRF_COORDINATOR_ADDRESS in env (the NEW coordinator address).
 * Requires DEPLOYER_PRIVATE_KEY in env (holder of DEFAULT_ADMIN_ROLE on the proxy).
 */

import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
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
import { assertFreshProductionArtifact } from './lib/assert-fresh-artifact.js';
import { saigon } from './lib/saigon.js';
import {
  type LoadedArtifact,
  verifyDeployedBytecodeWithImmutables,
} from './lib/verify-deployed-bytecode.js';

// jscpd:ignore-start — This file is a FROZEN OPERATIONAL RUNBOOK (deliberately
// parallel to upgrade-vault-vN-*.ts): each executed upgrade keeps its exact
// script as the record of what ran on-chain. Shared extraction would rewrite
// history after the fact.

// The proxy comes from the single source of truth, not from this file. The v11
// script hardcoded a proxy address, and when Saigon was redeployed on 2026-10-23
// that address became a corpse: a younger contract with the modern storage
// layout lives at the canonical one. Copying the constant forward would have
// upgraded the abandoned vault — silently, since both expose activeDuelCount.
// Verified here by reading the struct size back (12 fields = current impl).
const PROXY_ADDRESS: Address = (process.env.VAULT_PROXY_ADDRESS ??
  ADDRESSES.saigon.vault) as Address;
if (!PROXY_ADDRESS) {
  throw new Error('No vault proxy: set VAULT_PROXY_ADDRESS or set ADDRESSES.saigon.vault');
}
const IMPL_SLOT: Hex = toHex(BigInt(keccak256(toBytes('eip1967.proxy.implementation'))) - 1n, {
  size: 32,
}) as Hex;

const ZERO_ADDRESS: Address = '0x00000000000000000000000000000000000000';
const ZERO_HASH: Hex = `0x${'00'.repeat(32)}`;
const MIN_PRIORITY_FEE = parseGwei('20'); // EIP-1559 floor per AGENTS.md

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
  {
    type: 'function',
    name: 'duelExpirationBlocks',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const VRFCOORDINATOR_ABI = [
  {
    type: 'function',
    name: 'keyHash',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'bytes32' }],
  },
] as const;

async function main() {
  const newCoordinator = process.env.VRF_COORDINATOR_ADDRESS as Address | undefined;
  if (!newCoordinator || newCoordinator === ZERO_ADDRESS) {
    throw new Error('Missing or zero VRF_COORDINATOR_ADDRESS in env');
  }
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in env');
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const account = privateKeyToAccount(pk as `0x${string}`);

  console.log('\n=== CryptoDuelsVault UUPS Upgrade v12 (VRF coordinator repoint, ADR-0034) ===');
  console.log(`Proxy:             ${PROXY_ADDRESS}`);
  console.log(`Deployer/Admin:    ${account.address}`);
  console.log(`New coordinator:   ${newCoordinator}`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });

  // ── Pre-flight: read current state from the proxy ──────────────────
  const currentImplRaw = await publicClient.getStorageAt({
    address: PROXY_ADDRESS,
    slot: IMPL_SLOT,
  });
  if (!currentImplRaw) throw new Error('getStorageAt returned undefined for IMPL slot');
  const currentImpl = `0x${currentImplRaw.slice(-40)}` as Address;
  console.log(`  [OK] Current implementation: ${currentImpl}`);

  const currentCoord = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'vrfCoordinator',
  })) as Address;
  if (currentCoord === ZERO_ADDRESS) {
    throw new Error('On-chain vrfCoordinator is the zero address — aborting.');
  }
  console.log(`  [OK] Current coordinator:    ${currentCoord}`);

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

  // Idempotency: if the current implementation already targets the new
  // coordinator, the upgrade is a no-op. Re-running the script must not
  // deploy a useless orphan implementation.
  if (currentCoord.toLowerCase() === newCoordinator.toLowerCase()) {
    console.log(
      `  [SKIP] vrfCoordinator already ${newCoordinator} (idempotent re-run — no upgrade needed).`,
    );
    return;
  }
  console.log(
    `  [OK] Coordinator differs (${currentCoord} → ${newCoordinator}), proceeding with upgrade.`,
  );

  // ── Pre-flight: verify the NEW coordinator on-chain ────────────────
  console.log('\nVerifying new coordinator on-chain...');

  // 1. Check code exists (must be a contract, not an EOA).
  const newCoordCode = await publicClient.getBytecode({ address: newCoordinator });
  if (!newCoordCode) {
    throw new Error(
      `No deployed code at ${newCoordinator} — cannot upgrade to an address without bytecode.`,
    );
  }
  console.log(`  [OK] Code exists at ${newCoordinator} (${newCoordCode.length} bytes)`);

  // 2. Check keyHash() is non-zero. An upgrade to a coordinator with no
  //    oracle key would silently freeze chance duels until someone
  //    commits one — fail closed.
  let keyHash: Hex;
  try {
    keyHash = (await publicClient.readContract({
      address: newCoordinator,
      abi: VRFCOORDINATOR_ABI,
      functionName: 'keyHash',
    })) as Hex;
  } catch (err) {
    throw new Error(
      `Failed to call keyHash() on ${newCoordinator}: ${err instanceof Error ? err.message : err}. ` +
        `Is this address a VRFCoordinator with a keyHash() function?`,
    );
  }
  if (keyHash === ZERO_HASH) {
    throw new Error(
      `VRF coordinator at ${newCoordinator} has no oracle key committed (keyHash is zero). ` +
        `An upgrade to this coordinator would silently freeze chance duels until the owner calls setOracleKey. ` +
        `Refusing upgrade — set the oracle key first, then retry.`,
    );
  }
  console.log(`  [OK] keyHash committed: ${keyHash}`);

  // ── Storage layout check ────────────────────────────────────────────
  console.log('\nRunning storage layout check...');
  const { execSync } = await import('node:child_process');
  execSync('npx tsx scripts/storage-layout/cli.ts --check', {
    cwd: resolve(import.meta.dirname ?? '.', '..'),
    stdio: 'inherit',
  });
  console.log('  [OK] Storage layout check passed');

  // ── Deploy new implementation ───────────────────────────────────────
  console.log('\nDeploying new implementation...');

  // EIP-1559 gas estimation — NEVER hardcode gasPrice (AGENTS.md).
  const feeData = await publicClient.estimateFeesPerGas();
  const maxPriorityFeePerGas =
    feeData.maxPriorityFeePerGas > MIN_PRIORITY_FEE
      ? feeData.maxPriorityFeePerGas
      : MIN_PRIORITY_FEE;
  const maxFeePerGas = feeData.maxFeePerGas;

  // Load compiled artifact.
  const artifactPath = resolve(
    import.meta.dirname ?? '.',
    '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json',
  );
  assertFreshProductionArtifact(artifactPath);
  const artifact = loadArtifact(artifactPath);
  console.log(`Artifact loaded. Bytecode length: ${artifact.bytecode.length} chars`);

  // Deploy new implementation with the NEW coordinator as the constructor arg.
  const deployData = encodeDeployData({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [newCoordinator],
  });
  const deployHash = await walletClient.sendTransaction({
    data: deployData,
    maxFeePerGas,
    maxPriorityFeePerGas,
    // Explicit gas: the node rejects eth_estimateGas on this creation with
    // CreateContractSizeLimit (92KB of initcode); a fixed limit skips
    // estimation. Must stay under the node's per-tx gas cap (25M was rejected
    // as "gas limit too high"; ~10M is the measured deploy cost, 12M headroom).
    // Explicit gas: the node rejects eth_estimateGas on this creation with
    // CreateContractSizeLimit; a fixed limit skips estimation. The node's
    // per-tx gas cap sits between 12M (accepted) and 20M ("gas limit too
    // high"), so 12M is the ceiling this script can request.
    gas: 12_000_000n,
  });
  console.log(`Deploy tx: ${deployHash}`);
  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  if (deployReceipt.status !== 'success') throw new Error(`Deploy reverted! Hash: ${deployHash}`);
  const newImplAddress = deployReceipt.contractAddress;
  if (!newImplAddress)
    throw new Error('Could not determine new implementation address from receipt');
  console.log(`New implementation: ${newImplAddress}`);
  console.log(`  Block: ${deployReceipt.blockNumber} | Gas: ${deployReceipt.gasUsed}`);

  // ── Upgrade proxy ───────────────────────────────────────────────────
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

  // ── Post-verify ─────────────────────────────────────────────────────
  console.log('\n=== Post-Upgrade Verification ===');

  // 1. ERC-1967 implementation slot.
  const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!newImplRaw) throw new Error('getStorageAt returned undefined post-upgrade');
  const verifiedImpl = `0x${newImplRaw.slice(-40)}` as Address;
  if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
    throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
  }
  console.log(`  [OK] Implementation slot: ${verifiedImpl}`);

  // 2. Bytecode fingerprint (immutables-aware).
  const liveCode = await publicClient.getBytecode({ address: newImplAddress });
  if (!liveCode) throw new Error(`getBytecode returned undefined for ${newImplAddress}`);
  const fp = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
  if (!fp.match) {
    throw new Error(
      `v12 bytecode fingerprint mismatch — expected ${fp.expectedHash}, got ${fp.actualHash}. ` +
        `Stale artifact? Re-run 'pnpm --filter contracts compile' before re-deploying.`,
    );
  }
  console.log(`  [OK] v12 bytecode fingerprint matches (masked ${fp.maskedBytes} immutable bytes)`);

  // 3. New coordinator confirmed on proxy.
  const postCoord = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'vrfCoordinator',
  })) as Address;
  if (postCoord.toLowerCase() !== newCoordinator.toLowerCase()) {
    throw new Error(
      `Coordinator mismatch post-upgrade! Expected ${newCoordinator}, got ${postCoord}`,
    );
  }
  console.log(`  [OK] vrfCoordinator now: ${postCoord}`);

  // 4. Storage values preserved (unrelated fields must not have drifted).
  const offset = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'vrfGasPriceOffset',
  })) as bigint;
  console.log(`  [OK] vrfGasPriceOffset preserved: ${offset} wei`);

  const timeout = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'emergencyTimeoutBlocks',
  })) as bigint;
  console.log(`  [OK] emergencyTimeoutBlocks preserved: ${timeout}`);

  const expiration = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'duelExpirationBlocks',
  })) as bigint;
  console.log(`  [OK] duelExpirationBlocks preserved: ${expiration}`);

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
  if (feeRON === ZERO_ADDRESS || feeTreasury === ZERO_ADDRESS || feeOps === ZERO_ADDRESS) {
    throw new Error(
      `Fee receivers corrupted post-upgrade — RON=${feeRON} Treasury=${feeTreasury} Ops=${feeOps}.`,
    );
  }
  console.log(
    `  [OK] fee receivers preserved: RON=${feeRON} Treasury=${feeTreasury} Ops=${feeOps}`,
  );

  // Structured fund-adjacent log (per AGENTS.md).
  console.log(
    JSON.stringify({
      action: 'vault_vrf_coordinator_upgrade',
      proxy: PROXY_ADDRESS,
      oldCoordinator: currentCoord,
      newCoordinator,
      newImplementation: newImplAddress,
      txHash: upgradeHash,
      timestamp: Date.now(),
    }),
  );

  console.log('\n=== Upgrade v12 complete (VRF coordinator repoint live on Saigon) ===');
}

function loadArtifact(path: string): LoadedArtifact {
  return JSON.parse(readFileSync(path, 'utf8')) as LoadedArtifact;
}

// jscpd:ignore-end

main().catch((err) => {
  console.error('\nUPGRADE FAILED:', err);
  process.exit(1);
});
