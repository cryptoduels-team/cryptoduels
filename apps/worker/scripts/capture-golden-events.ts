/**
 * Golden event capture — fetches real vault events from a Ronin network and
 * persists them as committed regression fixtures for the golden test suite.
 *
 * Fixtures preserve the exact viem `Log` shape (topics, data, txHash, logIndex,
 * blockNumber) so golden tests replay byte-for-byte what production decoding
 * would see, with full capture provenance for review.
 *
 * Usage:
 *   pnpm --filter worker exec tsx scripts/capture-golden-events.ts \
 *     [--chain saigon|mainnet] [--blocks 200000] [--from-block N] [--min N]
 *
 * Output: tests/golden/captured-duel-events/<chain>/<EventName>.json
 *         + tests/golden/captured-duel-events/capture-manifest.<chain>.json (scan provenance)
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { AbiEvent, Log } from 'viem';
import { createPublicClient, fallback, http, toEventSelector } from 'viem';
import { ronin, saigon } from 'viem/chains';
import { vaultAbi } from '../src/operator/abi.js';
import { deriveDuelSeeds, writeDuelSeedsFixture } from '../tests/golden/duel-seeds-derivation.js';
import {
  CAPTURED_DIR_NAME,
  QUOTA_EVENT_NAMES,
  VAULT_DUEL_EVENT_NAMES,
} from '../tests/golden/vault-events.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_ROOT = path.resolve(__dirname, '../tests/golden');

const VAULT_PROXY_BY_CHAIN: Record<string, `0x${string}`> = {
  saigon: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
  // TODO(deploy): replace with the real mainnet vault proxy when deployed — the
  // chain guard in parseArgsStrict rejects this placeholder until then.
  mainnet: '0x0000000000000000000000000000000000000000',
};

/** Ronin public RPCs, tried in order (same failover posture as production resilience patterns). */
const RPC_URLS_BY_CHAIN: Record<string, string[]> = {
  saigon: ['https://saigon-testnet.roninchain.com/rpc'],
  mainnet: ['https://api.roninchain.com/rpc'],
};

interface CaptureArgs {
  chain: string;
  blocks: number;
  fromBlock?: number;
  minPerEvent: number;
  concurrency: number;
  /** Non-zero exit when any block range went unscanned after exhausted retries. */
  failOnGap: boolean;
  /** RPC URL override — third-party RPC migration and deterministic gap-path verification. */
  rpcUrl?: string;
}

interface CaptureMeta {
  schemaVersion: 1;
  chain: string;
  chainId: number;
  vaultAddress: `0x${string}`;
  eventName: string;
  fromBlock: string;
  toBlock: string;
  capturedAt: string;
  count: number;
}

interface CapturedLog {
  address: string;
  blockHash: string;
  blockNumber: string;
  data: string;
  logIndex: number;
  topics: string[];
  transactionHash: string;
  transactionIndex: number;
  removed: boolean;
}

/** Validate a positive-integer CLI value (parseArgs only offers strings). */
function positiveInt(flag: string, raw: string | undefined, fallback?: number): number {
  if (raw === undefined) {
    if (fallback === undefined) throw new Error(`--${flag} is required`);
    return fallback;
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`--${flag} must be a positive integer, got: ${raw}`);
  }
  return n;
}

/**
 * Strict CLI parsing via node:util parseArgs (official Node API): unknown
 * flags and missing values throw before any network I/O.
 */
function parseArgsStrict(argv: string[]): CaptureArgs {
  const { values } = parseArgs({
    args: argv.slice(2),
    options: {
      chain: { type: 'string' },
      blocks: { type: 'string' },
      'from-block': { type: 'string' },
      min: { type: 'string' },
      concurrency: { type: 'string' },
      'rpc-url': { type: 'string' },
      'fail-on-gap': { type: 'boolean', default: false },
    },
    strict: true,
  });

  const chain = values.chain ?? 'saigon';
  const vault = VAULT_PROXY_BY_CHAIN[chain];
  if (!vault || vault === '0x0000000000000000000000000000000000000000') {
    throw new Error(`No vault proxy configured for chain: ${chain}`);
  }

  const rpcUrl = values['rpc-url'];
  if (rpcUrl !== undefined) {
    const url = new URL(rpcUrl); // throws on malformed URLs
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`--rpc-url must be http(s), got: ${rpcUrl}`);
    }
  }

  const fromBlockRaw = values['from-block'];
  return {
    chain,
    blocks: positiveInt('blocks', values.blocks, 2_000_000),
    fromBlock: fromBlockRaw === undefined ? undefined : positiveInt('from-block', fromBlockRaw),
    minPerEvent: positiveInt('min', values.min, 5),
    concurrency: positiveInt('concurrency', values.concurrency, 4),
    failOnGap: values['fail-on-gap'] === true,
    rpcUrl,
  };
}

