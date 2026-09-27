/**
 * Transfer DEFAULT_ADMIN_ROLE from deployer to a Gnosis Safe multisig.
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/post-deploy/transfer-ownership.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY   — deployer EOA private key
 *   MULTISIG_ADDRESS       — Gnosis Safe address to receive DEFAULT_ADMIN_ROLE
 *   VAULT_ADDRESS          — CryptoDuelsVault proxy address
 *   RONIN_RPC_URL          — Ronin mainnet RPC (or set via --network ronin)
 *
 * Dry-run (read-only):
 *   DRY_RUN=true npx hardhat run scripts/post-deploy/transfer-ownership.ts \
 *     --network ronin
 */

import 'dotenv/config';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  getAddress,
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

async function main(): Promise<void> {
  const rawKey = process.env.DEPLOYER_PRIVATE_KEY;
  const multisigRaw = process.env.MULTISIG_ADDRESS;
  const dryRun = process.env.DRY_RUN === 'true';

  // --- Validate inputs ---
  if (!rawKey) {
    console.error('ERROR: DEPLOYER_PRIVATE_KEY not set in .env');
    process.exit(1);
  }
  const privateKey = parsePrivateKey(rawKey);

  if (!multisigRaw) {
    console.error('ERROR: MULTISIG_ADDRESS not set in .env');
    console.error('  Set MULTISIG_ADDRESS=<Gnosis Safe address> in .env');
    process.exit(1);
  }
  if (!isAddress(multisigRaw)) {
    console.error(`ERROR: MULTISIG_ADDRESS is not a valid Ethereum address: ${multisigRaw}`);
    process.exit(1);
  }
  const multisigAddress: Address = getAddress(multisigRaw);

  // --- Resolve contract addresses ---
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
  const vaultAddress: Address = getAddress(vaultRaw);

  // GameResolver address is informational only — not used in this script.
  // Kept for logging parity with previous versions.
  const gameResolverRaw = process.env.GAME_RESOLVER_ADDRESS;
  const gameResolverAddress = gameResolverRaw
    ? isAddress(gameResolverRaw)
      ? getAddress(gameResolverRaw)
      : (gameResolverRaw as Address)
    : (undefined as Address | undefined);

  // --- Network ---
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

  // --- Verify connectivity ---
  const blockNumber = await publicClient.getBlockNumber();
  console.log(`Connected — Ronin mainnet, block #${blockNumber}`);
  console.log(`Deployer: ${account.address}`);
  console.log(`Multisig: ${multisigAddress}`);
  console.log(`Vault:    ${vaultAddress}`);
  if (gameResolverAddress) {
    console.log(`GameResolver: ${gameResolverAddress}`);
  }
  console.log('');

  if (dryRun) {
    console.log('*** DRY RUN — no transactions will be sent ***\n');
  }

  // --- Read current DEFAULT_ADMIN_ROLE ---
  const adminRoleAbi = parseAbi([
    'function DEFAULT_ADMIN_ROLE() view returns (bytes32)',
    'function grantRole(bytes32, address)',
    'function revokeRole(bytes32, address)',
    'function hasRole(bytes32, address) view returns (bool)',
  ]);

  const currentAdmin = await publicClient.readContract({
    address: vaultAddress,
    abi: adminRoleAbi,
    functionName: 'DEFAULT_ADMIN_ROLE',
  });

  console.log(`DEFAULT_ADMIN_ROLE: ${currentAdmin}\n`);

  // --- Validation: vault must have deployed code ---
  const vaultCode = await publicClient.getCode({ address: vaultAddress });
  if (vaultCode === undefined || vaultCode === '0x') {
    console.error(
      `ERROR: VAULT_ADDRESS has no deployed code at ${vaultAddress}. ` +
        'Verify the address and network.\n',
    );
    process.exit(1);
  }
  console.log('Vault address has deployed code — confirmed contract.\n');

  // --- Validation: multisig must not be a bare EOA ---
  // Check if the address has code (contract) — best-effort on EVM chains.
  const code = await publicClient.getCode({ address: multisigAddress });
  if (code === undefined || code === '0x') {
    console.warn(
      'WARNING: MULTISIG_ADDRESS has no deployed code. ' +
        'This address appears to be a bare EOA, not a Gnosis Safe. ' +
        'If this is intentional, set MULTISIG_TYPE=eoa to skip this check.\n',
    );
    if (process.env.MULTISIG_TYPE !== 'eoa') {
      console.log('Aborting — set MULTISIG_TYPE=eoa to override.');
      process.exit(1);
    }
  } else {
    console.log('Multisig address has deployed code — confirmed contract address.\n');
  }

  if (multisigAddress === addressZero()) {
    console.error('ERROR: MULTISIG_ADDRESS is the zero address.');
    process.exit(1);
  }

  // --- Step 1: Grant DEFAULT_ADMIN_ROLE to multisig ---
  if (dryRun) {
    console.log('[DRY RUN] Would grant DEFAULT_ADMIN_ROLE to', multisigAddress);
  } else {
    console.log('Step 1/3 — Granting DEFAULT_ADMIN_ROLE to multisig...');
    const grantHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: adminRoleAbi,
      functionName: 'grantRole',
      args: [currentAdmin, multisigAddress],
    });
    console.log(`  Tx sent: ${grantHash}`);
    const grantReceipt = await publicClient.waitForTransactionReceipt({ hash: grantHash });
    if (grantReceipt.status !== 'success') {
      console.error('  FAILED — grantRole tx reverted.');
      process.exit(1);
    }
    console.log(`  ✓ Granted (block #${grantReceipt.blockNumber})\n`);
  }

  // --- Step 2: Verify multisig has the role ---
  if (dryRun) {
    console.log('[DRY RUN] Would verify hasRole for multisig');
  } else {
    console.log('Step 2/3 — Verifying multisig has DEFAULT_ADMIN_ROLE...');
    const hasRole = await publicClient.readContract({
      address: vaultAddress,
      abi: adminRoleAbi,
      functionName: 'hasRole',
      args: [currentAdmin, multisigAddress],
    });
    if (!hasRole) {
      console.error('  FAILED — multisig does not have DEFAULT_ADMIN_ROLE after grant.');
      process.exit(1);
    }
    console.log('  ✓ Verified\n');
  }

  // --- Step 3: Revoke DEFAULT_ADMIN_ROLE from deployer ---
  if (dryRun) {
    console.log('[DRY RUN] Would revoke DEFAULT_ADMIN_ROLE from deployer', account.address);
  } else {
    console.log('Step 3/3 — Revoking DEFAULT_ADMIN_ROLE from deployer...');
    const revokeHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: adminRoleAbi,
      functionName: 'revokeRole',
      args: [currentAdmin, account.address],
    });
    console.log(`  Tx sent: ${revokeHash}`);
    const revokeReceipt = await publicClient.waitForTransactionReceipt({ hash: revokeHash });
    if (revokeReceipt.status !== 'success') {
      console.error('  FAILED — revokeRole tx reverted.');
      process.exit(1);
    }
    console.log(`  ✓ Revoked (block #${revokeReceipt.blockNumber})\n`);
  }

  console.log('Ownership transfer complete.');
  console.log('  Vault DEFAULT_ADMIN_ROLE →', multisigAddress);
  console.log(
    '  GameResolver admin: no ownership pattern (stateless, set via vault.setGameResolver())',
  );
}

function addressZero(): `0x${string}` {
  return '0x0000000000000000000000000000000000000000';
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
