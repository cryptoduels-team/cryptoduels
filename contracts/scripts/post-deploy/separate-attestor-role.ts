/**
 * Separate the attestor key from the operator key — ADR-0024 §6.
 *
 * After vault deployment, `initialize()` grants ATTESTOR_ROLE to the operator
 * for convenience. Before mainnet, this script grants ATTESTOR_ROLE to a
 * dedicated attestor address and revokes it from the operator, so the
 * break-glass operator and the attestation key are separate.
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/post-deploy/separate-attestor-role.ts \
 *     --network saigon
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY   — deployer EOA private key
 *   VAULT_ADDRESS          — CryptoDuelsVault proxy address
 *   OPERATOR_ADDRESS       — current operator address
 *   ATTESTOR_ADDRESS       — dedicated attestor address (MUST differ from operator)
 *   RONIN_RPC_URL          — Ronin RPC (or set via --network saigon/ronin)
 *
 * Dry-run (read-only):
 *   DRY_RUN=true npx hardhat run scripts/post-deploy/separate-attestor-role.ts \
 *     --network saigon
 */

import 'dotenv/config';
import { type Address, getAddress, isAddress, parseAbi } from 'viem';
import { connectOperatorFromEnv } from '../lib/script-setup.js';
import { validateEnv } from './validate-env.js';

