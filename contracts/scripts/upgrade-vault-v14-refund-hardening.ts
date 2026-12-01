/**
 * UUPS upgrade v14 for CryptoDuelsVault on Saigon — refund hardening (ADR-0037).
 *
 * What this implementation adds over v13 (already live):
 *   - `enterQueue` settles an expired entry instead of orphaning its stake
 *   - `withdraw` lazily settles an expired entry (recovery is not an operation)
 *   - `releaseExpiredEntry(player)` — permissionless cleanup valve
 *   - `_lazyExpireOwnDuel` on queue entry — the system cleans its own stuck duels
 *   - the shared `_expireStuckDuel` body behind `expireDuel`
 *   - `duelExpirationBlocks` seeds at 450 (15 min) for fresh deployments
 *
 * Idempotency differs from v13 on purpose: probing `queueEntryOf` cannot
 * distinguish v13 from v14 — the v13 vault already answers it. The honest probe
 * is a raw call to `releaseExpiredEntry`, which only v14 exposes; before the
 * upgrade it reverts with function-not-found, after it reverts with a business
 * error (NoQueueEntry for the zero address).
 *
 * Usage:
 *   cd contracts
 *   npx tsx scripts/upgrade-vault-v14-refund-hardening.ts            # dry run
 *   npx tsx scripts/upgrade-vault-v14-refund-hardening.ts --apply    # execute
 *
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

// jscpd:ignore-start — frozen operational runbook, like its v11/v12/v13 siblings.

const PROXY_ADDRESS: Address = (process.env.VAULT_PROXY_ADDRESS ??
  ADDRESSES.saigon.vault) as Address;
if (!PROXY_ADDRESS) {
  throw new Error('No vault proxy: set VAULT_PROXY_ADDRESS or set ADDRESSES.saigon.vault');
}
const IMPL_SLOT: Hex = toHex(BigInt(keccak256(toBytes('eip1967.proxy.implementation'))) - 1n, {
  size: 32,
}) as Hex;

const MIN_PRIORITY_FEE = parseGwei('20'); // EIP-1559 floor per AGENTS.md
const EIP170_LIMIT = 24_576;

const ABI = [
  {
    type: 'function',
    name: 'vrfCoordinator',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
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
    name: 'duelCounter',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'duelExpirationBlocks',
    stateMutability: 'view',
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'expirationBounty',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'vrfFeeFallback',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'operatorDuelCreationDisabled',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'bool' }],
  },
  {
    type: 'function',
    name: 'scheduleUpgrade',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'newImpl', type: 'address' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'executeUpgrade',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'newImpl', type: 'address' }],
    outputs: [],
  },
  // v14 surface — answering with NoQueueEntry for the zero address is the proof.
  {
    type: 'function',
    name: 'releaseExpiredEntry',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'player', type: 'address' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'queueEntryOf',
    stateMutability: 'view',
    inputs: [{ name: 'player', type: 'address' }],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: 'amount', type: 'uint96' },
          { name: 'expiresAt', type: 'uint64' },
          { name: 'tier', type: 'uint8' },
          { name: 'gameType', type: 'uint8' },
        ],
      },
    ],
  },
] as const;

/** Values that must survive the upgrade untouched. */
type Snapshot = {
  coordinator: Address;
  duelCounter: bigint;
  expirationBlocks: bigint;
  bounty: bigint;
  vrfFee: bigint;
  operatorDisabled: boolean;
};

async function readSnapshot(client: ReturnType<typeof createPublicClient>): Promise<Snapshot> {
  const read = (functionName: string) =>
    client.readContract({ address: PROXY_ADDRESS, abi: ABI, functionName: functionName as never });
  return {
    coordinator: (await read('vrfCoordinator')) as Address,
    duelCounter: (await read('duelCounter')) as bigint,
    expirationBlocks: (await read('duelExpirationBlocks')) as bigint,
    bounty: (await read('expirationBounty')) as bigint,
    vrfFee: (await read('vrfFeeFallback')) as bigint,
    operatorDisabled: (await read('operatorDuelCreationDisabled')) as boolean,
  };
}

function loadArtifact(path: string): LoadedArtifact {
  return JSON.parse(readFileSync(path, 'utf8')) as LoadedArtifact;
}

