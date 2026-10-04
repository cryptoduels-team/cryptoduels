/**
 * One-off: regenerate packages/shared duel-seeds.golden.json from the real
 * captured DuelResolved fixture (same decode as capture-golden-events.ts).
 * Usage: npx tsx tests/golden/regenerate-duel-seeds.ts
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeEventLog, parseAbi } from 'viem';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EVENT_ABI = parseAbi([
  'event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee)',
]);

async function main(): Promise<void> {
  const fixturePath = path.join(__dirname, 'captured-duel-events/saigon/DuelResolved.json');
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8')) as {
    meta: { chainId: number };
    logs: Array<{
      data: `0x${string}`;
      topics: [`0x${string}`, ...`0x${string}`[]];
      transactionHash: string;
    }>;
  };

  const seeds = fixture.logs
    .map((log) => {
      const decoded = decodeEventLog({
        abi: EVENT_ABI,
        data: log.data,
        topics: log.topics,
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
    })
    .filter((s): s is NonNullable<typeof s> => s !== undefined);

  const seedsDir = path.resolve(__dirname, '../../../../packages/shared/src/types/__golden__');
  await mkdir(seedsDir, { recursive: true });
  await writeFile(
    path.join(seedsDir, 'duel-seeds.golden.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        source: 'saigon DuelResolved events',
        chainId: fixture.meta.chainId,
        capturedAt: new Date().toISOString(),
        seeds,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  console.log(`duel seeds regenerated: ${seeds.length}`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
