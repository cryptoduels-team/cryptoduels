/**
 * Measure what randomness actually costs, from the chain.
 *
 * `vrfFeeFallback` is what the player is quoted; `paymentAmount` on
 * `RandomSeedFulfilled` is what the coordinator actually paid the keeper, and
 * `fee` on `RandomSeedRequested` is what the player put in. Comparing them per
 * request is the only honest way to know whether the keeper is subsidising
 * duels, and by how much.
 *
 * Read-only: no key, no transaction. Public Saigon RPC.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/measure-vrf-cost.ts [--from-block N] [--json] [--margin 1.25]
 *
 * Output: per-duel table, median and p95 of what randomness cost, and the
 * `vrfFeeFallback` value that covers the p95 with a margin. Apply it with
 * `scripts/set-vrf-fee-fallback.ts --ron <value>`.
 */

import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import { type Address, createPublicClient, formatEther, http, parseAbiItem } from 'viem';
import { saigon } from './lib/saigon.js';

const COORDINATOR = ADDRESSES.saigon.vrf as Address;
const LOOKBACK_BLOCKS = 5_000n; // Saigon is ~1 block/s; a bounded window keeps the scan cheap
const CHUNK = 200n; // Ronin caps eth_getLogs ranges; see docs/runbooks/vrf-forensics.md

const REQUESTED = parseAbiItem(
  'event RandomSeedRequested(bytes32 indexed reqHash, address indexed consumer, uint256 nonce, uint256 callbackGasLimit, uint256 gasPrice, uint256 fee)',
);
const FULFILLED = parseAbiItem(
  'event RandomSeedFulfilled(bytes32 indexed reqHash, uint256 seed, uint256 paymentAmount, uint256 refundAmount, bool callbackSucceeded)',
);

interface Row {
  reqHash: string;
  feeWei: bigint;
  paidWei: bigint;
  refundWei: bigint;
  callbackSucceeded: boolean;
}

function percentile(sorted: bigint[], p: number): bigint {
  if (sorted.length === 0) return 0n;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function arg(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
}

async function main() {
  const client = createPublicClient({ chain: saigon, transport: http() });
  const head = await client.getBlockNumber();
  const fromBlock =
    (arg('--from-block') ? BigInt(arg('--from-block') as string) : head - LOOKBACK_BLOCKS) || 0n;
  const margin = Number(arg('--margin') ?? '1.5');
  const chunk = arg('--chunk') ? BigInt(arg('--chunk') as string) : CHUNK;

  const rows: Row[] = [];
  const fees = new Map<string, bigint>();
  let scanned = 0n;

  for (let start = fromBlock; start <= head; start += chunk) {
    const end = start + chunk - 1n > head ? head : start + chunk - 1n;
    const [requested, fulfilled] = await Promise.all([
      client.getLogs({ address: COORDINATOR, event: REQUESTED, fromBlock: start, toBlock: end }),
      client.getLogs({ address: COORDINATOR, event: FULFILLED, fromBlock: start, toBlock: end }),
    ]);
    scanned += 1n;

    for (const log of requested) {
      if (log.args.reqHash && log.args.fee !== undefined) fees.set(log.args.reqHash, log.args.fee);
    }
    for (const log of fulfilled) {
      const { reqHash, paymentAmount, refundAmount, callbackSucceeded } = log.args;
      if (!reqHash) continue;
      rows.push({
        reqHash,
        feeWei: fees.get(reqHash) ?? 0n,
        paidWei: paymentAmount ?? 0n,
        refundWei: refundAmount ?? 0n,
        callbackSucceeded: callbackSucceeded ?? false,
      });
    }
  }

  if (rows.length === 0) {
    console.log(
      `No fulfilments in blocks ${fromBlock}-${head} (${scanned} chunk(s)). Widen the window with --from-block.`,
    );
    return;
  }

  const paid = rows.map((r) => r.paidWei).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const median = percentile(paid, 50);
  const p95 = percentile(paid, 95);
  const refundedTotal = rows.reduce((sum, r) => sum + r.refundWei, 0n);
  const recommended = Number(formatEther(p95)) * margin;

  if (process.argv.includes('--json')) {
    console.log(
      JSON.stringify(
        {
          coordinator: COORDINATOR,
          blockRange: { from: fromBlock.toString(), to: head.toString() },
          fulfilments: rows.length,
          medianRon: formatEther(median),
          p95Ron: formatEther(p95),
          margin,
          recommendedFeeFallbackRon: recommended.toFixed(4),
          refundedTotalRon: formatEther(refundedTotal),
          underpaid: rows.filter((r) => r.feeWei < r.paidWei).length,
          callbackFailures: rows.filter((r) => !r.callbackSucceeded).length,
        },
        null,
        2,
      ),
    );
    return;
  }

  console.log(`coordinator ${COORDINATOR}`);
  console.log(`blocks ${fromBlock}-${head} · ${rows.length} fulfilment(s)\n`);
  console.log('reqHash (first 10)  player paid   coordinator paid   delta');
  for (const row of rows.slice(-10)) {
    const delta = row.feeWei - row.paidWei;
    console.log(
      `${row.reqHash.slice(0, 12)}  ${formatEther(row.feeWei).padStart(12)}  ${formatEther(row.paidWei).padStart(16)}  ${
        delta >= 0n ? '+' : ''
      }${formatEther(delta)}${row.feeWei < row.paidWei ? '  <- keeper paid the difference' : ''}`,
    );
  }
  console.log(`\nmedian ${formatEther(median)} RON · p95 ${formatEther(p95)} RON`);
  console.log(`recommended vrfFeeFallback: ${recommended.toFixed(4)} RON (p95 x ${margin})`);
  console.log(`refunded to players: ${formatEther(refundedTotal)} RON total`);
  console.log(
    `callback failures: ${rows.filter((r) => !r.callbackSucceeded).length}/${rows.length}`,
  );
  console.log(`\nApply: npx tsx scripts/set-vrf-fee-fallback.ts --ron ${recommended.toFixed(4)}`);
}

await main();
