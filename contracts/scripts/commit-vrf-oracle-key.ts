/**
 * Commit the ECVRF oracle public key on the Saigon VRFCoordinator (ADR-0034).
 *
 * The deploy script deliberately stops short of this: it holds no oracle key, and
 * the private half must never be near a deploy. This is the step it hands over to,
 * and it exists as a script instead of a bare `cast send` so that the two checks
 * that matter are automatic:
 *
 *   1. The public key is the one the keeper actually holds. A mismatched key means
 *      every fulfilment is rejected on chain, which looks exactly like a mute
 *      oracle in production. `--expect-key-hash` compares what the chain will
 *      compute against what the operator says they expect.
 *   2. Re-running is safe. An identical key already committed is a no-op, not a
 *      second pointless transaction or a key rotation nobody asked for.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/commit-vrf-oracle-key.ts
 *   cd contracts && npx tsx scripts/commit-vrf-oracle-key.ts --expect-key-hash 0x...
 *
 * Env: VRF_COORDINATOR_ADDRESS, VRF_ORACLE_PUBKEY_X, VRF_ORACLE_PUBKEY_Y,
 *      DEPLOYER_PRIVATE_KEY (holder of the coordinator's owner).
 */

import 'dotenv/config';
import {
  type Address,
  concat,
  createPublicClient,
  createWalletClient,
  type Hex,
  http,
  keccak256,
  pad,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';

const COORDINATOR_ABI = [
  {
    type: 'function',
    name: 'setOracleKey',
    inputs: [{ name: 'pk', type: 'uint256[2]' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'keyHash',
    inputs: [],
    outputs: [{ type: 'bytes32' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'owner',
    inputs: [],
    outputs: [{ type: 'address' }],
    stateMutability: 'view',
  },
  {
    type: 'event',
    name: 'OracleKeySet',
    inputs: [{ name: 'pk', type: 'uint256[2]', indexed: false }],
  },
] as const;

const REQUIRED = [
  'VRF_COORDINATOR_ADDRESS',
  'VRF_ORACLE_PUBKEY_X',
  'VRF_ORACLE_PUBKEY_Y',
  'DEPLOYER_PRIVATE_KEY',
] as const;

function readEnv(): Record<(typeof REQUIRED)[number], string> {
  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(`Missing env: ${missing.join(', ')}`);
  }
  return Object.fromEntries(REQUIRED.map((k) => [k, process.env[k] as string])) as Record<
    (typeof REQUIRED)[number],
    string
  >;
}

/** The key hash the coordinator will compute: keccak256(abi.encode(uint256[2])). */
function keyHashOf(x: bigint, y: bigint): Hex {
  const word = (v: bigint) => pad(`0x${v.toString(16)}`, { dir: 'left', size: 32 });
  return keccak256(concat([word(x), word(y)]));
}

async function main(): Promise<void> {
  const env = readEnv();
  const coordinator = env.VRF_COORDINATOR_ADDRESS as Address;
  const x = BigInt(env.VRF_ORACLE_PUBKEY_X);
  const y = BigInt(env.VRF_ORACLE_PUBKEY_Y);
  const expected = keyHashOf(x, y);

  const expectedFlag = process.argv.indexOf('--expect-key-hash');
  const declared = expectedFlag !== -1 ? (process.argv[expectedFlag + 1] as Hex) : undefined;
  if (declared && declared.toLowerCase() !== expected.toLowerCase()) {
    throw new Error(
      `Key hash mismatch: env pubkeys produce ${expected}, operator expects ${declared}. ` +
        'Refusing — the keeper would fail every fulfilment.',
    );
  }

  const account = privateKeyToAccount(env.DEPLOYER_PRIVATE_KEY as Hex);
  const publicClient = createPublicClient({ chain: saigon, transport: http() });
  const walletClient = createWalletClient({ chain: saigon, account, transport: http() });

  const code = await publicClient.getBytecode({ address: coordinator });
  if (!code) throw new Error(`No contract at ${coordinator}`);

  const owner = await publicClient.readContract({
    address: coordinator,
    abi: COORDINATOR_ABI,
    functionName: 'owner',
  });
  if (owner.toLowerCase() !== account.address.toLowerCase()) {
    throw new Error(`Caller ${account.address} is not the coordinator owner ${owner}`);
  }

  const current = await publicClient.readContract({
    address: coordinator,
    abi: COORDINATOR_ABI,
    functionName: 'keyHash',
  });
  if (current.toLowerCase() === expected.toLowerCase()) {
    console.log(
      JSON.stringify({ action: 'vrf_oracle_key_unchanged', coordinator, keyHash: expected }),
    );
    return;
  }

  const hash = await walletClient.writeContract({
    address: coordinator,
    abi: COORDINATOR_ABI,
    functionName: 'setOracleKey',
    args: [[x, y]],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`setOracleKey reverted: ${hash}`);

  const committed = await publicClient.readContract({
    address: coordinator,
    abi: COORDINATOR_ABI,
    functionName: 'keyHash',
  });
  if (committed.toLowerCase() !== expected.toLowerCase()) {
    throw new Error(`Post-verify failed: chain reports ${committed}, expected ${expected}`);
  }

  console.log(
    JSON.stringify({
      action: 'vrf_oracle_key_committed',
      coordinator,
      keyHash: committed,
      previousKeyHash: current,
      rotation: current !== `0x${'0'.repeat(64)}`,
      txHash: hash,
      block: receipt.blockNumber.toString(),
      timestamp: Date.now(),
    }),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
