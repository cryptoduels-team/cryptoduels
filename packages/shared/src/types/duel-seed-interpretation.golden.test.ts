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
      const gameType = duelSeed.gameType as GameType;
      expect(duelGameRegistry.has(gameType)).toBe(true);
      const seed = BigInt(duelSeed.seed);
      expect(() => duelGameRegistry.resolve(gameType, seed, PLAYER1, PLAYER2)).not.toThrow();
      expect(() => duelGameRegistry.getAssignment(gameType, seed)).not.toThrow();
    }
  });

  it('assignment ⊢ winner consistency holds for every real duel seed', () => {
    // Duel win rules per game type, pinned together with getAssignment on
    // real chain data:
    //   - CoinFlip: the HOLDER wins — winner index is (seed >> 8) % 2, the
    //     holder does NOT necessarily hold the greater face value.
    //   - Dice / HigherLower: numeric comparison — greater assignment wins.
    //   - RockPaperScissors: cyclic mod-3 relation — P1 wins iff
    //     (p1 - p2 + 3) % 3 === 1 (rock > scissors > paper > rock).
    for (const duelSeed of duelSeeds?.seeds ?? []) {
      const gameType = duelSeed.gameType as GameType;
      const seed = BigInt(duelSeed.seed);
      const [player1Value, player2Value] = duelGameRegistry.getAssignment(gameType, seed);
      const duelWinner = duelGameRegistry.resolve(gameType, seed, PLAYER1, PLAYER2);

      let expectedDuelWinner: `0x${string}`;
      if (gameType === GameType.COIN_FLIP) {
        expectedDuelWinner = (seed >> 8n) % 2n === 0n ? PLAYER1 : PLAYER2;
      } else if (gameType === GameType.ROCK_PAPER_SCISSORS) {
        expectedDuelWinner = (player1Value - player2Value + 3n) % 3n === 1n ? PLAYER1 : PLAYER2;
      } else if (gameType === GameType.DICE || gameType === GameType.HIGHER_LOWER) {
        expectedDuelWinner = player1Value > player2Value ? PLAYER1 : PLAYER2;
      } else {
        expect.fail(`unmapped duel win rule for gameType ${gameType}`);
      }

      expect(duelWinner).toBe(expectedDuelWinner);
      // distinctPair invariant: assignments are never equal (no ties).
      expect(player1Value).not.toBe(player2Value);
    }
  });

  it('duel seed interpretations match the pinned golden file', async () => {
    const interpretations = (duelSeeds?.seeds ?? []).map((duelSeed) => {
      const gameType = duelSeed.gameType as GameType;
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