function makeClient(chain: string, rpcUrlOverride?: string) {
  const urls = rpcUrlOverride ? [rpcUrlOverride] : RPC_URLS_BY_CHAIN[chain];
  if (!urls) throw new Error(`Unknown chain: ${chain}`);
  const viemChain = chain === 'mainnet' ? ronin : saigon;
  return createPublicClient({
    chain: viemChain,
    transport: fallback(urls.map((url) => http(url, { timeout: 15_000 }))),
  });
}

/** Serialize a viem Log to a stable JSON-friendly shape (bigints as strings). */
function toCapturedLog(log: Log): CapturedLog {
  return {
    address: log.address,
    blockHash: log.blockHash ?? '',
    blockNumber: (log.blockNumber ?? 0n).toString(),
    data: log.data,
    logIndex: log.logIndex ?? 0,
    topics: log.topics,
    transactionHash: log.transactionHash ?? '',
    transactionIndex: log.transactionIndex ?? 0,
    removed: log.removed,
  };
}

// topic0 selector table — derived from the worker vaultAbi (SINGLE SOURCE OF
// TRUTH, R1 finding: an inline parseAbi copy could silently drift from the
// contract ABI on upgrade). AbiEvent cast at the boundary: vaultAbi is a
// const tuple whose members carry anonymous:false, wider than viem's AbiEvent.
const TOPIC0_TO_NAME = new Map<string, string>();
for (const item of vaultAbi) {
  if (item.type === 'event' && 'name' in item) {
    TOPIC0_TO_NAME.set(toEventSelector(item as AbiEvent), item.name);
  }
}

function nameForTopic(topic0: string): string {
  return TOPIC0_TO_NAME.get(topic0) ?? 'Unknown';
}

