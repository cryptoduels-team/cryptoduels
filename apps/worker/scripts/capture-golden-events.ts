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
import { createPublicClient, fallback, http, parseAbi, toEventSelector } from 'viem';
import { ronin, saigon } from 'viem/chains';
import { deriveDuelSeeds, writeDuelSeedsFixture } from '../tests/golden/duel-seeds-derivation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_ROOT = path.resolve(__dirname, '../tests/golden');

const VAULT_PROXY_BY_CHAIN: Record<string, `0x${string}`> = {
  saigon: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
  mainnet: '0x0000000000000000000000000000000000000000', // fill at mainnet deploy
};

const VAULT_DUEL_EVENT_NAMES = [
  'DuelCreated',
  'DuelResolved',
  'DuelCancelled',
  'Deposited',
  'Withdrawn',
  'SkillDuelResolved',
  'SkillDuelDrawDecided',
  'DuelSeedStored',
  'DuelSeedRequested',
] as const;

/** Events whose capture quota gates the backward scan (rare draw events excluded). */
const QUOTA_EVENT_NAMES = [
  'DuelCreated',
  'DuelResolved',
  'DuelCancelled',
  'Deposited',
  'Withdrawn',
] as const;

/** Fixture directory name that screams what it holds: raw captured vault duel events. */
const CAPTURED_DIR_NAME = 'captured-duel-events';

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
function toCapturedLog(log: Record<string, unknown>): CapturedLog {
  return {
    address: log.address as string,
    blockHash: log.blockHash as string,
    blockNumber: (log.blockNumber as bigint).toString(),
    data: log.data as string,
    logIndex: log.logIndex as number,
    topics: log.topics as string[],
    transactionHash: log.transactionHash as string,
    transactionIndex: log.transactionIndex as number,
    removed: log.removed as boolean,
  };
}

async function main(): Promise<void> {
  const args = parseArgsStrict(process.argv);
  const client = makeClient(args.chain, args.rpcUrl);
  const vault = VAULT_PROXY_BY_CHAIN[args.chain];
  // Single provenance timestamp shared by every fixture file and the manifest.
  const capturedAt = new Date().toISOString();

  const latestBlock = await client.getBlockNumber();

  /** Exact chunk bounds clamped to the scan range — the only place end is computed. */
  const chunkBounds = (start: bigint): { start: bigint; end: bigint } => ({
    start,
    end: start + CHUNK - 1n > latestBlock ? latestBlock : start + CHUNK - 1n,
  });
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

  // Ronin public RPCs cap getLogs ranges ("requested block range exceeds the
  // limit of 200"); chunk below the cap with bounded parallelism and a
  // backward scan with early stop once per-event quotas are met.
  const CHUNK = 190n;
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
    const starts: bigint[] = [];
    for (let i = 0; i < args.concurrency && chunkEnd >= lowerBound; i++) {
      starts.push(chunkEnd - CHUNK + 1n < lowerBound ? lowerBound : chunkEnd - CHUNK + 1n);
      chunkEnd = starts[starts.length - 1] - 1n;
    }

    const results = await Promise.allSettled(
      starts.map(async (start) => {
        const { end } = chunkBounds(start);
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
      const { start, end } = chunkBounds(starts[i]);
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
          bucket.push(toCapturedLog(log as Record<string, unknown>));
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
  // Single computation, reused by the manifest and the strict-exit block.
  const gapBlocks = gaps.reduce(
    (sum, g) => sum + (BigInt(g.toBlock) - BigInt(g.fromBlock) + 1n),
    0n,
  );

  let grandTotal = 0;
  for (const [eventName, logs] of captured) {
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
  const seeds = deriveDuelSeeds(captured.get('DuelResolved') ?? []);
  const seedsFile = await writeDuelSeedsFixture(seeds, {
    source: `${args.chain} DuelResolved events`,
    chainId: client.chain.id,
  });
  console.log(`  duel seeds: ${seeds.length} -> ${path.relative(process.cwd(), seedsFile)}`);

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
      ` (scanned ${scannedBlocks}, gaps ${gaps.length}, unknown-topic0 ${unknownTopic0Count})`,
  );

  console.log(`Done. ${grandTotal} event log(s) captured.`);

  // Strict capture completeness: with --fail-on-gap, unscanned block ranges
  // after exhausted retries fail the run (process.exitCode per Node docs —
  // lets stdout flush, unlike process.exit). The manifest above already
  // records the exact gap ranges for follow-up.
  if (args.failOnGap && gaps.length > 0) {
    console.error(
      `FAIL: ${gaps.length} gap(s) covering ${gapBlocks} unscanned block(s). ` +
        `Re-run capture (gaps are retried from scratch on the next scan).`,
    );
    process.exitCode = 3;
  }
}

// topic0 selector table — computed from the vault ABI at runtime so the
// capture script stays in sync with the contract without duplicating hashes.
const EVENT_ABI = parseAbi([
  'event DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint8 tierId, uint256 entryAmount)',
  'event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee)',
  'event DuelCancelled(uint256 indexed duelId)',
  'event Deposited(address indexed player, uint256 amount)',
  'event Withdrawn(address indexed player, uint256 amount)',
  'event SkillDuelResolved(uint256 indexed duelId, address indexed winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee)',
  'event SkillDuelDrawDecided(uint256 indexed duelId, uint8 winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee, uint256 seed)',
  'event DuelSeedStored(uint256 indexed duelId, uint256 seed)',
  'event DuelSeedRequested(uint256 indexed duelId, bytes32 requestHash)',
]);

const TOPIC0_TO_NAME = new Map<string, string>();
for (const item of EVENT_ABI) {
  if (item.type === 'event') {
    TOPIC0_TO_NAME.set(toEventSelector(item), item.name);
  }
}

function nameForTopic(topic0: string): string {
  return TOPIC0_TO_NAME.get(topic0) ?? 'Unknown';
}

main().catch((err: unknown) => {
  console.error('Capture failed:', err);
  process.exit(1);
});
