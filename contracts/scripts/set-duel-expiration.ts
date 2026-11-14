/**
 * Set `duelExpirationBlocks` on the vault (ADR-0033 settle-ladder ordering).
 *
 * Why this exists as a script. The worker refuses to boot when the fallback can
 * never land before the refund opens:
 *
 *     FALLBACK_MIN_AGE + FALLBACK_REVEAL_DISTANCE >= duelExpirationBlocks
 *
 * That guard is correct — it prevents the silent-refund bug that started all of
 * this — but it makes the parameter an ordering constraint: raise the window
 * BEFORE deploying the worker that carries the guard, or every deploy fails with
 * `settle ladder unreachable` and Railway quietly keeps the old container.
 *
 * The floor is not just the sum. The fallback has its own reveal window
 * (`FALLBACK_REVEAL_WINDOW`), so the expiry must sit beyond the last block at
 * which a fallback could still settle, otherwise the ladder is reachable in
 * theory and unusable in practice. This script prints that arithmetic and
 * refuses anything below it unless `--force` is passed with a stated reason.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/set-duel-expiration.ts --blocks 900
 *   cd contracts && npx tsx scripts/set-duel-expiration.ts --blocks 900 --dry-run
 *
 * Env: DEPLOYER_PRIVATE_KEY (DEFAULT_ADMIN_ROLE on the proxy), optional
 *      VAULT_PROXY_ADDRESS.
 */

import 'dotenv/config';
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import { type Address, createPublicClient, createWalletClient, type Hex, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';

const ABI = [
  {
    type: 'function',
    name: 'setDuelExpirationBlocks',
    inputs: [{ name: 'blocks', type: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'duelExpirationBlocks',
    inputs: [],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'FALLBACK_MIN_AGE',
    inputs: [],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'FALLBACK_REVEAL_DISTANCE',
    inputs: [],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'FALLBACK_REVEAL_WINDOW',
    inputs: [],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
] as const;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main(): Promise<void> {
  const blocksRaw = arg('--blocks');
  if (!blocksRaw || !/^\d+$/.test(blocksRaw)) {
    throw new Error(
      'Usage: npx tsx scripts/set-duel-expiration.ts --blocks <n> [--dry-run] [--force "<reason>"]',
    );
  }
  const blocks = BigInt(blocksRaw);
  const dryRun = process.argv.includes('--dry-run');
  const forced = process.argv.includes('--force');

  const vault = (process.env.VAULT_PROXY_ADDRESS ?? ADDRESSES.saigon.vault) as Address;
  if (!vault) throw new Error('No vault proxy: set VAULT_PROXY_ADDRESS or ADDRESSES.saigon.vault');

  const pk = process.env.DEPLOYER_PRIVATE_KEY as Hex | undefined;
  if (!pk) throw new Error('DEPLOYER_PRIVATE_KEY is required');

  const publicClient = createPublicClient({ chain: saigon, transport: http() });
  const account = privateKeyToAccount(pk);
  const walletClient = createWalletClient({ chain: saigon, account, transport: http() });

  const read = (fn: (typeof ABI)[number]['name']) =>
    publicClient.readContract({
      address: vault,
      abi: ABI,
      functionName: fn as never,
    }) as Promise<bigint>;

  const [current, minAge, revealDistance, revealWindow] = await Promise.all([
    read('duelExpirationBlocks'),
    read('FALLBACK_MIN_AGE'),
    read('FALLBACK_REVEAL_DISTANCE'),
    read('FALLBACK_REVEAL_WINDOW'),
  ]);

  const guardFloor = minAge + revealDistance; // worker boot guard
  const ladderFloor = guardFloor + revealWindow; // last block a fallback can settle
  console.log(
    JSON.stringify({
      action: 'settle_ladder_arithmetic',
      vault,
      current: current.toString(),
      requested: blocks.toString(),
      guardFloor: guardFloor.toString(),
      ladderFloor: ladderFloor.toString(),
    }),
  );

  if (blocks <= guardFloor && !forced) {
    throw new Error(
      `Refusing ${blocks}: the guard floor is ${guardFloor} (FALLBACK_MIN_AGE ${minAge} + ` +
        `FALLBACK_REVEAL_DISTANCE ${revealDistance}). At or below it the worker will not boot.`,
    );
  }
  if (blocks <= ladderFloor && !forced) {
    throw new Error(
      `Refusing ${blocks}: below ${ladderFloor} the fallback can be announced but its ` +
        `${revealWindow}-block reveal window runs past the refund. Pass --force "<reason>" to accept.`,
    );
  }
  if (blocks === current) {
    console.log(
      JSON.stringify({ action: 'duel_expiration_unchanged', vault, blocks: current.toString() }),
    );
    return;
  }

  if (dryRun) {
    console.log(
      JSON.stringify({
        action: 'duel_expiration_dry_run',
        vault,
        from: current.toString(),
        to: blocks.toString(),
      }),
    );
    return;
  }

  const hash = await walletClient.writeContract({
    address: vault,
    abi: ABI,
    functionName: 'setDuelExpirationBlocks',
    args: [blocks],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`setDuelExpirationBlocks reverted: ${hash}`);

  const after = await read('duelExpirationBlocks');
  if (after !== blocks)
    throw new Error(`Post-verify failed: chain reports ${after}, expected ${blocks}`);

  console.log(
    JSON.stringify({
      action: 'duel_expiration_updated',
      vault,
      from: current.toString(),
      to: after.toString(),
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
