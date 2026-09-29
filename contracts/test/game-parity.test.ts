import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GameType } from '@cryptoduels/shared/types/duel';
import { createDefaultRegistry } from '@cryptoduels/shared/types/game-plugin';
import { network } from 'hardhat';
import { toAssignment } from './helpers/assignment.js';

const P1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const P2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;

/**
 * Deterministic boundary seeds for parity tests.
 * Covers uint256 extremes and cases that exercise every bit path.
 */
const BOUNDARY_SEEDS = [
  0n, // all bits zero
  1n, // first low bit set
  2n ** 128n - 1n, // large midpoint value
  2n ** 256n - 1n, // max uint256 (all bits one)
];

/**
 * Generate a range of deterministic seeds for mass coverage.
 * Step 257 (prime) avoids alignment with mod-30 and mod-9900 boundaries.
 */
function generateDeterministicSeeds(count: number): bigint[] {
  const seeds: bigint[] = [];
  for (let i = 0; i < count; i++) {
    seeds.push(BigInt(i * 257));
  }
  return [...new Set(seeds)].sort((a, b) => (a < b ? -1 : 1));
}

/**
 * Maps on-chain winner (1|2) to the winning player address.
 */
function playerAddress(winner: unknown): `0x${string}` {
  if (winner !== 1 && winner !== 2) {
    throw new Error(`on-chain winner must be 1 or 2, got ${String(winner)}`);
  }
  return winner === 1 ? P1 : P2;
}

