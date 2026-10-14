/**
 * Emergency unpause script — resumes CryptoDuelsVault after a pause.
 *
 * Counterpart of pause-contracts.ts. Run it only after the root cause of the
 * pause has been fixed and verified (hotfix deployed, vulnerability patched).
 * Unpausing re-enables deposits and duel creation; withdrawals and cancels
 * were never paused.
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/emergency/unpause-contracts.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY  — address must hold DEFAULT_ADMIN_ROLE
 *   RONIN_RPC_URL         — Ronin mainnet RPC
 *   VAULT_ADDRESS         — CryptoDuelsVault proxy address
 */

import 'dotenv/config';
import { type Address, isAddress, parseAbi } from 'viem';
import { connectOperatorFromEnv, ScriptSetupError } from '../lib/script-setup.js';

// --- Contract addresses (resolved from .env) ---
const vaultRaw = process.env.VAULT_ADDRESS;
if (!vaultRaw) {
  console.error('ERROR: VAULT_ADDRESS not set in .env');
  console.error('  Set VAULT_ADDRESS=<CryptoDuelsVault proxy address> in .env');
  process.exit(1);
}
if (!isAddress(vaultRaw)) {
  console.error(`ERROR: VAULT_ADDRESS is not a valid Ethereum address: ${vaultRaw}`);
  process.exit(1);
}
const VAULT_ADDRESS: Address = vaultRaw as Address;

const vaultAbi = parseAbi([
  'function paused() view returns (bool)',
  'function unpause() external',
  'function activeDuelCount() view returns (uint256)',
]);

async function main(): Promise<void> {
  const { account, publicClient, walletClient } = await connectOperatorFromEnv();

  // --- Pre-flight: verify vault has deployed code ---
  const vaultCode = await publicClient.getCode({ address: VAULT_ADDRESS });
  if (!vaultCode || vaultCode === '0x') {
    console.error(
      `ERROR: VAULT_ADDRESS has no deployed code at ${VAULT_ADDRESS}. ` +
        'Verify the address and network.\n',
    );
    process.exit(1);
  }

  const blockNumber = await publicClient.getBlockNumber();
  console.log(`\n[RECOVERY] Ronin mainnet, block #${blockNumber}\n`);
  console.log(`Deployer: ${account.address}`);
  console.log(`Vault:    ${VAULT_ADDRESS}\n`);

  // --- Pre-flight checks ---
  const isPaused = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'paused',
  });

  if (!isPaused) {
    console.warn('Vault is not paused. No action needed.');
    return;
  }

  const activeDuels = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'activeDuelCount',
  });

  console.log(`Active duels: ${activeDuels}`);
  console.log('Unpause will re-enable deposits and createDuel.\n');
  console.log('Pre-unpause checklist (root cause must be DONE before continuing):');
  console.log('  1. Fix deployed / vulnerability patched');
  console.log('  2. Fresh duel resolves end-to-end (Saigon first if applicable)');
  console.log('  3. INV-Accounting verified: balances + escrow + fees == USDC.balanceOf(vault)\n');

  // --- Dry-run check ---
  if (process.env.DRY_RUN === 'true') {
    console.log('[DRY RUN] Would call unpause() on', VAULT_ADDRESS);
    return;
  }

  // --- Execute unpause ---
  console.log('Calling unpause()...');
  const hash = await walletClient.writeContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'unpause',
  });
  console.log(`Tx sent: ${hash}`);

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    console.error('FAILED — unpause() tx reverted.');
    process.exit(1);
  }

  console.log(`✓ Unpaused (block #${receipt.blockNumber})\n`);

  // --- Verify (never trust receipt.status alone — repo rule) ---
  const verified = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'paused',
  });

  if (verified) {
    console.error('Verification failed — paused() returned true after unpause().');
    process.exit(1);
  }

  console.log('Verified: vault is no longer paused.');
  console.log('Immediate next steps:');
  console.log(
    '  1. Confirm a fresh duel resolves end-to-end (create → request → fulfill → notify)',
  );
  console.log('  2. Announce the incident is over in the status channel');
  console.log('  3. Complete the postmortem (docs/runbooks/postmortem-template.md)');
}

main().catch((err) => {
  if (err instanceof ScriptSetupError) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
  console.error('Fatal error:', err);
  process.exit(1);
});
