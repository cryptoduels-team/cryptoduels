/**
 * UUPS upgrade v13 for CryptoDuelsVault on Saigon — ADR-0036 queue entry.
 *
 * Replaces the duel-intent surface with the per-player queue entry:
 * `enterQueue` / `leaveQueue` / `renewEntry` / `createDuelFromQueue`. The
 * constructor chain is unchanged, so the VRF coordinator is carried over by
 * reading it from the live proxy instead of trusting an env var.
 *
 * Unlike v12 this uses the timelock the vault already has —
 * `scheduleUpgrade` then `executeUpgrade` — instead of calling
 * `upgradeToAndCall` directly. On Saigon `upgradeDelay` is 0, so the two
 * transactions run back to back; using the audited path costs nothing and
 * keeps the on-chain record honest about how the upgrade happened.
 *
 * Storage: `_queue` was appended before `__gap` (22 -> 21) in
 * CryptoDuelsVaultAdmin, so every pre-existing slot keeps its meaning. The
 * script asserts that by reading a set of values before and after.
 *
 * Usage:
 *   cd contracts
 *   npx tsx scripts/upgrade-vault-v13-queue-entry.ts            # dry run
 *   npx tsx scripts/upgrade-vault-v13-queue-entry.ts --apply    # execute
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

// jscpd:ignore-start — frozen operational runbook, like its v11/v12 siblings.

const PROXY_ADDRESS: Address = (process.env.VAULT_PROXY_ADDRESS ??
  ADDRESSES.saigon.vault) as Address;
if (!PROXY_ADDRESS) {
  throw new Error('No vault proxy: set VAULT_PROXY_ADDRESS or set ADDRESSES.saigon.vault');
}
const IMPL_SLOT: Hex = toHex(BigInt(keccak256(toBytes('eip1967.proxy.implementation'))) - 1n, {
  size: 32,
}) as Hex;

const ZERO_ADDRESS: Address = '0x0000000000000000000000000000000000000000';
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
    name: 'upgradeDelay',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'pendingUpgradeImpl',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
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
  // v13 surface — its presence is the proof the upgrade landed.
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
  {
    type: 'function',
    name: 'enterQueue',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'gameType', type: 'uint8' },
      { name: 'tierId', type: 'uint8' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'createDuelFromQueue',
    stateMutability: 'payable',
    inputs: [
      { name: 'p1', type: 'address' },
      { name: 'p2', type: 'address' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tierId', type: 'uint8' },
    ],
    outputs: [{ type: 'uint256' }],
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

async function main() {
  const apply = process.argv.includes('--apply');
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  // A dry run still needs the address to report, but never signs anything.
  const account = pk ? privateKeyToAccount(pk as `0x${string}`) : undefined;
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';

  console.log('\n=== CryptoDuelsVault UUPS Upgrade v13 (queue entry, ADR-0036) ===');
  console.log(`Proxy:      ${PROXY_ADDRESS}`);
  console.log(`Signer:     ${account?.address ?? '(dry run, no key)'}`);
  console.log(`Mode:       ${apply ? 'APPLY' : 'DRY RUN'}`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });

  // ── Pre-flight ──────────────────────────────────────────────────────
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

  // The upgrade is blocked while a duel is live: scheduleUpgrade reverts with
  // ActiveDuelsExist, and a half-applied surface would strand that duel.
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

  // Idempotency: if the queue surface already answers, v13 is live.
  try {
    await publicClient.readContract({
      address: PROXY_ADDRESS,
      abi: ABI,
      functionName: 'queueEntryOf',
      args: [ZERO_ADDRESS],
    });
    console.log('[SKIP] queueEntryOf already answers — v13 is live, nothing to do.');
    return;
  } catch {
    console.log('[3] queueEntryOf not present on the proxy (expected before the upgrade)');
  }

  // ── Artifact ────────────────────────────────────────────────────────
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

  // Storage layout gate: the artifact must match the committed baseline.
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

  // ── Deploy the new implementation ───────────────────────────────────
  // The coordinator is an immutable in the implementation bytecode, so it is
  // passed to the constructor and read from the live proxy — never from env.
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

  // ── Schedule then execute (the audited path) ────────────────────────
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

  // ── Post-verify ─────────────────────────────────────────────────────
  console.log('\n=== Post-upgrade verification ===');

  const postImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!postImplRaw) throw new Error('getStorageAt returned undefined after the upgrade');
  const postImpl = `0x${postImplRaw.slice(-40)}` as Address;
  if (postImpl.toLowerCase() !== newImpl.toLowerCase()) {
    throw new Error(`Implementation slot mismatch: expected ${newImpl}, got ${postImpl}`);
  }
  console.log(`  [OK] impl slot now ${postImpl}`);

  const liveCode = await publicClient.getBytecode({ address: newImpl });
  if (!liveCode) throw new Error('No bytecode at the new implementation');
  const fp = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
  if (!fp.match) {
    throw new Error(
      `Bytecode fingerprint mismatch — stale artifact? expected ${fp.expectedHash}, got ${fp.actualHash}`,
    );
  }
  console.log(`  [OK] bytecode fingerprint matches (${fp.maskedBytes} immutable bytes masked)`);

  // Storage preserved: every pre-existing value must be identical.
  const after = await readSnapshot(publicClient);
  const drift = (Object.keys(before) as (keyof Snapshot)[]).filter((k) => before[k] !== after[k]);
  if (drift.length > 0) {
    throw new Error(
      `Storage drift after upgrade: ${drift.map((k) => `${k}: ${before[k]} -> ${after[k]}`).join(', ')}`,
    );
  }
  console.log('  [OK] every pre-existing storage value is unchanged');

  // The new surface answers.
  const entry = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: ABI,
    functionName: 'queueEntryOf',
    args: [ZERO_ADDRESS],
  })) as { amount: bigint; expiresAt: bigint };
  if (entry.amount !== 0n || entry.expiresAt !== 0n) {
    throw new Error('queueEntryOf answered non-zero for the zero address — unexpected');
  }
  console.log('  [OK] queueEntryOf answers through the proxy (v13 surface live)');

  console.log('\n=== UPGRADE COMPLETE ===');
  console.log(`  implementation: ${newImpl}`);
  console.log(`  schedule tx:    ${scheduleHash}`);
  console.log(`  execute tx:     ${executeHash}`);
  console.log(
    '\nNext: run the E2E (scripts/e2e-chance-duel.ts) and then disableOperatorDuelCreation().',
  );
}

// jscpd:ignore-end

main().catch((err) => {
  console.error('\nUPGRADE FAILED:', err);
  process.exit(1);
});
