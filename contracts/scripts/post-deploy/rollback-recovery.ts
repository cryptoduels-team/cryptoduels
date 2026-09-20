/**
 * Post-deploy rollback/recovery — recover from a failed/stuck UUPS upgrade.
 *
 * Verifies the current implementation address on the deployed proxy against
 * the expected implementation from the deployment artifact, and prepares a
 * replay of the upgrade call when they mismatch.
 *
 * This script is read-only by default (DRY_RUN=true). Set DRY_RUN=false and
 * confirm the prompt before sending any transaction.
 *
 * Usage (dry-run):
 *   cd contracts && npx hardhat run scripts/post-deploy/rollback-recovery.ts \
 *     --network ronin
 *
 * Usage (recovery):
 *   DRY_RUN=false npx hardhat run scripts/post-deploy/rollback-recovery.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY   — address must hold DEFAULT_ADMIN_ROLE
 *   VAULT_ADDRESS          — CryptoDuelsVault proxy address
 *   ARTIFACT_PATH          — path to the deployment JSON artifact (e.g. deployments/ronin/CryptoDuelsVault_Implementation.json)
 *   RONIN_RPC_URL          — Ronin mainnet RPC
 */

import 'dotenv/config';
import { readFileSync } from 'node:fs';

import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  parseAbi,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ronin } from '../lib/ronin.js';

// --- ERC-1967 implementation slot (canonical, no numeric literal) ---
const IMPLEMENTATION_SLOT: `0x${string}` =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

function parsePrivateKey(raw: string): `0x${string}` {
  if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('DEPLOYER_PRIVATE_KEY must be a 0x-prefixed 32-byte hex');
  }
  return raw as `0x${string}`;
}

