/**
 * Tune `vrfFeeFallback` — the RON a player is quoted for randomness.
 *
 * Calibrated from measurement, not from a guess. Do not trust a number in this
 * comment: run `measure-vrf-cost.ts`, which reads RandomSeedRequested.fee and
 * RandomSeedFulfilled.paymentAmount/refundAmount from the chain and prints the
 * recommendation. Measured 2026-11-16: median 0.002226 RON, p95 0.002740, with
 * the vault quoting 0.01 and refunding the surplus to the player.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/set-vrf-fee-fallback.ts --ron 0.01 [--dry-run]
 *
 * Env: DEPLOYER_PRIVATE_KEY (DEFAULT_ADMIN_ROLE), optional VAULT_PROXY_ADDRESS.
 */

import 'dotenv/config';
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  formatEther,
  type Hex,
  http,
  parseEther,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';

const ABI = [
  {
    type: 'function',
    name: 'setVrfFeeFallback',
    inputs: [{ name: 'newFallback', type: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'vrfFeeFallback',
    inputs: [],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
] as const;

/** Contract bounds: MIN 0.001 RON, MAX 1 RON. */
const MIN = parseEther('0.001');
const MAX = parseEther('1');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main(): Promise<void> {
  const ron = arg('--ron');
  if (!ron || !/^\d+(\.\d+)?$/.test(ron))
    throw new Error('Usage: npx tsx scripts/set-vrf-fee-fallback.ts --ron <amount> [--dry-run]');
  const next = parseEther(ron);
  if (next < MIN || next > MAX)
    throw new Error(`${ron} RON is outside the contract bounds [0.001, 1]`);

  const vault = (process.env.VAULT_PROXY_ADDRESS ?? ADDRESSES.saigon.vault) as Address;
  const dryRun = process.argv.includes('--dry-run');

  // The signing key is only needed to send the transaction. Requiring it for a
  // dry run forced anyone checking the current against the proposed value to
  // hold a key that can change a live protocol parameter, which is backwards.
  const pk = process.env.DEPLOYER_PRIVATE_KEY as Hex | undefined;
  if (!pk && !dryRun) throw new Error('DEPLOYER_PRIVATE_KEY is required');

  const publicClient = createPublicClient({ chain: saigon, transport: http() });
  const account = pk ? privateKeyToAccount(pk) : undefined;
  const wallet = account
    ? createWalletClient({ chain: saigon, account, transport: http() })
    : undefined;

  // This script mutates a live protocol parameter. On the wrong chain it would
  // change a different vault's price, so refuse anything that is not Saigon.
  const chainId = await publicClient.getChainId();
  if (chainId !== saigon.id) {
    throw new Error(
      `refusing to run on chain ${chainId}, this script is Saigon-only (${saigon.id})`,
    );
  }

  const current = (await publicClient.readContract({
    address: vault,
    abi: ABI,
    functionName: 'vrfFeeFallback',
  })) as bigint;
  if (current === next) {
    console.log(JSON.stringify({ action: 'vrf_fee_unchanged', vault, value: next.toString() }));
    return;
  }

  if (dryRun) {
    console.log(
      JSON.stringify({
        action: 'vrf_fee_dry_run',
        vault,
        from: current.toString(),
        to: next.toString(),
        fromRon: formatEther(current),
        toRon: formatEther(next),
      }),
    );
    return;
  }

  if (!wallet) throw new Error('DEPLOYER_PRIVATE_KEY is required to send');

  const hash = await wallet.writeContract({
    address: vault,
    abi: ABI,
    functionName: 'setVrfFeeFallback',
    args: [next],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`setVrfFeeFallback reverted: ${hash}`);

  const after = (await publicClient.readContract({
    address: vault,
    abi: ABI,
    functionName: 'vrfFeeFallback',
  })) as bigint;
  if (after !== next)
    throw new Error(`Post-verify failed: chain reports ${after}, expected ${next}`);

  console.log(
    JSON.stringify({
      action: 'vrf_fee_updated',
      vault,
      from: current.toString(),
      to: after.toString(),
      txHash: hash,
    }),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