async function main(): Promise<void> {
  const args = parseArgsStrict(process.argv);
  const client = makeClient(args.chain, args.rpcUrl);
  const vault = VAULT_PROXY_BY_CHAIN[args.chain];
  // Single provenance timestamp shared by every fixture file and the manifest.
  const capturedAt = new Date().toISOString();

  const latestBlock = await client.getBlockNumber();
  // Chunk width below Ronin's 200-block getLogs cap — declared before any
  // closure references it (a closure-first layout invites TDZ bugs).
  const CHUNK = 190n;
  /** Exit code when --fail-on-gap finds unscanned ranges (non-zero, not 1 = generic failure). */
  const EXIT_COVERAGE_INCOMPLETE = 3;

  const lowerBound =
    args.fromBlock !== undefined
      ? BigInt(args.fromBlock)
      : latestBlock > BigInt(args.blocks)
        ? latestBlock - BigInt(args.blocks)
        : 0n;
  console.log(
    `Capturing vault events on ${args.chain} (chainId ${client.chain.id}) — ` +
      `backward scan to block ${lowerBound} (vault ${vault})`,
  );

  const outDir = path.join(FIXTURES_ROOT, CAPTURED_DIR_NAME, args.chain);
  await mkdir(outDir, { recursive: true });

  // Invalid range guard (JD B3): a from-block above head would otherwise
  // silently write 9 empty fixture files with exit 0, overwriting committed
  // data on the next commit.
  if (lowerBound > latestBlock) {
    throw new Error(`--from-block ${lowerBound} is above head ${latestBlock} — nothing to capture`);
  }

  // Ronin public RPCs cap getLogs ranges ("requested block range exceeds the
  // limit of 200"); chunk below the cap with bounded parallelism and a
  // backward scan with early stop once per-event quotas are met.
  const captured = new Map<string, CapturedLog[]>();
  for (const name of VAULT_DUEL_EVENT_NAMES) captured.set(name, []);

  const quotaMet = (): boolean =>
    QUOTA_EVENT_NAMES.every((n) => (captured.get(n)?.length ?? 0) >= args.minPerEvent);

  /** Blocks never scanned because their chunk failed all retries — reviewable evidence. */
  const gaps: Array<{ fromBlock: string; toBlock: string; error: string }> = [];
  let unknownTopic0Count = 0;
  let scannedBlocks = 0n;
  let waves = 0;

  let chunkEnd = latestBlock;
  while (chunkEnd >= lowerBound && !quotaMet()) {
    // Wave builder produces exact {start, end} pairs clamped to the remaining
    // boundary — chunks are disjoint by construction (JD A1: the old
    // start-only builder re-fetched already-scanned blocks in the final
    // partial wave and appended duplicate logs to the fixtures).
    const waveChunks: Array<{ start: bigint; end: bigint }> = [];
    for (let i = 0; i < args.concurrency && chunkEnd >= lowerBound; i++) {
      const end = chunkEnd;
      const start = end - CHUNK + 1n < lowerBound ? lowerBound : end - CHUNK + 1n;
      waveChunks.push({ start, end });
      chunkEnd = start - 1n;
    }

    const results = await Promise.allSettled(
      waveChunks.map(async ({ start, end }) => {
        // Retry with backoff — transient RPC failures (viem HttpRequestError,
        // LimitExceededRpcError, TimeoutError and plain 429/-32005 payloads)
        // are expected under concurrency; a chunk that exhausts retries
        // becomes an explicit, reviewable gap instead of silent data loss.
        let lastErr: unknown;
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            const logs = await client.getLogs({
              address: vault,
              fromBlock: start,
              toBlock: end,
            });
            return { start, end, logs };
          } catch (err) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
          }
        }
        throw lastErr;
      }),
    );

    for (let i = 0; i < results.length; i++) {
      const { start, end } = waveChunks[i];
      const result = results[i];
      if (result.status === 'rejected') {
        gaps.push({
          fromBlock: start.toString(),
          toBlock: end.toString(),
          error: String(result.reason).slice(0, 200),
        });
        console.warn(
          `  GAP blocks ${start}..${end} after retries: ${String(result.reason).slice(0, 140)}`,
        );
        continue;
      }
      scannedBlocks += end - start + 1n;
      for (const log of result.value.logs) {
        const topic0 = log.topics[0];
        if (!topic0) continue;
        const eventName = nameForTopic(topic0);
        const bucket = captured.get(eventName);
        if (bucket) {
          bucket.push(toCapturedLog(log));
        } else {
          unknownTopic0Count += 1;
        }
      }
    }

    waves += 1;
    // Throttled progress: one line per 25 waves instead of per wave.
    if (waves % 25 === 0) {
      const counts = VAULT_DUEL_EVENT_NAMES.map((n) => `${n}:${captured.get(n)?.length ?? 0}`).join(
        ' ',
      );
      console.log(`  scanned ${scannedBlocks} blocks (${waves} waves) — ${counts}`);
    }
  }

  const fromBlock = lowerBound;
  // Quota-met early stop: when quotas end the scan before reaching lowerBound,
  // the remaining range was never attempted — record it explicitly in the
  // manifest so partial coverage is never mistaken for full coverage
  // (R1 silent-failure finding).
  const quotaExit = quotaMet() && chunkEnd >= lowerBound;
  const coveragePartial = quotaExit || gaps.length > 0;
  // Single computation, reused by the manifest and the strict-exit block.
  const gapBlocks = gaps.reduce(
    (sum, g) => sum + (BigInt(g.toBlock) - BigInt(g.fromBlock) + 1n),
    0n,
  );

  let grandTotal = 0;
  let duplicateCount = 0;
  for (const [eventName, logs] of captured) {
    // Defensive dedupe (JD A1 safety net): disjoint waves make duplicates
    // impossible by construction, but a future refactor that reintroduces
    // overlap must fail visibly, not corrupt the committed corpus.
    const seen = new Set<string>();
    const unique = logs.filter((l) => {
      const key = `${l.transactionHash}:${l.logIndex}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    duplicateCount += logs.length - unique.length;
    logs.length = 0;
    logs.push(...unique);

    const meta: CaptureMeta = {
      schemaVersion: 1,
      chain: args.chain,
      chainId: client.chain.id,
      vaultAddress: vault,
      eventName,
      fromBlock: fromBlock.toString(),
      toBlock: latestBlock.toString(),
      capturedAt,
      count: logs.length,
    };
    const file = path.join(outDir, `${eventName}.json`);
    await writeFile(file, `${JSON.stringify({ meta, logs }, null, 2)}\n`, 'utf8');
    grandTotal += logs.length;
    console.log(`  ${eventName}: ${logs.length} log(s) -> ${path.relative(process.cwd(), file)}`);
  }

  // Derive the shared-seeds fixture: real VRF seeds from DuelResolved events,
  // consumed by packages/shared golden tests to anchor game-plugin math.
  // Dropped logs are surfaced — silent fixture shrinkage would hide ABI drift.
  const derivation = deriveDuelSeeds(captured.get('DuelResolved') ?? []);
  if (derivation.dropped > 0) {
    console.warn(`  duel seeds: ${derivation.dropped} log(s) failed to decode and were DROPPED`);
  }
  if (derivation.nonResolvedDecodes > 0) {
    console.warn(
      `  duel seeds: ${derivation.nonResolvedDecodes} log(s) decoded as non-DuelResolved events`,
    );
  }
  const seedsFile = await writeDuelSeedsFixture(derivation, {
    source: `${args.chain} DuelResolved events`,
    chainId: client.chain.id,
  });
  console.log(
    `  duel seeds: ${derivation.seeds.length} -> ${path.relative(process.cwd(), seedsFile)}`,
  );

  // Scan provenance manifest: exact coverage, dropped unknown topics, and the
  // explicit gap list (blocks whose chunk failed all retries) so a reviewer
  // can quantify capture completeness without re-running the scan.
  const manifestFile = path.join(
    FIXTURES_ROOT,
    CAPTURED_DIR_NAME,
    `capture-manifest.${args.chain}.json`,
  );
  await writeFile(
    manifestFile,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        chain: args.chain,
        chainId: client.chain.id,
        vaultAddress: vault,
        fromBlock: fromBlock.toString(),
        toBlock: latestBlock.toString(),
        scannedBlocks: scannedBlocks.toString(),
        gapBlocks: gapBlocks.toString(),
        unknownTopic0Count,
        duplicateLogsDropped: duplicateCount,
        coverage: {
          // JD B2: retry-exhausted gaps also make coverage incomplete —
          // not just the quota-met early stop.
          partial: coveragePartial,
          completeScan: !quotaExit && gaps.length === 0,
          ...(quotaExit
            ? {
                remainingFromBlock: lowerBound.toString(),
                remainingToBlock: chunkEnd.toString(),
                reason: 'quota-met early stop — remaining range never attempted',
              }
            : {}),
        },
        eventCounts: Object.fromEntries(
          VAULT_DUEL_EVENT_NAMES.map((n) => [n, captured.get(n)?.length ?? 0]),
        ),
        gaps,
        capturedAt,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  console.log(
    `  manifest -> ${path.relative(process.cwd(), manifestFile)}` +
      ` (scanned ${scannedBlocks}, gaps ${gaps.length}, unknown-topic0 ${unknownTopic0Count}, dupes ${duplicateCount}` +
      `${coveragePartial ? ', coverage PARTIAL' : ''})`,
  );

  if (duplicateCount > 0) {
    console.warn(`  DROPPED ${duplicateCount} duplicate log(s) across fixtures (overlap detected)`);
  }
  console.log(`Done. ${grandTotal} event log(s) captured.`);

  // Strict capture completeness: with --fail-on-gap, ANY incomplete
  // coverage fails the run (process.exitCode per Node docs — lets stdout
  // flush, unlike process.exit): retry-exhausted gaps AND quota-met early
  // stops both mean parts of the range were never captured. The manifest
  // above already records the exact ranges for follow-up.
  if (args.failOnGap && coveragePartial) {
    if (gaps.length > 0) {
      console.error(
        `FAIL: ${gaps.length} gap(s) covering ${gapBlocks} unscanned block(s). ` +
          `Re-run capture (gaps are retried from scratch on the next scan).`,
      );
    } else if (quotaExit) {
      console.error(
        `FAIL: quota-met early stop left blocks ${lowerBound}..${chunkEnd} unscanned. ` +
          `Raise --min or widen the scan if full coverage is required.`,
      );
    }
    process.exitCode = EXIT_COVERAGE_INCOMPLETE;
  }
}

main().catch((err: unknown) => {
  console.error('Capture failed:', err);
  process.exit(1);
});
