/**
 * Duel seed derivation — decodes real DuelResolved logs into the shared
 * duel-seeds golden fixture consumed by packages/shared seed tests.
 *
 * Single source of truth for both the live capture script
 * (scripts/capture-golden-events.ts) and the one-off regenerator
 * (tests/golden/regenerate-duel-seeds.ts), so the two can never drift.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeEventLog, parseAbi } from 'viem';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DUEL_RESOLVED_ABI = parseAbi([
  'event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee)',
]);

export interface CapturedDuelSeed {
  duelId: string;
  seed: string;
  gameType: number;
  onChainWinner: string;
  transactionHash: string;
}

interface ResolvedLogShape {
  data: string;
  topics: readonly string[];
  transactionHash: string;
}

/** Decode real DuelResolved logs into captured duel seeds (skips undecodable logs). */
export function deriveDuelSeeds(resolvedLogs: readonly ResolvedLogShape[]): CapturedDuelSeed[] {
  return resolvedLogs
    .map((log) => {
      try {
        const decoded = decodeEventLog({
          abi: DUEL_RESOLVED_ABI,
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
    .filter((s): s is CapturedDuelSeed => s !== undefined);
}

/**
 * Persist the duel-seeds golden fixture. The seeds file lives in
 * packages/shared (single cross-layer baseline), resolved relative to this
 * module — callers never compute repo-relative paths themselves.
 */
export async function writeDuelSeedsFixture(
  seeds: readonly CapturedDuelSeed[],
  meta: { source: string; chainId: number },
): Promise<string> {
  const seedsDir = path.resolve(__dirname, '../../../packages/shared/src/types/__golden__');
  await mkdir(seedsDir, { recursive: true });
  const file = path.join(seedsDir, 'duel-seeds.golden.json');
  await writeFile(
    file,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        source: meta.source,
        chainId: meta.chainId,
        capturedAt: new Date().toISOString(),
        seeds,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  return file;
}
