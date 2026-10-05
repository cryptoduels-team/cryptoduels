/**
 * UUPS proxy upgrade script for CryptoDuelsVault — proposes the upgrade tx
 * to be executed through a Gnosis Safe multisig.
 *
 * This script does NOT sign or send the upgrade directly. It builds and
 * verifies the Safe multisig transaction (calldata, target, value) so the
 * operator can propose it via the Safe UI or API-kit SDK.
 *
 * Usage:
 *   cd contracts
 *   npx hardhat run scripts/safe/upgrade-vault-via-safe.ts --network ronin
 *
 * Required .env:
 *   RPC_URL           — Ronin/Saigon RPC endpoint
 *   SAFE_ADDRESS      — Gnosis Safe proxy address (the multisig)
 *   VAULT_PROXY       — CryptoDuelsVault proxy address
 *   NEW_IMPL          — New implementation contract address
 *   EXPECTED_IMPL     — Expected implementation (optional, for dry-run only)
 *   DRY_RUN           — "true" to read-only verify without proposing tx details
 *
 * Flow:
 *   1. Read current implementation from ERC-1967 slot
 *   2. Verify activeDuelCount == 0
 *   3. Encode upgradeToAndCall calldata
 *   4. Verify new impl matches EXPECTED_IMPL (dry-run) or just checks != current (live)
 *   5. Print Safe tx proposal data (toSign hash, Safe UI link)
 *
 * No external Safe SDK dependency — calldata is encoded manually with viem.
 * Execution happens via Safe UI (ronin.safe.onchainden.com) or api-kit.
 */

import 'dotenv/config';
import {
  type Address,
  createPublicClient,
  encodeFunctionData,
  http,
  isAddress,
  parseAbi,
} from 'viem';
import { ronin } from '../lib/ronin.js';

// ─── ERC-1967 implementation slot ─────────────────────────────────────────

const ERC1967_IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

// ─── Minimal ABIs ─────────────────────────────────────────────────────────

const UUPS_UPGRADE_ABI = parseAbi([
  'function upgradeToAndCall(address newImplementation, bytes data) external',
]);

const VAULT_ADMIN_ABI = parseAbi([
  'function activeDuelCount() external view returns (uint256)',
  'function upgradeDelay() external view returns (uint256)',
  'function pendingUpgradeImpl() external view returns (address)',
  'function nextScheduledUpgrade() external view returns (uint256)',
]);

// ─── Helpers ──────────────────────────────────────────────────────────────

function _hexPad(addr: Address): `0x${string}` {
  return `0x${addr.slice(2).padStart(64, '0')}`;
}

/** Read last-20-bytes (address) from storage at a given slot. */
async function readStorageAddress(
  client: ReturnType<typeof createPublicClient>,
  proxy: Address,
  slot: `0x${string}`,
): Promise<Address> {
  const raw = await client.getStorageAt({ address: proxy, slot });
  if (!raw) throw new Error(`Storage read returned null at slot ${slot}`);
  return `0x${raw.slice(-40)}` as Address;
}

