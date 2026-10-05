/**
 * Emergency pause script — pauses the CryptoDuelsVault immediately.
 *
 * Use this script when a critical bug or exploit is detected. Pausing
 * prevents new deposits and duel creation. Withdrawals and cancels remain
 * active so users can retrieve funds.
 *
 * The Vault also has an upgrade timelock (scheduleUpgrade → executeUpgrade)
 * that can gate upgrades when active duels exist, but pause is faster.
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/emergency/pause-contracts.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY  — address must hold DEFAULT_ADMIN_ROLE
 *   RONIN_RPC_URL         — Ronin mainnet RPC
 */

import 'dotenv/config';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  parseAbi,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ronin } from '../lib/ronin.js';

function parsePrivateKey(raw: string): `0x${string}` {
  if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('DEPLOYER_PRIVATE_KEY must be a 0x-prefixed 32-byte hex');
  }
  return raw as `0x${string}`;
}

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
  'function pause() external',
  'function upgradeDelay() view returns (uint256)',
  'function activeDuelCount() view returns (uint256)',
]);

async function main(): Promise<void> {
  const rawKey = process.env.DEPLOYER_PRIVATE_KEY;

  if (!rawKey) {
    console.error('ERROR: DEPLOYER_PRIVATE_KEY not set in .env');
    process.exit(1);
  }
  const privateKey = parsePrivateKey(rawKey);

  const rpcUrl = process.env.RONIN_RPC_URL;
  if (!rpcUrl) {
    console.error('ERROR: RONIN_RPC_URL not set in .env');
    process.exit(1);
  }

  const account = privateKeyToAccount(privateKey);
  const publicClient = createPublicClient({ chain: ronin, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: ronin, transport: http(rpcUrl) });

  // --- Pre-flight: verify chainId is Ronin mainnet (2020) ---
  const cid = await publicClient.getChainId();
  if (cid !== 2020) {
    console.error(
      `ERROR: chainId is ${cid}, expected 2020 (Ronin mainnet). ` +
        'Verify RONIN_RPC_URL points to Ronin mainnet.\n',
    );
    process.exit(1);
  }

  // --- Pre-flight: verify vault has deployed code ---
  const vaultCode = await publicClient.getCode({ address: VAULT_ADDRESS });
  if (vaultCode === undefined || vaultCode === '0x') {
    console.error(
      `ERROR: VAULT_ADDRESS has no deployed code at ${VAULT_ADDRESS}. ` +
        'Verify the address and network.\n',
    );
    process.exit(1);
  }

  const blockNumber = await publicClient.getBlockNumber();
  console.log(`\n[EMERGENCY] Ronin mainnet, block #${blockNumber}\n`);
  console.log(`Deployer: ${account.address}`);
  console.log(`Vault:    ${VAULT_ADDRESS}\n`);

  // --- Pre-flight checks ---
  const isPaused = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'paused',
  });

  if (isPaused) {
    console.warn('Vault is already paused. No action needed.');
    return;
  }

  const activeDuels = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'activeDuelCount',
  });

  console.log(`Active duels: ${activeDuels}`);
  console.log(`Pause will prevent deposits and createDuel. Withdrawals remain active.\n`);

  // --- Dry-run check ---
  if (process.env.DRY_RUN === 'true') {
    console.log('[DRY RUN] Would call pause() on', VAULT_ADDRESS);
    return;
  }

  // --- Execute pause ---
  console.log('Calling pause()...');
  const hash = await walletClient.writeContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'pause',
  });
  console.log(`Tx sent: ${hash}`);

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    console.error('FAILED — pause() tx reverted.');
    process.exit(1);
  }

  console.log(`✓ Paused (block #${receipt.blockNumber})\n`);

  // --- Verify ---
  const verified = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'paused',
  });

  if (!verified) {
    console.error('Verification failed — paused() returned false.');
    process.exit(1);
  }

  console.log('Verified: vault is now paused.');
  console.log('Immediate next steps:');
  console.log('  1. Investigate the root cause');
  console.log('  2. Deploy fix contract via scheduleUpgrade (if upgradeDelay is set)');
  console.log('  3. Once fixed, call unpause() to resume operations');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
