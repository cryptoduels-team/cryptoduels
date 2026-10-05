/**
 * Golden duel seed interpretation — real VRF seeds captured from on-chain
 * DuelResolved duel events are replayed through the shared duel game plugins,
 * pinning the exact TypeScript interpretation (face/roll assignments and duel
 * winners) that production uses to display results.
 *
 * Worker, web and subgraph all derive their result interpretation from this
 * module, so these goldens are the cross-layer regression baseline for the
 * fund-critical path: seed → assignment → winner.
 *
 * Fixture source: apps/worker scripts/capture-golden-events.ts writes
 * packages/shared/src/types/__golden__/duel-seeds.golden.json on each capture.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GameType } from './duel.js';
import { createDefaultRegistry } from './game-plugin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DUEL_SEEDS_FIXTURE = path.join(__dirname, '__golden__', 'duel-seeds.golden.json');
const PINNED_SEED_INTERPRETATIONS = path.join(
  __dirname,
  '__golden__',
  'duel-seed-interpretations.golden.json',
);

interface DuelSeedsFixture {
  schemaVersion: number;
  source: string;
  seeds: Array<{
    duelId: string;
    seed: string;
    gameType: number;
    onChainWinner: string;
    transactionHash: string;
  }>;
}

const duelSeeds: DuelSeedsFixture | null = existsSync(DUEL_SEEDS_FIXTURE)
  ? (JSON.parse(readFileSync(DUEL_SEEDS_FIXTURE, 'utf8')) as DuelSeedsFixture)
  : null;

const duelGameRegistry = createDefaultRegistry();

/**
 * Validate a fixture gameType against the real enum — a stale or corrupted
 * fixture fails with a clear message instead of an opaque resolve() error
 * (R3 finding).
 */
function assertKnownGameType(raw: number): GameType {
  if (!(Object.values(GameType) as number[]).includes(raw)) {
    throw new Error('duel-seeds fixture has invalid gameType: '.concat(String(raw)));
  }
  return raw as GameType;
}

// Deterministic sentinel duelers — resolve() output is expressed in terms of
// these, since the capture records only the on-chain winner address.
const PLAYER1 = '0x00000000000000000000000000000000000000a1' as `0x${string}`;
const PLAYER2 = '0x00000000000000000000000000000000000000b2' as `0x${string}`;

describe('duel seed interpretation — real VRF seeds through shared duel game plugins', () => {
  it('real duel seeds fixture exists with the expected schema', () => {
    expect(duelSeeds).not.toBeNull();
    expect(duelSeeds?.schemaVersion).toBe(1);
    expect(Array.isArray(duelSeeds?.seeds)).toBe(true);
    expect(duelSeeds?.seeds.length).toBeGreaterThan(0);
  });

  it('every real duel seed resolves without throwing for its duel game type', () => {
    for (const duelSeed of duelSeeds?.seeds ?? []) {
      const gameType = assertKnownGameType(duelSeed.gameType);
      expect(duelGameRegistry.has(gameType)).toBe(true);
      const seed = BigInt(duelSeed.seed);
      expect(() => duelGameRegistry.resolve(gameType, seed, PLAYER1, PLAYER2)).not.toThrow();
      expect(() => duelGameRegistry.getAssignment(gameType, seed)).not.toThrow();
    }
  });

  it('assignment ⊢ winner consistency holds for every real duel seed', () => {
    // Structural consistency check (review finding R3-rule-tautology): this is
    // deliberately tautological — resolve() is derived from
    // winnerFromAssignment(), so this asserts the glue, not the rule itself.
    // The on-chain anchor is the pinned-value golden below: if a plugin's win
    // rule or assignment math drifts, the pinned interpretations for these
    // 138 real Saigon VRF seeds change and the golden diff surfaces it.
    for (const duelSeed of duelSeeds?.seeds ?? []) {
      const gameType = assertKnownGameType(duelSeed.gameType);
      const seed = BigInt(duelSeed.seed);
      const plugin = duelGameRegistry.get(gameType);
      const [player1Value, player2Value] = plugin.getAssignment(seed);

      // distinctPair invariant: assignments are never equal (no ties).
      expect(player1Value).not.toBe(player2Value);

      const ruleWinner = plugin.winnerFromAssignment(seed, player1Value, player2Value);
      expect(duelGameRegistry.resolve(gameType, seed, PLAYER1, PLAYER2)).toBe(
        ruleWinner === 'p1' ? PLAYER1 : PLAYER2,
      );
    }
  });

  it('duel seed interpretations match the pinned golden file', async () => {
    const interpretations = (duelSeeds?.seeds ?? []).map((duelSeed) => {
      const gameType = assertKnownGameType(duelSeed.gameType);
      const seed = BigInt(duelSeed.seed);
      const [player1Value, player2Value] = duelGameRegistry.getAssignment(gameType, seed);
      return {
        duelId: duelSeed.duelId,
        gameType: Number(gameType),
        seed: duelSeed.seed,
        player1Value: player1Value.toString(),
        player2Value: player2Value.toString(),
        resolvedDuelWinnerSentinel: duelGameRegistry.resolve(gameType, seed, PLAYER1, PLAYER2),
        transactionHash: duelSeed.transactionHash,
      };
    });

    await expect(`${JSON.stringify(interpretations, null, 2)}\n`).toMatchFileSnapshot(
      PINNED_SEED_INTERPRETATIONS,
    );
  });
});