/**
 * v14 lives when the implementation behind the proxy IS the artifact we are
 * about to deploy: its live bytecode must match the artifact's deployed
 * bytecode with immutables masked. Chosen over revert probing because this RPC
 * returns bare "execution reverted" with no data — a missing function and the
 * vault's own NoQueueEntry are indistinguishable on the wire, which made the
 * first probe misreport a completed upgrade as pending.
 */
function v14IsLive(implCode: Hex | undefined, artifact: LoadedArtifact): boolean {
  if (!implCode) return false;
  return verifyDeployedBytecodeWithImmutables(implCode, artifact).match;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  const account = pk ? privateKeyToAccount(pk as `0x${string}`) : undefined;
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';

  console.log('\n=== CryptoDuelsVault UUPS Upgrade v14 (refund hardening, ADR-0037) ===');
  console.log(`Proxy:      ${PROXY_ADDRESS}`);
  console.log(`Signer:     ${account?.address ?? '(dry run, no key)'}`);
  console.log(`Mode:       ${apply ? 'APPLY' : 'DRY RUN'}`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });

  const implRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!implRaw) throw new Error('getStorageAt returned undefined for the IMPL slot');
  const currentImpl = `0x${implRaw.slice(-40)}` as Address;
  console.log(`\n[1] Current implementation: ${currentImpl}`);

  const before = await readSnapshot(publicClient);
  console.log(`    coordinator:      ${before.coordinator}`);
  console.log(`    duelCounter:      ${before.duelCounter}`);
  console.log(`    expirationBlocks: ${before.expirationBlocks}`);
  console.log(`    expirationBounty: ${before.bounty}`);
  console.log(`    vrfFeeFallback:   ${before.vrfFee}`);
  console.log(`    operatorDisabled: ${before.operatorDisabled}`);

  const activeDuelCount = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: ABI,
    functionName: 'activeDuelCount',
  })) as bigint;
  if (activeDuelCount > 0n) {
    throw new Error(
      `REVERT — activeDuelCount is ${activeDuelCount}. Wait for duels to resolve, expire or be cancelled.`,
    );
  }
  console.log(`[2] activeDuelCount: ${activeDuelCount} (gate passed)`);

  const artifactPath = resolve(
    import.meta.dirname ?? '.',
    '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json',
  );
  assertFreshProductionArtifact(artifactPath);
  const artifact = loadArtifact(artifactPath);
  const deployedBytes = (artifact.deployedBytecode.length - 2) / 2;
  if (deployedBytes > EIP170_LIMIT) {
    throw new Error(
      `Artifact is ${deployedBytes} bytes, over the ${EIP170_LIMIT} EIP-170 limit — it cannot be deployed.`,
    );
  }
  console.log(`[4] Artifact: ${deployedBytes} bytes (limit ${EIP170_LIMIT})`);

  // Idempotency BEFORE anything else: the artifact is loaded by now, so the
  // bytecode comparison is the honest probe (this RPC reverts without data, so
  // function-probing cannot tell a missing function from a business revert).
  const liveCode = await publicClient.getBytecode({ address: currentImpl });
  if (v14IsLive(liveCode ?? undefined, artifact)) {
    console.log(
      '[SKIP] the implementation already matches this artifact — v14 is live, nothing to do.',
    );
    return;
  }
  console.log('[3] the proxy still runs the previous implementation (expected before the upgrade)');

  const { execSync } = await import('node:child_process');
  execSync('npx tsx scripts/storage-layout/cli.ts --check', {
    cwd: resolve(import.meta.dirname ?? '.', '..'),
    stdio: 'inherit',
  });
  console.log('[5] Storage layout matches the baseline');

  if (!apply) {
    console.log('\nDRY RUN — nothing was signed. Re-run with --apply to execute.');
    return;
  }
  if (!pk || !account) throw new Error('Missing DEPLOYER_PRIVATE_KEY in env');

  const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });
  const feeData = await publicClient.estimateFeesPerGas();
  const maxPriorityFeePerGas =
    feeData.maxPriorityFeePerGas > MIN_PRIORITY_FEE
      ? feeData.maxPriorityFeePerGas
      : MIN_PRIORITY_FEE;
  const maxFeePerGas = feeData.maxFeePerGas;

  const deployData = encodeDeployData({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [before.coordinator],
  });
  const deployHash = await walletClient.sendTransaction({
    data: deployData,
    maxFeePerGas,
    maxPriorityFeePerGas,
  });
  console.log(`\n[6] Deploy tx: ${deployHash}`);
  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  if (deployReceipt.status !== 'success') throw new Error(`Deploy reverted: ${deployHash}`);
  const newImpl = deployReceipt.contractAddress;
  if (!newImpl) throw new Error('No contract address in the deploy receipt');
  console.log(`    new implementation: ${newImpl} (block ${deployReceipt.blockNumber})`);

  const scheduleHash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: ABI,
    functionName: 'scheduleUpgrade',
    args: [newImpl],
    maxFeePerGas,
    maxPriorityFeePerGas,
  });
  console.log(`[7] scheduleUpgrade tx: ${scheduleHash}`);
  const scheduleReceipt = await publicClient.waitForTransactionReceipt({ hash: scheduleHash });
  if (scheduleReceipt.status !== 'success')
    throw new Error(`scheduleUpgrade reverted: ${scheduleHash}`);

  const executeHash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: ABI,
    functionName: 'executeUpgrade',
    args: [newImpl],
    maxFeePerGas,
    maxPriorityFeePerGas,
  });
  console.log(`[8] executeUpgrade tx: ${executeHash}`);
  const executeReceipt = await publicClient.waitForTransactionReceipt({ hash: executeHash });
  if (executeReceipt.status !== 'success') {
    console.error(
      `ORPHANED IMPL: ${newImpl} deployed but executeUpgrade reverted (${executeHash}). ` +
        `It stays scheduled; re-running executeUpgrade is enough once the cause is fixed.`,
    );
    throw new Error(`executeUpgrade reverted: ${executeHash}`);
  }

  console.log('\n=== Post-upgrade verification ===');

  const postImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!postImplRaw) throw new Error('getStorageAt returned undefined after the upgrade');
  const postImpl = `0x${postImplRaw.slice(-40)}` as Address;
  if (postImpl.toLowerCase() !== newImpl.toLowerCase()) {
    throw new Error(`Implementation slot mismatch: expected ${newImpl}, got ${postImpl}`);
  }
  console.log(`  [OK] impl slot now ${postImpl}`);

  const deployedCode = await publicClient.getBytecode({ address: newImpl });
  if (!deployedCode) throw new Error('No bytecode at the new implementation');
  const fp = verifyDeployedBytecodeWithImmutables(deployedCode, artifact);
  if (!fp.match) {
    throw new Error(
      `Bytecode fingerprint mismatch — stale artifact? expected ${fp.expectedHash}, got ${fp.actualHash}`,
    );
  }
  console.log(`  [OK] bytecode fingerprint matches (${fp.maskedBytes} immutable bytes masked)`);

  const after = await readSnapshot(publicClient);
  const drift = (Object.keys(before) as (keyof Snapshot)[]).filter((k) => before[k] !== after[k]);
  if (drift.length > 0) {
    throw new Error(
      `Storage drift after upgrade: ${drift.map((k) => `${k}: ${before[k]} -> ${after[k]}`).join(', ')}`,
    );
  }
  console.log('  [OK] every pre-existing storage value is unchanged');

  if (!(await v14IsLive(await publicClient.getBytecode({ address: newImpl }), artifact))) {
    throw new Error(
      'the new implementation does not match the artifact — something else got deployed',
    );
  }
  console.log('  [OK] the live implementation is exactly the artifact (v14 surface live)');

  console.log('\n=== UPGRADE COMPLETE ===');
  console.log(`  implementation: ${newImpl}`);
  console.log(`  schedule tx:    ${scheduleHash}`);
  console.log(`  execute tx:     ${executeHash}`);
  console.log('\nNext: run the point-by-point refund verification (scripts/e2e/*).');
}

// jscpd:ignore-end

main().catch((err) => {
  console.error('\nUPGRADE FAILED:', err);
  process.exit(1);
});
