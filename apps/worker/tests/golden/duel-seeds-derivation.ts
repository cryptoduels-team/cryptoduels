/**
 * Duel seed derivation — decodes real DuelResolved logs into the shared
 * duel-seeds golden fixture consumed by packages/shared seed tests.
 *
 * Single source of truth for both the live capture script
 * (scripts/capture-golden-events.ts) and the one-off regenerator
 * (tests/golden/regenerate-duel-seeds.ts), so the two can never drift.
 *
 * Decoding uses the worker vaultAbi directly (single ABI source — no inline
 * parseAbi copies that could drift from the contract on upgrade).
 */

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeEventLog } from 'viem';
import { vaultAbi } from '../../src/operator/abi.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Repo root resolved from this module's location, verified against a real
// workspace marker so a path regression fails loudly instead of silently
// writing fixtures outside the repository (tests/golden is 4 levels below
// the repo root: golden→tests→worker→apps→root).
const REPO_ROOT = path.resolve(__dirname, '../../../..');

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

export interface DuelSeedDerivation {
  seeds: CapturedDuelSeed[];
  /** Logs that failed to decode — always surfaced, never silently dropped. */
  dropped: number;
  /** Logs that decoded OK under a DIFFERENT event name — also surfaced (JD B4). */
  nonResolvedDecodes: number;
}

/** Decode real DuelResolved logs into captured duel seeds (drops are counted, not hidden). */
export function deriveDuelSeeds(resolvedLogs: readonly ResolvedLogShape[]): DuelSeedDerivation {
  const seeds: CapturedDuelSeed[] = [];
  let dropped = 0;
  let nonResolvedDecodes = 0;
  for (const log of resolvedLogs) {
    try {
      const decoded = decodeEventLog({
        abi: vaultAbi,
        data: log.data as `0x${string}`,
        topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
      }) as unknown as {
        eventName: string;
        args: { duelId: bigint; winner: string; seed: bigint; gameType: number | bigint };
      };
      if (decoded.eventName !== 'DuelResolved') {
        nonResolvedDecodes += 1;
        continue;
      }
      seeds.push({
        duelId: decoded.args.duelId.toString(),
        seed: decoded.args.seed.toString(),
        gameType: Number(decoded.args.gameType),
        onChainWinner: decoded.args.winner.toLowerCase(),
        transactionHash: log.transactionHash,
      });
    } catch {
      // Counted and reported by the caller — an ABI drift that silently
      // shrank the fixture corpus would hide regression coverage (R1 finding).
      dropped += 1;
    }
  }
  return { seeds, dropped, nonResolvedDecodes };
}

/**
 * Persist the duel-seeds golden fixture. The seeds file lives in
 * packages/shared (single cross-layer baseline), resolved relative to this
 * module — callers never compute repo-relative paths themselves.
 */
export async function writeDuelSeedsFixture(
  derivation: DuelSeedDerivation,
  meta: { source: string; chainId: number },
): Promise<string> {
  // Repo-root guard (R2 finding: path regressions must fail loudly — this
  // module already wrote fixtures outside the repo once due to an off-by-one).
  if (!existsSync(path.join(REPO_ROOT, 'pnpm-workspace.yaml'))) {
    throw new Error(
      `duel-seeds-derivation: pnpm-workspace.yaml not found at ${REPO_ROOT} — repo root detection failed`,
    );
  }
  const seedsDir = path.resolve(REPO_ROOT, 'packages/shared/src/types/__golden__');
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
        seeds: derivation.seeds,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  return file;
}
