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
 * Output: tests/golden/fixtures/<chain>/<EventName>.json
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient,
  decodeEventLog,
  fallback,
  http,
  parseAbi,
  toEventSelector,
} from 'viem';
import { ronin, saigon } from 'viem/chains';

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

function parseArgs(argv: string[]): CaptureArgs {
  const args: CaptureArgs = {
    chain: 'saigon',
    blocks: 2_000_000,
    minPerEvent: 5,
    concurrency: 4,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--chain') args.chain = argv[++i] ?? args.chain;
    else if (a === '--blocks') args.blocks = Number(argv[++i]);
    else if (a === '--from-block') args.fromBlock = Number(argv[++i]);
    else if (a === '--min') args.minPerEvent = Number(argv[++i]);
    else if (a === '--concurrency') args.concurrency = Number(argv[++i]);
    else throw new Error(`Unknown flag: ${a}`);
  }
  const vault = VAULT_PROXY_BY_CHAIN[args.chain];
  if (!vault || vault === '0x0000000000000000000000000000000000000000') {
    throw new Error(`No vault proxy configured for chain: ${args.chain}`);
  }
  return args;
}

function makeClient(chain: string) {
  const urls = RPC_URLS_BY_CHAIN[chain];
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
  const args = parseArgs(process.argv);
  const client = makeClient(args.chain);
  const vault = VAULT_PROXY_BY_CHAIN[args.chain];

  const latestBlock = await client.getBlockNumber();
  const scanLowerDefault =
    latestBlock > BigInt(args.blocks) ? latestBlock - BigInt(args.blocks) : 0n;
  console.log(
    `Capturing vault events on ${args.chain} (chainId ${client.chain.id}) — ` +
      `backward scan to block ${scanLowerDefault} (vault ${vault})`,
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

  let chunkEnd = latestBlock;
  let scanned = 0n;
  const lowerBound =
    args.fromBlock !== undefined
      ? BigInt(args.fromBlock)
      : latestBlock > BigInt(args.blocks)
        ? latestBlock - BigInt(args.blocks)
        : 0n;

  while (chunkEnd >= lowerBound && !quotaMet()) {
    const starts: bigint[] = [];
    for (let i = 0; i < args.concurrency && chunkEnd >= lowerBound; i++) {
      starts.push(chunkEnd - CHUNK + 1n < lowerBound ? lowerBound : chunkEnd - CHUNK + 1n);
      chunkEnd = starts[starts.length - 1] - 1n;
    }

    const results = await Promise.allSettled(
      starts.map(async (start) => {
        const end = start + CHUNK - 1n > latestBlock ? latestBlock : start + CHUNK - 1n;
        // Retry with backoff — public RPC rate limits (429 / -32005) are
        // expected under concurrency; a lost chunk is an unscanned gap.
        let lastErr: unknown;
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            const logs = await client.getLogs({
              address: vault,
              fromBlock: start,
              toBlock: end,
            });
            return { start, logs };
          } catch (err) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
          }
        }
        throw lastErr;
      }),
    );

    const okCount = results.filter((r) => r.status === 'fulfilled').length;
    scanned += CHUNK * BigInt(okCount);
    for (const result of results) {
      if (result.status === 'rejected') {
        console.warn(`  chunk failed after retries (gap): ${String(result.reason).slice(0, 140)}`);
        continue;
      }
      for (const log of result.value.logs) {
        const topic0 = log.topics[0];
        if (!topic0) continue;
        captured.get(nameForTopic(topic0))?.push(toCapturedLog(log as Record<string, unknown>));
      }
    }
    if (okCount > 0) {
      const counts = VAULT_DUEL_EVENT_NAMES.map((n) => `${n}:${captured.get(n)?.length ?? 0}`).join(
        ' ',
      );
      console.log(`  scanned ~${scanned} blocks — ${counts}`);
    }
  }

  const fromBlock = lowerBound;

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
      capturedAt: new Date().toISOString(),
      count: logs.length,
    };
    const file = path.join(outDir, `${eventName}.json`);
    await writeFile(file, `${JSON.stringify({ meta, logs }, null, 2)}\n`, 'utf8');
    grandTotal += logs.length;
    console.log(`  ${eventName}: ${logs.length} log(s) -> ${path.relative(process.cwd(), file)}`);
  }

  // Derive the shared-seeds fixture: real VRF seeds from DuelResolved events,
  // consumed by packages/shared golden tests to anchor game-plugin math.
  const resolvedLogs = captured.get('DuelResolved') ?? [];
  const seeds = resolvedLogs
    .map((log) => {
      try {
        const decoded = decodeEventLog({
          abi: EVENT_ABI,
          data: log.data as `0x${string}`,
          topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
        }) as unknown as {
          eventName: string;
          args: { duelId: bigint; winner: string; seed: bigint; gameType: number | bigint };
        };
        if (decoded.eventName !== 'DuelResolved') return undefined;
        return {
          duelId: decoded.args.duelId.toString(),
          seed: decoded.args.seed.toString(),
          gameType: Number(decoded.args.gameType),
          onChainWinner: decoded.args.winner.toLowerCase(),
          transactionHash: log.transactionHash,
        };
      } catch {
        return undefined;
      }
    })
    .filter((s): s is NonNullable<typeof s> => s !== undefined);
  const seedsDir = path.resolve(__dirname, '../../../packages/shared/src/types/__golden__');
  await mkdir(seedsDir, { recursive: true });
  await writeFile(
    path.join(seedsDir, 'duel-seeds.golden.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        source: `${args.chain} DuelResolved events`,
        chainId: client.chain.id,
        capturedAt: new Date().toISOString(),
        seeds,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  console.log(
    `  duel seeds: ${seeds.length} -> packages/shared/src/types/__golden__/duel-seeds.golden.json`,
  );

  console.log(`Done. ${grandTotal} event log(s) captured.`);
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