// ─── Main ─────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const rpcUrl = process.env.RPC_URL;
  if (!rpcUrl) {
    console.error('ERROR: RPC_URL not set in .env');
    process.exit(1);
  }

  const safeAddress = process.env.SAFE_ADDRESS;
  if (!safeAddress) {
    console.error('ERROR: SAFE_ADDRESS not set in .env');
    process.exit(1);
  }
  if (!isAddress(safeAddress)) {
    console.error(`ERROR: SAFE_ADDRESS is not a valid address: ${safeAddress}`);
    process.exit(1);
  }

  const vaultProxy = process.env.VAULT_PROXY as Address;
  if (!vaultProxy) {
    console.error('ERROR: VAULT_PROXY not set in .env');
    process.exit(1);
  }
  if (!isAddress(vaultProxy)) {
    console.error(`ERROR: VAULT_PROXY is not a valid address: ${vaultProxy}`);
    process.exit(1);
  }

  const newImpl = process.env.NEW_IMPL as Address;
  if (!newImpl) {
    console.error('ERROR: NEW_IMPL not set in .env');
    process.exit(1);
  }
  if (!isAddress(newImpl)) {
    console.error(`ERROR: NEW_IMPL is not a valid address: ${newImpl}`);
    process.exit(1);
  }

  const expectedImplStr = process.env.EXPECTED_IMPL;
  if (!expectedImplStr || expectedImplStr.trim() === '') {
    console.error(
      'ERROR: EXPECTED_IMPL not set in .env. ' +
        'Set EXPECTED_IMPL=<implementation address> for safety verification.\n',
    );
    process.exit(1);
  }
  const expectedImpl = expectedImplStr.toLowerCase() as Address;
  const dryRun = process.env.DRY_RUN === 'true';

  const client = createPublicClient({ chain: ronin, transport: http(rpcUrl) });

  // --- Pre-flight: verify chainId is Ronin mainnet (2020) ---
  const cid = await client.getChainId();
  if (cid !== 2020) {
    console.error(
      `ERROR: chainId is ${cid}, expected 2020 (Ronin mainnet). ` +
        'Verify RPC_URL points to Ronin mainnet.\n',
    );
    process.exit(1);
  }

  console.log('━ Safe Upgrade — CryptoDuelsVault'.padEnd(44), '━');
  console.log(`  Safe:          ${safeAddress}`);
  console.log(`  Vault proxy:   ${vaultProxy}`);
  console.log(`  New impl:      ${newImpl}`);
  console.log(`  Mode:          ${dryRun ? 'DRY RUN' : 'PROPOSE'}\n`);

  // ─── Step 1: read current implementation ──────────────────────────────

  const currentImpl = await readStorageAddress(client, vaultProxy, ERC1967_IMPL_SLOT);
  console.log(`  Current impl:  ${currentImpl}`);

  if (newImpl.toLowerCase() === currentImpl.toLowerCase()) {
    console.log('\n  New implementation is already set. No upgrade needed.\n');
    return;
  }

  // ─── Step 2: verify no active duels ───────────────────────────────────

  const activeDuelCount = await client.readContract({
    address: vaultProxy,
    abi: VAULT_ADMIN_ABI,
    functionName: 'activeDuelCount',
  });

  if (activeDuelCount > 0n) {
    console.error(
      `\n  ERROR: ${activeDuelCount} active duel(s) exist. Cannot upgrade with active duels.`,
    );
    console.error('  Resolve or cancel duels before proceeding.\n');
    process.exit(1);
  }

  console.log(`  Active duels:  ${Number(activeDuelCount)} ✓\n`);

  // ─── Step 3: verify timelock config (info only) ──────────────────────

  try {
    const upgradeDelay = await client.readContract({
      address: vaultProxy,
      abi: VAULT_ADMIN_ABI,
      functionName: 'upgradeDelay',
    });

    const pendingImpl = await client.readContract({
      address: vaultProxy,
      abi: VAULT_ADMIN_ABI,
      functionName: 'pendingUpgradeImpl',
    });

    if (
      pendingImpl.toLowerCase() !== newImpl.toLowerCase() &&
      pendingImpl !== '0x0000000000000000000000000000000000000000'
    ) {
      console.log(
        `  WARNING: pendingUpgradeImpl is ${pendingImpl}. ` +
          `Proposed NEW_IMPL is ${newImpl}. ` +
          'If this is not the intended upgrade, cancel the pending proposal before proceeding.\n',
      );
    }

    console.log(`  upgradeDelay:  ${Number(upgradeDelay)}s\n`);
  } catch {
    console.log('  Timelock info unavailable (not on this network variant).\n');
  }

  // ─── Step 4: encode calldata ──────────────────────────────────────────

  const upgradeCalldata = encodeFunctionData({
    abi: UUPS_UPGRADE_ABI,
    functionName: 'upgradeToAndCall',
    args: [newImpl, '0x'],
  });

  console.log('  ─ Upgrade Proposal ──────────────────────');
  console.log(`  To:            ${vaultProxy}`);
  console.log(`  Value:         0 ETH`);
  console.log(`  Calldata:      ${upgradeCalldata.slice(0, 10)}…${upgradeCalldata.slice(-8)}`);
  console.log(`  Calldata full: ${upgradeCalldata}`);
  console.log(`  Function:      upgradeToAndCall(${newImpl}, 0x)`);

  // ─── Step 5: safety check (dry-run only) ──────────────────────────────

  if (expectedImpl.length > 2 && newImpl.toLowerCase() !== expectedImpl) {
    console.error(
      `\n  ERROR: NEW_IMPL (${newImpl}) does not match EXPECTED_IMPL (${expectedImpl}).\n` +
        '  Verify the implementation address before proposing to the Safe.',
    );
    process.exit(1);
  }

  if (dryRun) {
    console.log('\n  ✓ DRY RUN complete. No Safe tx proposed.');
    console.log('  To propose, remove DRY_RUN=true and re-run.\n');
    return;
  }

  // ─── Step 6: Safe tx proposal instructions ────────────────────────────

  console.log('\n  ─ Execute via Safe ──────────────────────');
  console.log('  1. Open the Safe UI: https://ronin.safe.onchainden.com');
  console.log(`  2. Select Safe ${safeAddress}`);
  console.log(`  3. New Transaction → ${vaultProxy}`);
  console.log(`     Calldata: ${upgradeCalldata}`);
  console.log('  4. Co-signers confirm via hardware wallet');
  console.log('  5. After threshold: Execute the transaction');
  console.log('');

  // Verify: re-read after proposal (best-effort, may not exist yet)
  console.log('  ─ Post-execution verification ───────────');
  console.log('  After execution, re-run this script to verify:');
  console.log(
    `    VAULT_PROXY=${vaultProxy} NEW_IMPL=${newImpl} RPC_URL=${rpcUrl} npx hardhat run scripts/safe/upgrade-vault-via-safe.ts --network ronin`,
  );
  console.log('  The script will read the ERC-1967 slot and confirm the new impl.\n');
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