// ─── Main ─────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  // --- Validate inputs ---
  const validation = validateEnv();
  if (!validation.valid) {
    console.error('ERROR:', validation.reason);
    process.exit(1);
  }

  const attestorRaw = process.env.ATTESTOR_ADDRESS;
  const operatorRaw = process.env.OPERATOR_ADDRESS;
  // biome-ignore lint/suspicious/noExplicitAny: validated above
  const attestorAddress: Address = getAddress(attestorRaw as any);
  // biome-ignore lint/suspicious/noExplicitAny: validated above
  const operatorAddress: Address = getAddress(operatorRaw as any);
  const dryRun = process.env.DRY_RUN === 'true';

  // --- Resolve vault address ---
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

  // --- Network ---
  const { account, publicClient, walletClient } = await connectOperatorFromEnv();

  // --- Verify connectivity ---
  const blockNumber = await publicClient.getBlockNumber();
  console.log(`Connected — Ronin, block #${blockNumber}`);
  console.log(`Deployer:  ${account.address}`);
  console.log(`Vault:     ${vaultAddress}`);
  console.log(`Operator:  ${operatorAddress}`);
  console.log(`Attestor:  ${attestorAddress}`);
  console.log('');

  if (dryRun) {
    console.log('*** DRY RUN — no transactions will be sent ***\n');
  }

  // --- Read role constants from contract ---
  const roleAbi = parseAbi([
    'function OPERATOR_ROLE() view returns (bytes32)',
    'function ATTESTOR_ROLE() view returns (bytes32)',
    'function grantRole(bytes32, address)',
    'function revokeRole(bytes32, address)',
    'function hasRole(bytes32, address) view returns (bool)',
  ]);

  const [operatorRole, attestorRole] = await publicClient
    .multicall({
      contracts: [
        {
          address: vaultAddress,
          abi: roleAbi,
          functionName: 'OPERATOR_ROLE',
        } as const,
        {
          address: vaultAddress,
          abi: roleAbi,
          functionName: 'ATTESTOR_ROLE',
        } as const,
      ],
    })
    .then((results) => results.map((r) => r.result as `0x${string}`));

  console.log(`OPERATOR_ROLE: ${operatorRole}\n`);
  console.log(`ATTESTOR_ROLE: ${attestorRole}\n`);

  // --- Validation: vault must have deployed code ---
  const vaultCode = await publicClient.getCode({ address: vaultAddress });
  if (!vaultCode || vaultCode === '0x') {
    console.error(
      `ERROR: VAULT_ADDRESS has no deployed code at ${vaultAddress}. ` +
        'Verify the address and network.\n',
    );
    process.exit(1);
  }
  console.log('Vault address has deployed code — confirmed contract.\n');

  // --- Read current roles ---
  const operatorHasAttestor = await publicClient.readContract({
    address: vaultAddress,
    abi: roleAbi,
    functionName: 'hasRole',
    args: [attestorRole, operatorAddress],
  });

  const attestorHasAttestor = await publicClient.readContract({
    address: vaultAddress,
    abi: roleAbi,
    functionName: 'hasRole',
    args: [attestorRole, attestorAddress],
  });

  console.log(`Current state: operator has ATTESTOR_ROLE = ${operatorHasAttestor}`);
  console.log(`Current state: attestor has ATTESTOR_ROLE = ${attestorHasAttestor}\n`);

  // --- Step 1: Grant ATTESTOR_ROLE to attestor ---
  if (dryRun) {
    console.log('[DRY RUN] Would grant ATTESTOR_ROLE to', attestorAddress);
  } else {
    console.log('Step 1/3 — Granting ATTESTOR_ROLE to attestor...');
    const grantHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: roleAbi,
      functionName: 'grantRole',
      args: [attestorRole, attestorAddress],
    });
    console.log(`  Tx sent: ${grantHash}`);
    const grantReceipt = await publicClient.waitForTransactionReceipt({ hash: grantHash });
    if (grantReceipt.status !== 'success') {
      console.error('  FAILED — grantRole tx reverted.');
      process.exit(1);
    }
    console.log(`  ✓ Granted (block #${grantReceipt.blockNumber})\n`);
  }

  // --- Step 2: Revoke ATTESTOR_ROLE from operator ---
  if (dryRun) {
    console.log('[DRY RUN] Would revoke ATTESTOR_ROLE from operator', operatorAddress);
  } else {
    console.log('Step 2/3 — Revoking ATTESTOR_ROLE from operator...');
    const revokeHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: roleAbi,
      functionName: 'revokeRole',
      args: [attestorRole, operatorAddress],
    });
    console.log(`  Tx sent: ${revokeHash}`);
    const revokeReceipt = await publicClient.waitForTransactionReceipt({ hash: revokeHash });
    if (revokeReceipt.status !== 'success') {
      console.error('  FAILED — revokeRole tx reverted.');
      process.exit(1);
    }
    console.log(`  ✓ Revoked (block #${revokeReceipt.blockNumber})\n`);
  }

  // --- Step 3: Verify roles ---
  if (dryRun) {
    console.log('[DRY RUN] Would verify role assignments');
  } else {
    console.log('Step 3/3 — Verifying role assignments...');

    const afterOperatorHas = await publicClient.readContract({
      address: vaultAddress,
      abi: roleAbi,
      functionName: 'hasRole',
      args: [attestorRole, operatorAddress],
    });

    const afterAttestorHas = await publicClient.readContract({
      address: vaultAddress,
      abi: roleAbi,
      functionName: 'hasRole',
      args: [attestorRole, attestorAddress],
    });

    console.log(`  operator ATTESTOR_ROLE = ${afterOperatorHas}`);
    console.log(`  attestor ATTESTOR_ROLE = ${afterAttestorHas}`);

    if (afterOperatorHas) {
      console.error('  FAILED — operator still has ATTESTOR_ROLE after revocation.');
      process.exit(1);
    }
    if (!afterAttestorHas) {
      console.error('  FAILED — attestor does not have ATTESTOR_ROLE after grant.');
      process.exit(1);
    }

    console.log('  ✓ Verified\n');
  }

  console.log('Role separation complete.');
  console.log('  ATTESTOR_ROLE →', attestorAddress);
  console.log('  Operator: OPERATOR_ROLE only (break-glass), NO ATTESTOR_ROLE');
}

// Run main when this script is the entry point.
// When imported by other modules (e.g. tests), skip to avoid side effects.
if (process.argv[1]?.includes('separate-attestor-role')) {
  main().catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
}
