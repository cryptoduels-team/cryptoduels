import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { toAssignment } from './helpers/assignment.js';
import { GameType } from './helpers/constants.js';

/**
 * Example-based tests for `GameResolver.sol`. All games use disjoint pairs
 * by construction -- no ties exist.
 *
 * Property tests live in `contracts/test/invariants/resolver.property.test.ts`.
 * `contracts/test/game-parity.test.ts` keeps the contract and shared package
 * in lockstep.
 */

describe('GameResolver (example-based)', () => {
  async function deploy() {
    const { viem } = await network.create();
    const resolver = await viem.deployContract('GameResolver');
    return { resolver };
  }

  // --- CoinFlip ------------------------------------------------------

  describe('CoinFlip (gameType 0)', () => {
    it('seed=0 -> player 1 wins (bit 8 = 0)', async () => {
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.CoinFlip, 0n]);
      assert.equal(winner, 1);
    });

    it('seed=42 -> player 1 wins (bit 8 = 0)', async () => {
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.CoinFlip, 42n]);
      assert.equal(winner, 1);
    });

    it('seed=1 -> player 1 wins (bit 8 = 0, changed from old tie-break)', async () => {
      // Old code used seed % 2 (gave 2). New code uses (seed >> 8) % 2 = 0 -> 1
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.CoinFlip, 1n]);
      assert.equal(winner, 1);
    });

    it('seed=7 -> player 1 wins (bit 8 = 0, changed from old tie-break)', async () => {
      // Old code used seed % 2 (gave 2). New code uses (seed >> 8) % 2 = 0 -> 1
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.CoinFlip, 7n]);
      assert.equal(winner, 1);
    });

    it('seed=256 -> player 2 wins (bit 8 = 1)', async () => {
      // (256 >> 8) = 1, 1 % 2 = 1 -> 2
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.CoinFlip, 256n]);
      assert.equal(winner, 2);
    });

    it('seed=512 -> player 1 wins (bit 8 = 0)', async () => {
      // (512 >> 8) = 2, 2 % 2 = 0 -> 1
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.CoinFlip, 512n]);
      assert.equal(winner, 1);
    });

    it('large seed (2^255) -> player 1 wins', async () => {
      // (2^255 >> 8) % 2 = 2^247 % 2 = 0 -> 1
      const { resolver } = await deploy();
      const seed = 2n ** 255n;
      const winner = await resolver.read.resolve([GameType.CoinFlip, seed]);
      assert.equal(winner, 1);
    });

    it('max uint256 -> player 2 wins', async () => {
      // (2^256 - 1 >> 8) = 2^248 - 1 (odd) % 2 = 1 -> 2
      const { resolver } = await deploy();
      const seed = 2n ** 256n - 1n;
      const winner = await resolver.read.resolve([GameType.CoinFlip, seed]);
      assert.equal(winner, 2);
    });

    it('getAssignment: winner is always the holder of the face', async () => {
      const { resolver } = await deploy();
      for (let s = 0n; s <= 20n; s++) {
        const [p1Value, p2Value] = toAssignment(
          await resolver.read.getAssignment([GameType.CoinFlip, s]),
        );
        const winner = await resolver.read.resolve([GameType.CoinFlip, s]);
        const face = s % 2n;
        const holder = (s >> 8n) % 2n;
        if (holder === 0n) {
          assert.equal(winner, 1, `seed=${s}: holder is P1, winner must be 1`);
          assert.equal(
            Number(p1Value),
            Number(face),
            `seed=${s}: P1 value must equal face ${face}`,
          );
        } else {
          assert.equal(winner, 2, `seed=${s}: holder is P2, winner must be 2`);
          assert.equal(
            Number(p2Value),
            Number(face),
            `seed=${s}: P2 value must equal face ${face}`,
          );
        }
        assert.notEqual(Number(p1Value), Number(p2Value), `seed=${s}: values must be distinct`);
      }
    });

    it('mass disjointness: p1Value != p2Value for 200 consecutive seeds', async () => {
      const { resolver } = await deploy();
      for (let s = 0n; s < 200n; s++) {
        const [p1V, p2V] = toAssignment(await resolver.read.getAssignment([GameType.CoinFlip, s]));
        assert.notEqual(Number(p1V), Number(p2V), `seed=${s}: must be distinct`);
        const winner = await resolver.read.resolve([GameType.CoinFlip, s]);
        assert.ok(winner === 1 || winner === 2, `seed=${s}: winner must be 1 or 2`);
      }
    });
  });

  // --- Dice ---------------------------------------------------------

  describe('Dice (gameType 1)', () => {
    it('seed=0 -> distinct pair (0,1) -> player 2 wins', async () => {
      // _distinctPair(0, 6): pairs=30, n=0, first=0, second=1 -> (0, 1)
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.Dice, 0n]);
      assert.equal(winner, 2);
      const [p1V, p2V] = toAssignment(await resolver.read.getAssignment([GameType.Dice, 0n]));
      assert.equal(Number(p1V), 0);
      assert.equal(Number(p2V), 1);
    });

    it('seed=5 -> distinct pair (1,0) -> player 1 wins', async () => {
      // _distinctPair(5, 6): pairs=30, n=5, first=1, second=0 -> (1, 0)
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.Dice, 5n]);
      assert.equal(winner, 1);
      const [p1V, p2V] = toAssignment(await resolver.read.getAssignment([GameType.Dice, 5n]));
      assert.equal(Number(p1V), 1);
      assert.equal(Number(p2V), 0);
    });

    it('seed=29 -> last before wrap (5,4) -> player 1 wins', async () => {
      // _distinctPair(29, 6): n=29, first=5, second=4 -> (5, 4)
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.Dice, 29n]);
      assert.equal(winner, 1);
      const [p1V, p2V] = toAssignment(await resolver.read.getAssignment([GameType.Dice, 29n]));
      assert.equal(Number(p1V), 5);
      assert.equal(Number(p2V), 4);
    });

    it('seed=30 -> wraps to (0,1) -> player 2 wins', async () => {
      // _distinctPair(30, 6): n=0, first=0, second=1 -> (0, 1)
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.Dice, 30n]);
      assert.equal(winner, 2);
    });

    it('mass disjointness: p1Value != p2Value for 300 consecutive seeds', async () => {
      const { resolver } = await deploy();
      for (let s = 0n; s < 300n; s++) {
        const [p1V, p2V] = toAssignment(await resolver.read.getAssignment([GameType.Dice, s]));
        assert.notEqual(Number(p1V), Number(p2V), `seed=${s}: distinct pair failed`);
        const winner = await resolver.read.resolve([GameType.Dice, s]);
        assert.ok(winner === 1 || winner === 2, `seed=${s}: winner must be 1 or 2`);
        const expected = Number(p1V) > Number(p2V) ? 1 : 2;
        assert.equal(winner, expected, `seed=${s}: winner must match pair`);
      }
    });
  });

  // --- HigherLower ---------------------------------------------------

  describe('HigherLower (gameType 2)', () => {
    it('seed=0 -> distinct pair (0,1) -> player 2 wins', async () => {
      // _distinctPair(0, 100): pairs=9900, n=0, first=0, second=1 -> (0, 1)
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.HigherLower, 0n]);
      assert.equal(winner, 2);
      const [p1V, p2V] = toAssignment(
        await resolver.read.getAssignment([GameType.HigherLower, 0n]),
      );
      assert.equal(Number(p1V), 0);
      assert.equal(Number(p2V), 1);
    });

    it('seed=99 -> distinct pair (1,0) -> player 1 wins', async () => {
      // _distinctPair(99, 100): pairs=9900, n=99, first=99/99=1, second=99%99=0, 0<1 -> no inc. (1, 0)
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([GameType.HigherLower, 99n]);
      assert.equal(winner, 1);
      const [p1V, p2V] = toAssignment(
        await resolver.read.getAssignment([GameType.HigherLower, 99n]),
      );
      assert.equal(Number(p1V), 1);
      assert.equal(Number(p2V), 0);
    });

    it('mass disjointness: p1Value != p2Value for 1000 consecutive seeds', async () => {
      const { resolver } = await deploy();
      for (let s = 0n; s < 1000n; s++) {
        const [p1V, p2V] = toAssignment(
          await resolver.read.getAssignment([GameType.HigherLower, s]),
        );
        assert.notEqual(Number(p1V), Number(p2V), `seed=${s}: distinct pair failed`);
        const winner = await resolver.read.resolve([GameType.HigherLower, s]);
        assert.ok(winner === 1 || winner === 2, `seed=${s}: winner must be 1 or 2`);
        const expected = Number(p1V) > Number(p2V) ? 1 : 2;
        assert.equal(winner, expected, `seed=${s}: winner must match pair`);
      }
    });
  });

  // --- Rock-Paper-Scissors (gameType 5) ------------------------------

  describe('Rock-Paper-Scissors (gameType 5)', () => {
    it('seed=0 -> _distinctPair(0,3) = (0,1) -> player 2 wins (paper beats rock)', async () => {
      // (0-1+3)%3 = 2 != 1 => player 2 wins
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([5, 0n]);
      assert.equal(winner, 2);
      const [p1V, p2V] = toAssignment(await resolver.read.getAssignment([5, 0n]));
      assert.equal(Number(p1V), 0);
      assert.equal(Number(p2V), 1);
    });

    it('seed=3 -> _distinctPair(3,3) = (1,2) -> player 2 wins (paper vs scissors, (1+3-2)%3=2!=1)', async () => {
      // pairs=6, n=3, first=1, second=2 => (1,2) = (paper, scissors)
      // (1+3-2)%3 = 2, != 1 => player 2 wins
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([5, 3n]);
      assert.equal(winner, 2);
      const [p1V, p2V] = toAssignment(await resolver.read.getAssignment([5, 3n]));
      assert.equal(Number(p1V), 1);
      assert.equal(Number(p2V), 2);
    });

    it('seed=4 -> _distinctPair(4,3) = (2,0) -> player 2 wins (scissors vs rock, player 2 holds rock)', async () => {
      // pairs=6, n=4, first=2, second=0, 0<2 no inc => (2,0) = (scissors, rock)
      // (2+3-0)%3 = 2 != 1 => player 2 wins
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([5, 4n]);
      assert.equal(winner, 2);
    });

    it('seed=5 -> _distinctPair(5,3) = (2,1) -> player 1 wins (scissors beats paper)', async () => {
      // pairs=6, n=5, first=2, second=1, 1<2 no inc => (2,1) = (scissors, paper)
      // (2-1+3)%3 = 1 => player 1 wins
      const { resolver } = await deploy();
      const winner = await resolver.read.resolve([5, 5n]);
      assert.equal(winner, 1);
    });

    it('mass disjointness: p1Value != p2Value for 200 consecutive seeds', async () => {
      const { resolver } = await deploy();
      for (let s = 0n; s < 200n; s++) {
        const [p1V, p2V] = toAssignment(await resolver.read.getAssignment([5, s]));
        assert.notEqual(Number(p1V), Number(p2V), `seed=${s}: distinct pair failed`);
        const winner = await resolver.read.resolve([5, s]);
        assert.ok(winner === 1 || winner === 2, `seed=${s}: winner must be 1 or 2`);
        const expected = (Number(p1V) - Number(p2V) + 3) % 3 === 1 ? 1 : 2;
        assert.equal(winner, expected, `seed=${s}: winner must match pair`);
      }
    });
  });

  // --- Invalid Game Type ---------------------------------------------

  describe('Invalid game type', () => {
    it('reverts with InvalidGameType for type 3', async () => {
      const { resolver } = await deploy();
      await assert.rejects(resolver.read.resolve([3, 0n]), (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('InvalidGameType'),
          `Expected InvalidGameType error, got: ${(err as Error).message}`,
        );
        return true;
      });
    });

    it('reverts with InvalidGameType for type 255', async () => {
      const { resolver } = await deploy();
      await assert.rejects(resolver.read.resolve([255, 0n]), (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('InvalidGameType'),
          `Expected InvalidGameType error, got: ${(err as Error).message}`,
        );
        return true;
      });
    });
  });
});
