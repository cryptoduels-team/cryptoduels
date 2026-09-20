/**
 * Configure tiers and post-deploy settings for mainnet.
 *
 * This script is the mainnet post-deploy configuration step. It must only be
 * run AFTER the Sky Mavis allowlist is confirmed (deployer address must be
 * whitelisted on Ronin mainnet before first deploy). Contact Sky Mavis through
 * official channels (Discord / partner program) and provide:
 *   - Deployer EOA address
 *   - Contract description (CryptoDuelsVault, GameResolver)
 *   - Audit report
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/post-deploy/allowlist-mainnet.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY  — deployer EOA private key
 *   RONIN_RPC_URL         — Ronin mainnet RPC
 */

import 'dotenv/config';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  formatUnits,
  getAddress,
  http,
  isAddress,
  parseUnits,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ronin } from '../lib/ronin.js';

function parsePrivateKey(raw: string): `0x${string}` {
  if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('DEPLOYER_PRIVATE_KEY must be a 0x-prefixed 32-byte hex');
  }
  return raw as `0x${string}`;
}

// --- Vault ABI (only setTier + tiers needed) ---
const vaultAbi = [
  {
    inputs: [
      { internalType: 'uint8', name: 'tierId', type: 'uint8' },
      { internalType: 'uint256', name: 'amount', type: 'uint256' },
      { internalType: 'uint16', name: 'feeBps', type: 'uint16' },
      { internalType: 'bool', name: 'active', type: 'bool' },
    ],
    name: 'setTier',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint8', name: '', type: 'uint8' }],
    name: 'tiers',
    outputs: [
      { internalType: 'uint256', name: 'amount', type: 'uint256' },
      { internalType: 'uint16', name: 'feeBps', type: 'uint16' },
      { internalType: 'bool', name: 'active', type: 'bool' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'DEFAULT_ADMIN_ROLE',
    outputs: [{ internalType: 'bytes32', name: '', type: 'bytes32' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'bytes32', name: '', type: 'bytes32' },
      { internalType: 'address', name: '', type: 'address' },
    ],
    name: 'hasRole',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

// Mainnet tier configuration — production-safe values.
// Adjust based on the game's economy design before running on mainnet.
const TIERS = [
  { tierId: 1, amountUsdc: '1', feeBps: 500 },  // 1 USDC, 5% fee
  { tierId: 2, amountUsdc: '5', feeBps: 400 },  // 5 USDC, 4% fee
  { tierId: 3, amountUsdc: '25', feeBps: 300 }, // 25 USDC, 3% fee
] as const;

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
  const VAULT_ADDRESS: Address = getAddress(vaultRaw);

  const account = privateKeyToAccount(privateKey);

  // --- Pre-flight: verify chainId is Ronin mainnet (2020) ---
  const publicClient = createPublicClient({ chain: ronin, transport: http(rpcUrl) });
  const cid = await publicClient.getChainId();
  if (cid !== 2020) {
    console.error(
      `ERROR: chainId is ${cid}, expected 2020 (Ronin mainnet). ` +
        'Verify RONIN_RPC_URL points to Ronin mainnet.\n',
    );
    process.exit(1);
  }

  const walletClient = createWalletClient({ account, chain: ronin, transport: http(rpcUrl) });

  const dryRun = process.env.DRY_RUN === 'true';
  if (dryRun) {
    console.log('*** DRY RUN — no transactions will be sent ***\n');
  }

  console.log(`\nDeployer: ${account.address}`);
  console.log(`Vault:    ${VAULT_ADDRESS}`);
  console.log(`Network:  Ronin mainnet (2020)\n`);

  // --- Pre-flight: verify allowlist ---
  const blockNumber = await publicClient.getBlockNumber();
  console.log(`Connected — block #${blockNumber}\n`);

  // --- Verify vault has deployed code ---
  const code = await publicClient.getCode({ address: VAULT_ADDRESS });
  if (code === undefined || code === '0x') {
    console.error(
      `ERROR: VAULT_ADDRESS has no deployed code at ${VAULT_ADDRESS}. ` +
        'Verify the address and network.\n',
    );
    process.exit(1);
  }
  console.log('Vault address has deployed code — confirmed contract.\n');

  // Verify deployer has DEFAULT_ADMIN_ROLE on the vault.
  // If using Gnosis Safe as owner, this script must be run from the Safe.
  const defaultAdminRole = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'DEFAULT_ADMIN_ROLE',
  });

  const hasAdminRole = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'hasRole',
    args: [defaultAdminRole as `0x${string}`, account.address],
  });

  if (!hasAdminRole) {
    console.error(
      'ERROR: Deployer does not have DEFAULT_ADMIN_ROLE on the vault. ' +
        'Ensure the deployer (or Gnosis Safe) is whitelisted on Ronin mainnet ' +
        'and holds the admin role before running this script.',
    );
    console.error('Contact Sky Mavis for allowlist confirmation if not yet done.');
    process.exit(1);
  }

  console.log('✓ Deployer has DEFAULT_ADMIN_ROLE — ready to configure tiers.\n');

  // --- Configure each tier ---
  for (const tier of TIERS) {
    const amount = parseUnits(tier.amountUsdc, 6);
    console.log(
      `Configuring tier ${tier.tierId}: ${tier.amountUsdc} USDC, ${tier.feeBps} bps (${tier.feeBps / 100}% fee), active=true`,
    );

    if (dryRun) {
      console.log(
        `  [DRY RUN] Would send setTier(${tier.tierId}, ${amount}, ${tier.feeBps}, true)`,
      );
    } else {
      const hash = await walletClient.writeContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'setTier',
        args: [tier.tierId, amount, tier.feeBps, true],
      });

      console.log(`  tx: ${hash}`);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      console.log(`  status: ${receipt.status} (block #${receipt.blockNumber})\n`);

      if (receipt.status !== 'success') {
        console.error(`  FAILED — tier ${tier.tierId} was not configured.`);
        process.exit(1);
      }
    }
  }

  // --- Verification ---
  console.log('--- Verification ---\n');
  for (const tier of TIERS) {
    const [amount, feeBps, active] = await publicClient.readContract({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: 'tiers',
      args: [tier.tierId],
    });

    const expected = parseUnits(tier.amountUsdc, 6);
    const ok = amount === expected && feeBps === tier.feeBps && active === true;

    console.log(
      `Tier ${tier.tierId}: ${formatUnits(amount, 6)} USDC, ${feeBps} bps, active=${active} ${ok ? '✓' : '✗ MISMATCH'}`,
    );

    if (!ok) {
      console.error(`  Expected: ${tier.amountUsdc} USDC, ${tier.feeBps} bps, active=true`);
      process.exit(1);
    }
  }

  console.log('\nAll tiers configured successfully on Ronin mainnet.');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});