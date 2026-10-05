import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { INSTANT_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { RockPaperScissorsPlugin } from '@cryptoduels/shared/types/game-plugin';
import * as fc from 'fast-check';
import { network } from 'hardhat';
import { toAssignment } from '../helpers/assignment.js';
import { GameType } from '../helpers/constants.js';

/**
 * Property-based tests for GameResolver.sol invariants.
 *
 * Stack: node:test + fast-check + Hardhat Network. The resolver is 100% pure
 * (no storage, no side effects), so we deploy ONCE and run hundreds/thousands
 * of invocations against that same instance. This gives ~200x coverage
 * improvement vs the per-run fixture pattern of the vault at no extra cost.
 *
 * Executable invariants:
 *   - INV-Domain        - winner in {1, 2} for valid gameType
 *   - INV-NoBias        - empirical P(P1 win) ~ 0.5 (+/- tolerance)
 *   - INV-NoTie         - getAssignment returns distinct values for all seeds
 *   - INV-WinnerFromPair - resolve winner matches the pair from getAssignment
 *   - INV-CoinFlipFace  - the face that comes up equals the winner side
 *   - INV-Determinism   - same seed always yields same winner and assignment
 *   - INV-DomainGuard   - gameType >= 3 reverts with InvalidGameType
 */

// High numRuns: the resolver is pure, so each call is only an eth_call
// (~5-15ms). Large sample sizes for INV-NoBias to give real statistical power.
const NUM_RUNS_DOMAIN = 1000;
const NUM_RUNS_DOMAIN_GUARD = 200;
const NO_BIAS_SAMPLES = 4000;
// Tolerance bands chosen with Wald 99% margin (z~2.576) over 4000 Bernoulli(0.5):
//   stderr = sqrt(0.5*0.5/4000) ~ 0.00791
//   2.576 * stderr ~ 0.0204
// Conservative band +/-0.04 -> P(false negative) << 1% under H0=0.5.
//
// Detection floor: ~4pp asymmetry. Bugs under-4pp (subtle biases, not
// structural) require more samples -- e.g. 40000 -> +/-0.013, 400000
// -> +/-0.0041. Chosen trade-off: 4000 catches catastrophic bugs (inverted
// modulus, reversed comparison, misdirected tiebreaker) in <1s/gameType.
const NO_BIAS_TOLERANCE = 0.04;

// Arbitrary uint256 -- reusable across properties needing random seeds.
const MAX_UINT256 = 2n ** 256n - 1n;
const seedArb = fc.bigInt({ min: 0n, max: MAX_UINT256 });

describe('GameResolver -- properties', () => {
  // Deployed resolver ONCE. All properties read from the same contract.
  let resolver: Awaited<ReturnType<typeof deployResolver>>;

  before(async () => {
    resolver = await deployResolver();
  });

  // --- INV-Domain ---------------------------------------------------------

  describe('INV-Domain (property)', () => {
    it('winner in {1, 2} for every (gameType in {0,1,2,5}, seed)', async () => {
      const gameTypeArb = fc.constantFrom(
        GameType.CoinFlip,
        GameType.Dice,
        GameType.HigherLower,
        GameType.RockPaperScissors,
      );

      await fc.assert(
        fc.asyncProperty(gameTypeArb, seedArb, async (gameType, seed) => {
          const winner = await resolver.read.resolve([gameType, seed]);
          return winner === 1 || winner === 2;
        }),
        { numRuns: NUM_RUNS_DOMAIN, endOnFailure: true },
      );
    });
  });

  // --- INV-NoBias ---------------------------------------------------------

  describe('INV-NoBias (statistical)', () => {
    for (const [name, gameType] of [
      ['CoinFlip', GameType.CoinFlip],
      ['Dice', GameType.Dice],
      ['HigherLower', GameType.HigherLower],
    ] as const) {
      it(`${name}: P(P1 win) in [0.5 +/- ${NO_BIAS_TOLERANCE}] over ${NO_BIAS_SAMPLES} random seeds`, async () => {
        let p1Wins = 0;

        for (let i = 0; i < NO_BIAS_SAMPLES; i++) {
          // Uniform pseudo-random seed in [0, 2^256). We use crypto-grade
          // randomness: any bias in Math.random() distorts the test.
          const seed = randomUint256();
          const winner = await resolver.read.resolve([gameType, seed]);
          if (winner === 1) p1Wins++;
        }

        const p1Rate = p1Wins / NO_BIAS_SAMPLES;
        assert.ok(
          Math.abs(p1Rate - 0.5) < NO_BIAS_TOLERANCE,
          `${name}: P(P1 win)=${p1Rate.toFixed(4)} outside band [${0.5 - NO_BIAS_TOLERANCE}, ${0.5 + NO_BIAS_TOLERANCE}] (P1 wins: ${p1Wins}/${NO_BIAS_SAMPLES}). ` +
            `Possible causes: off-by-one in modulus, misdirected tiebreaker, overlapping bit allocation.`,
        );
      });
    }
  });

  // RPS has 3 outcomes; INV-NoBias above only checks P(P1 win) ≈ 0.5,
  // which is meaningless for RPS. Use the shared RockPaperScissorsPlugin
  // as the oracle to check that both P1 and P2 each win ~50% of the time
  // (ties are impossible — distinctPair guarantees p1Val !== p2Val mod 3).
  describe('INV-NoBias/RPS (statistical)', () => {
    it('RPS: P(P1 win) ≈ 0.5 over random seeds (shared plugin oracle)', async () => {
      const rpsPlugin = new RockPaperScissorsPlugin();
      let p1Wins = 0;

      for (let i = 0; i < NO_BIAS_SAMPLES; i++) {
        const seed = randomUint256();
        const [p1Val, p2Val] = toAssignment(
          await resolver.read.getAssignment([GameType.RockPaperScissors, seed]),
        );
        // Delegate to the shared plugin — keeps test in sync with the contract.
        // toAssignment returns number; plugin expects bigint — coerce.
        const expectedSide = rpsPlugin.winnerFromAssignment(seed, BigInt(p1Val), BigInt(p2Val));
        const expectedWinner = expectedSide === 'p1' ? 1 : 2;
        const actualWinner = await resolver.read.resolve([GameType.RockPaperScissors, seed]);
        assert.strictEqual(
          actualWinner,
          expectedWinner,
          `RPS: plugin oracle disagrees with contract for seed=${seed}`,
        );
        if (actualWinner === 1) p1Wins++;
      }

      const p1Rate = p1Wins / NO_BIAS_SAMPLES;
      assert.ok(
        Math.abs(p1Rate - 0.5) < NO_BIAS_TOLERANCE,
        `RPS: P(P1 win)=${p1Rate.toFixed(4)} outside band [${0.5 - NO_BIAS_TOLERANCE}, ${0.5 + NO_BIAS_TOLERANCE}]. ` +
          `Possible causes: cyclic mod-3 bias, incorrect distinctPair.`,
      );
    });
  });

  // --- INV-NoTie (exhaustive) ---------------------------------------------
  // Checks that getAssignment always returns distinct values for every
  // game type across a large deterministic seed space. Directly validates
  // the _distinctPair / _coinFlipAssignment contract logic.

  describe('INV-NoTie (exhaustive)', () => {
    it('p1Value != p2Value for every seed in [0..9999] and every gameType', async () => {
      const gameTypes = [
        GameType.CoinFlip,
        GameType.Dice,
        GameType.HigherLower,
        GameType.RockPaperScissors,
      ];
      for (const gameType of gameTypes) {
        for (let s = 0n; s < 10000n; s++) {
          const [p1, p2] = toAssignment(await resolver.read.getAssignment([gameType, s]));
          assert.notEqual(
            Number(p1),
            Number(p2),
            `${gameType} seed=${s}: p1Value (${p1}) must differ from p2Value (${p2})`,
          );
        }
      }
    });
  });

  // --- INV-WinnerFromPair (property) --------------------------------------
  // Confirms that resolve() returns exactly the player dictated by the
  // assignment: higher value wins (dice/higherLower), the holder wins
  // (coin flip).

  describe('INV-WinnerFromPair (property)', () => {
    it('resolve returns the winner derived from getAssignment for all (gameType, seed)', async () => {
      const gameTypeArb = fc.constantFrom(
        GameType.CoinFlip,
        GameType.Dice,
        GameType.HigherLower,
        GameType.RockPaperScissors,
      );

      await fc.assert(
        fc.asyncProperty(gameTypeArb, seedArb, async (gameType, seed) => {
          const [p1Val, p2Val] = toAssignment(await resolver.read.getAssignment([gameType, seed]));
          const winner = await resolver.read.resolve([gameType, seed]);

          if (gameType === GameType.CoinFlip) {
            // CoinFlip: the player whose assigned side matches the face wins.
            const face = Number(seed % 2n);
            return (Number(p1Val) === face ? 1 : 2) === winner;
          }
          if (gameType === GameType.RockPaperScissors) {
            // Delegate to the shared RPS plugin — keeps the test in sync
            // with the contract's implementation (avoids oracle/impl coupling).
            // toAssignment returns number; plugin expects bigint — coerce.
            const rpsPlugin = new RockPaperScissorsPlugin();
            const side = rpsPlugin.winnerFromAssignment(seed, BigInt(p1Val), BigInt(p2Val));
            return (side === 'p1' ? 1 : 2) === winner;
          }
          // Dice / HigherLower: higher value wins.
          return (Number(p1Val) > Number(p2Val) ? 1 : 2) === winner;
        }),
        { numRuns: 2000, endOnFailure: true },
      );
    });
  });

  // --- INV-CoinFlipFace (property) ----------------------------------------
  // Independent cross-check: the face from the seed must always equal the
  // winner's assigned side. If this fails, getAssignment and resolve disagree.

  describe('INV-CoinFlipFace (property)', () => {
    it('the face that comes up always equals the winner side', async () => {
      await fc.assert(
        fc.asyncProperty(seedArb, async (seed) => {
          const [p1Side, p2Side] = toAssignment(
            await resolver.read.getAssignment([GameType.CoinFlip, seed]),
          );
          const winner = await resolver.read.resolve([GameType.CoinFlip, seed]);
          const face = Number(seed % 2n);

          if (winner === 1) {
            return Number(p1Side) === face;
          }
          return Number(p2Side) === face;
        }),
        { numRuns: 2000, endOnFailure: true },
      );
    });
  });

  // --- INV-Determinism (property) -----------------------------------------
  // The pure contract must yield identical results for identical inputs.

  describe('INV-Determinism (property)', () => {
    it('same (gameType, seed) yields identical winner and assignment every call', async () => {
      const gameTypeArb = fc.constantFrom(
        GameType.CoinFlip,
        GameType.Dice,
        GameType.HigherLower,
        GameType.RockPaperScissors,
      );

      await fc.assert(
        fc.asyncProperty(gameTypeArb, seedArb, async (gameType, seed) => {
          const [p1a, p2a] = toAssignment(await resolver.read.getAssignment([gameType, seed]));
          const w1 = await resolver.read.resolve([gameType, seed]);
          const [p1b, p2b] = toAssignment(await resolver.read.getAssignment([gameType, seed]));
          const w2 = await resolver.read.resolve([gameType, seed]);
          return p1a === p1b && p2a === p2b && w1 === w2;
        }),
        { numRuns: 2000, endOnFailure: true },
      );
    });
  });

  // --- INV-DomainGuard ----------------------------------------------------

  describe('INV-DomainGuard (property)', () => {
    it('gameType outside the instant set reverts with InvalidGameType', async () => {
      // Derive invalid set from the single source of truth: all valid instant game types.
      // Adding a new instant game to INSTANT_GAME_TYPES auto-excludes it from this property.
      const validInstantSet: ReadonlySet<number> = new Set<number>(INSTANT_GAME_TYPES);
      const allInRange = fc.integer({ min: 3, max: 255 });
      const invalidGameTypeArb = allInRange.filter((gt) => !validInstantSet.has(gt));

      await fc.assert(
        fc.asyncProperty(invalidGameTypeArb, seedArb, async (gameType, seed) => {
          try {
            await resolver.read.resolve([gameType, seed]);
            return false; // unreachable: must have reverted
          } catch (err) {
            return matchesCustomError(err, 'InvalidGameType');
          }
        }),
        { numRuns: NUM_RUNS_DOMAIN_GUARD, endOnFailure: true },
      );
    });
  });
});

// --- Helpers ------------------------------------------------------------

async function deployResolver() {
  const { viem } = await network.create();
  return viem.deployContract('GameResolver');
}

/**
 * Generates a uniform uint256 using crypto.getRandomValues. Math.random()
 * is not uniform bit-by-bit and may skew the bias test.
 */
function randomUint256(): bigint {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let acc = 0n;
  for (const byte of bytes) {
    acc = (acc << 8n) | BigInt(byte);
  }
  return acc;
}

/**
 * Verifies that a reverted error corresponds exactly to the custom error
 * `errorName`.
 *
 * Dual strategy:
 *   1. **Structured** -- viem decodes custom errors to `err.cause.data.errorName`
 *      when the ABI is available. Exact match, robust to renames.
 *   2. **Fallback regex with word boundary** -- if structured decoding
 *      is unavailable (RPC raw, ABI reload), regex \bErrorName\b avoids
 *      false positives against future errors with similar prefix (e.g. adding
 *      `InvalidGameTypeForTier` must not match as `InvalidGameType`).
 *
 * Without this, `message.includes('InvalidGameType')` would pass with any custom
 * error containing the substring -- silent failure if the contract evolves.
 */
function matchesCustomError(err: unknown, errorName: string): boolean {
  const decoded = (err as { cause?: { data?: { errorName?: string } } }).cause?.data?.errorName;
  if (decoded !== undefined) return decoded === errorName;
  const message = (err as Error).message;
  return new RegExp(`\\b${errorName}\\b`).test(message);
}