async function main(): Promise<void> {
  const rawKey = process.env.DEPLOYER_PRIVATE_KEY;
  const dryRun = process.env.DRY_RUN !== 'false';

  if (!rawKey) {
    console.error('ERROR: DEPLOYER_PRIVATE_KEY not set in .env');
    process.exit(1);
  }
  const privateKey = parsePrivateKey(rawKey);

  const vaultRaw = process.env.VAULT_ADDRESS;
  if (!vaultRaw || !isAddress(vaultRaw)) {
    console.error('ERROR: VAULT_ADDRESS must be a valid Ethereum address');
    process.exit(1);
  }
  const vaultAddress = vaultRaw as `0x${string}`;

  const artifactPath = process.env.ARTIFACT_PATH;
  if (!artifactPath) {
    console.error('ERROR: ARTIFACT_PATH not set in .env');
    console.error('  Set ARTIFACT_PATH=<path-to-Implementation-deployment.json> in .env');
    process.exit(1);
  }

  const rpcUrl = process.env.RONIN_RPC_URL;
  if (!rpcUrl) {
    console.error('ERROR: RONIN_RPC_URL not set in .env');
    process.exit(1);
  }

  const account = privateKeyToAccount(privateKey);
  const publicClient = createPublicClient({ chain: ronin, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: ronin, transport: http(rpcUrl) });

  const blockNumber = await publicClient.getBlockNumber();
  console.log(`\n[RECOVERY] Ronin mainnet, block #${blockNumber}\n`);
  console.log(`Deployer: ${account.address}`);
  console.log(`Vault:    ${vaultAddress}`);
  console.log(`Artifact: ${artifactPath}`);
  console.log(`Mode:     ${dryRun ? 'DRY RUN (read-only)' : 'LIVE (may send transactions)'}\n`);

  // --- Load deployment artifact ---
  let artifact: Record<string, unknown>;
  try {
    artifact = JSON.parse(readFileSync(artifactPath, 'utf-8')) as Record<string, unknown>;
  } catch (err) {
    console.error(`ERROR: Failed to read artifact from ${artifactPath}`);
    console.error(`  ${(err as Error).message}`);
    process.exit(1);
  }

  // --- Read current implementation from proxy slot ---
  console.log('— Reading current implementation from proxy slot —');
  const currentImplHex = await publicClient.getStorageAt({
    address: vaultAddress,
    slot: IMPLEMENTATION_SLOT,
  });
  const currentImpl = currentImplHex
    ? (`0x${currentImplHex.slice(-40)}` as `0x${string}`)
    : undefined;

  if (!currentImpl || !isAddress(currentImpl)) {
    console.error('ERROR: No implementation address found in proxy slot.');
    console.error('  The proxy may be uninitialized or corrupted.');
    process.exit(1);
  }

  console.log(`Current implementation: ${currentImpl}\n`);

  // --- Extract expected implementation from artifact ---
  const metadata = artifact.metadata as Record<string, unknown> | undefined;
  const deployedBytecodeHash = artifact.deployedBytecode as string | undefined;

  // Try to find the expected address from the artifact's metadata (hardhat-deploy)
  // The artifact's address field should be the implementation address for UUPS.
  const art = artifact as Record<string, string>;

  if (!art.contractName || !art.contractName.includes('Vault')) {
    console.error('ERROR: artifact does not contain "Vault" in contractName.');
    process.exit(1);
  }

  const rawAddress = art.address;
  if (!rawAddress || !isAddress(rawAddress)) {
    console.error('ERROR: artifact address is missing or invalid.');
    process.exit(1);
  }
  const expectedAddress = rawAddress.toLowerCase() as `0x${string}`;

  if (!expectedAddress) {
    console.warn('WARNING: No "address" field in artifact. Cannot determine expected implementation.');
    console.log('  The proxy slot shows:', currentImpl);
    console.log('  Set ARTIFACT_PATH to a proper deployment artifact for automated comparison.\n');
    process.exit(0);
  }

  console.log(`Expected implementation: ${expectedAddress}\n`);

  // --- Compare ---
  if (currentImpl.toLowerCase() === expectedAddress.toLowerCase()) {
    console.log('✓ Implementation matches — no recovery needed.');
    console.log(`  Current: ${currentImpl}`);
    console.log(`  Expected: ${expectedAddress}`);
    process.exit(0);
  }

  console.error('✗ Implementation MISMATCH — recovery needed!');
  console.error(`  Current (proxy slot): ${currentImpl}`);
  console.error(`  Expected (artifact):  ${expectedAddress}`);
  console.error(
    '  Likely cause: upgrade tx reverted (slot not changed), stale/wrong artifact, or partial execution.\n',
  );

  if (dryRun) {
    console.log('[DRY RUN] — would prepare upgrade replay to', expectedAddress);
    process.exit(0);
  }

  // --- Non-interactive guard ---
  if (!process.stdin.isTTY) {
    console.error('ERROR: non-interactive terminal: confirmation unavailable');
    process.exit(1);
  }

  // --- Confirm and replay ---

  const abi = parseAbi([
    'function upgradeToAndCall(address newImplementation, bytes data)',
  ]);

  // --- Preflight guards before confirmation ---

  // (a) Bytecode guard: artifact address must have deployed code
  const code = await publicClient.getCode({ address: expectedAddress });
  if (!code || code === '0x') {
    console.error(
      'ERROR: artifact address has no deployed bytecode — refusing to upgrade.',
    );
    process.exit(1);
  }

  // (b) Role guard: account must hold DEFAULT_ADMIN_ROLE
  const DEFAULT_ADMIN_ROLE = '0x' + '0'.repeat(64) as `0x${string}`;
  const roleAbi = parseAbi([
    'function hasRole(bytes32 role, address account) view returns (bool)',
  ]);
  const hasRole = await publicClient.readContract({
    address: vaultAddress,
    abi: roleAbi,
    functionName: 'hasRole',
    args: [DEFAULT_ADMIN_ROLE, account.address],
  });
  if (!hasRole) {
    console.error(
      'ERROR: deployer does not have DEFAULT_ADMIN_ROLE on the vault.',
    );
    process.exit(1);
  }

  // (c) Simulation guard: simulate the upgrade before sending
  const upgradeAbi = parseAbi([
    'function upgradeToAndCall(address newImplementation, bytes data)',
  ]);
  try {
    await publicClient.simulateContract({
      address: vaultAddress,
      abi: upgradeAbi,
      functionName: 'upgradeToAndCall',
      args: [expectedAddress, '0x' as `0x${string}`],
      account,
    });
  } catch (simErr) {
    const reason =
      simErr instanceof Error ? simErr.message : String(simErr);
    console.error(
      `ERROR: upgradeToAndCall simulation would revert — ${reason}`,
    );
    process.exit(1);
  }

  console.log(`Target implementation: ${expectedAddress}`);
  console.log('Would call: vault.upgradeToAndCall(' + expectedAddress + ', "0x")');
  console.log('\n⚠️  This will send a transaction to ROLLBACK the upgrade.');
  console.log('   This is a LIVE operation. Confirm below:');

  console.log('\nType "YES RECOVERY" to proceed:');

  const confirm = await new Promise<string>((resolve) => {
    process.stdin.once('data', (data) => {
      resolve(data.toString().trim());
    });
  });

  if (confirm !== 'YES RECOVERY') {
    console.log('Aborted.');
    process.stdin.destroy();
    process.exit(0);
  }

  console.log('\nSending upgradeToAndCall(...) transaction...');
  const hash = await walletClient.writeContract({
    address: vaultAddress,
    abi,
    functionName: 'upgradeToAndCall',
    args: [expectedAddress, '0x'],
  });

  console.log(`Tx sent: ${hash}`);

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    console.error('✗ FAILED — upgradeToAndCall() tx reverted.');
    process.exit(1);
  }

  console.log(`✓ Replayed upgrade (block #${receipt.blockNumber})`);

  // --- Verify ---
  const verified = await publicClient.getStorageAt({
    address: vaultAddress,
    slot: IMPLEMENTATION_SLOT,
  });
  const verifiedImpl = verified
    ? (`0x${verified.slice(-40)}` as `0x${string}`)
    : undefined;

  if (verifiedImpl?.toLowerCase() === expectedAddress.toLowerCase()) {
    console.log('✓ Verified: proxy now points to expected implementation.');
    console.log(`  New implementation: ${verifiedImpl}`);
  } else {
    console.error('✗ Verification failed — storage slot does not match.');
    process.exit(1);
  }

  process.stdin.destroy();
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});