describe('GameResolver to GamePlugin parity', () => {
  async function deploy() {
    const { viem } = await network.create();
    const resolver = await viem.deployContract('GameResolver');
    return { resolver };
  }

  // --- Coin Flip parity ---

  describe('CoinFlip parity (gameType 0)', () => {
    it('winner agrees between chain and TS (boundary seeds)', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      for (const seed of BOUNDARY_SEEDS) {
        const onChain = await resolver.read.resolve([GameType.COIN_FLIP, seed]);
        const tsResult = registry.resolve(GameType.COIN_FLIP, seed, P1, P2);
        const expected = playerAddress(onChain);

        assert.ok(
          onChain === 1 || onChain === 2,
          `on-chain winner must be 1 or 2, got ${onChain} for seed=${seed}`,
        );
        assert.equal(tsResult, expected, `seed ${seed}: TS result must match on-chain`);
      }
    });

    it('getAssignment agrees between chain and TS (boundary seeds)', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      for (const seed of BOUNDARY_SEEDS) {
        const [chainP1, chainP2] = toAssignment(
          await resolver.read.getAssignment([GameType.COIN_FLIP, seed]),
        );
        const [tsP1, tsP2] = registry.getAssignment(GameType.COIN_FLIP, seed);

        assert.equal(chainP1, Number(tsP1), `seed=${seed}: chain P1 value must match TS`);
        assert.equal(chainP2, Number(tsP2), `seed=${seed}: chain P2 value must match TS`);
        assert.notEqual(chainP1, chainP2, `seed=${seed}: chain values must be distinct`);
        assert.notEqual(Number(tsP1), Number(tsP2), `seed=${seed}: TS values must be distinct`);
      }
    });

    it('coin flip consistency: winner is always the holder of the face', async () => {
      const { resolver } = await deploy();

      for (const seed of BOUNDARY_SEEDS) {
        const winner = await resolver.read.resolve([GameType.COIN_FLIP, seed]);
        const [p1Value, _p2Value] = toAssignment(
          await resolver.read.getAssignment([GameType.COIN_FLIP, seed]),
        );
        const face = Number(seed % 2n);

        if (Number(p1Value) === face) {
          assert.equal(winner, 1, `seed=${seed}: P1 holds face, P1 must win`);
        } else {
          assert.equal(winner, 2, `seed=${seed}: P2 holds face, P2 must win`);
        }
      }
    });
  });

  // --- Dice parity ---

  describe('Dice parity (gameType 1)', () => {
    it('winner agrees between chain and TS (boundary seeds)', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      for (const seed of BOUNDARY_SEEDS) {
        const onChain = await resolver.read.resolve([GameType.DICE, seed]);
        const tsResult = registry.resolve(GameType.DICE, seed, P1, P2);
        const expected = playerAddress(onChain);

        assert.equal(tsResult, expected, `seed ${seed}: Dice result must match on-chain`);
      }
    });

    it('getAssignment agrees between chain and TS (boundary seeds)', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      for (const seed of BOUNDARY_SEEDS) {
        const [chainP1, chainP2] = toAssignment(
          await resolver.read.getAssignment([GameType.DICE, seed]),
        );
        const [tsP1, tsP2] = registry.getAssignment(GameType.DICE, seed);

        assert.equal(chainP1, Number(tsP1), `seed=${seed}: chain P1 value must match TS`);
        assert.equal(chainP2, Number(tsP2), `seed=${seed}: chain P2 value must match TS`);
        assert.notEqual(chainP1, chainP2, `seed=${seed}: chain values must be distinct`);
      }
    });
  });

  // --- HigherLower parity ---

  describe('HigherLower parity (gameType 2)', () => {
    it('winner agrees between chain and TS (boundary seeds)', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      for (const seed of BOUNDARY_SEEDS) {
        const onChain = await resolver.read.resolve([GameType.HIGHER_LOWER, seed]);
        const tsResult = registry.resolve(GameType.HIGHER_LOWER, seed, P1, P2);
        const expected = playerAddress(onChain);

        assert.equal(tsResult, expected, `seed ${seed}: HigherLower result must match on-chain`);
      }
    });

    it('getAssignment agrees between chain and TS (boundary seeds)', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      for (const seed of BOUNDARY_SEEDS) {
        const [chainP1, chainP2] = toAssignment(
          await resolver.read.getAssignment([GameType.HIGHER_LOWER, seed]),
        );
        const [tsP1, tsP2] = registry.getAssignment(GameType.HIGHER_LOWER, seed);

        assert.equal(chainP1, Number(tsP1), `seed=${seed}: chain P1 value must match TS`);
        assert.equal(chainP2, Number(tsP2), `seed=${seed}: chain P2 value must match TS`);
        assert.notEqual(chainP1, chainP2, `seed=${seed}: chain values must be distinct`);
      }
    });
  });

  // --- Rock-Paper-Scissors parity (gameType 5) ---

  describe('Rock-Paper-Scissors parity (gameType 5)', () => {
    it('winner agrees between chain and TS (boundary seeds)', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      for (const seed of BOUNDARY_SEEDS) {
        const onChain = await resolver.read.resolve([GameType.ROCK_PAPER_SCISSORS, seed]);
        const tsResult = registry.resolve(GameType.ROCK_PAPER_SCISSORS, seed, P1, P2);
        const expected = playerAddress(onChain);

        assert.equal(tsResult, expected, `seed ${seed}: RPS result must match on-chain`);
      }
    });

    it('getAssignment agrees between chain and TS (boundary seeds)', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      for (const seed of BOUNDARY_SEEDS) {
        const [chainP1, chainP2] = toAssignment(
          await resolver.read.getAssignment([GameType.ROCK_PAPER_SCISSORS, seed]),
        );
        const [tsP1, tsP2] = registry.getAssignment(GameType.ROCK_PAPER_SCISSORS, seed);

        assert.equal(chainP1, Number(tsP1), `seed=${seed}: chain P1 value must match TS`);
        assert.equal(chainP2, Number(tsP2), `seed=${seed}: chain P2 value must match TS`);
        assert.notEqual(chainP1, chainP2, `seed=${seed}: chain values must be distinct`);
      }
    });
  });

  // --- Mass parity test ---

  describe('Parity across deterministic seeds', () => {
    const seeds = generateDeterministicSeeds(200);

    it('on-chain and TS agree on all gameTypes across all seeds', async () => {
      const { resolver } = await deploy();
      const registry = createDefaultRegistry();

      const gameTypes = [
        GameType.COIN_FLIP,
        GameType.DICE,
        GameType.HIGHER_LOWER,
        GameType.ROCK_PAPER_SCISSORS,
      ];
      let checked = 0;

      for (const seed of seeds) {
        for (const gameType of gameTypes) {
          const onChain = await resolver.read.resolve([gameType, seed]);
          const tsResult = registry.resolve(gameType, seed, P1, P2);
          const expected = playerAddress(onChain);

          assert.equal(
            tsResult,
            expected,
            `parity mismatch: gameType=${gameType} seed=${seed} onChain=${onChain} ts=${tsResult} expected=${expected}`,
          );

          assert.ok(
            onChain === 1 || onChain === 2,
            `winner must be 1 or 2, got ${onChain} for gameType=${gameType} seed=${seed}`,
          );

          // getAssignment parity
          const [chainP1, chainP2] = toAssignment(
            await resolver.read.getAssignment([gameType, seed]),
          );
          const [tsP1, tsP2] = registry.getAssignment(gameType, seed);

          assert.equal(
            chainP1,
            Number(tsP1),
            `assignment P1 mismatch: gameType=${gameType} seed=${seed}`,
          );
          assert.equal(
            chainP2,
            Number(tsP2),
            `assignment P2 mismatch: gameType=${gameType} seed=${seed}`,
          );
          assert.notEqual(
            chainP1,
            chainP2,
            `chain must be distinct: gameType=${gameType} seed=${seed}`,
          );

          checked++;
        }
      }

      assert.ok(checked >= 100, `Expected at least 100 checks, got ${checked}`);
    });
  });
});
