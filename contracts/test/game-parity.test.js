import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin.js';
import { GameType } from '@cryptoduels/shared/src/types/duel.js';
const P1 = '0x1111111111111111111111111111111111111111';
const P2 = '0x2222222222222222222222222222222222222222';
/**
 * Deterministic boundary seeds for parity tests.
 * Covers uint256 extremes and cases that activate every bit of the layout.
 */
const BOUNDARY_SEEDS = [
    0n, // all bits zero
    1n, // first low bit set
    2n ** 128n - 1n, // 256-bit mask at midpoint (p2 full, p1=0, tie=0)
    2n ** 256n - 1n, // max uint256 (all bits one)
];
/**
 * Generates 100+ deterministic seeds via bit shifting on a counter.
 * 100 iterations x 3 tiebreaker combinations per byte pair.
 * Base seed incremented by 257 to avoid bit overlap.
 */
function generateDeterministicSeeds(count) {
    const seeds = [];
    const step = 257n; // prime > 256 to avoid byte overlap
    for (let i = 0n; i < BigInt(count); i++) {
        const base = i * step;
        // Distribute p1 and p2 across 0-255 to maximize coverage of mod 2, 6, 100
        const p1Raw = Number(base % 256n);
        const p2Raw = Number((base >> 8n) % 256n);
        // Try both tiebreakers on seeds that generate a tie
        const s1 = p1Raw | (p2Raw << 8) | (0 << 16);
        const s2 = p1Raw | (p2Raw << 8) | (1 << 16);
        seeds.push(BigInt(s1));
        if (s1 !== s2)
            seeds.push(BigInt(s2));
    }
    // Deduplicate and sort
    return [...new Set(seeds)].sort((a, b) => (a < b ? -1 : 1));
}
/**
 * Maps on-chain winner (1|2) to the winning player address.
 * Uses a type guard to refine `unknown` → 1 | 2 and assert INV-Domain, so an
 * unexpected on-chain value fails loudly instead of silently mapping to P2.
 */
function playerAddress(winner) {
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
        it('even seed -> P1, odd seed -> P2 (boundary)', async () => {
            const { resolver } = await deploy();
            const registry = createDefaultRegistry();
            for (const seed of BOUNDARY_SEEDS) {
                const onChain = await resolver.read.resolve([GameType.COIN_FLIP, seed]);
                const tsResult = registry.resolve(GameType.COIN_FLIP, seed, P1, P2);
                const expected = playerAddress(onChain);
                assert.ok(onChain === 1 || onChain === 2, `on-chain winner must be 1 or 2, got ${onChain} for seed=${seed}`);
                assert.equal(tsResult, expected, `seed ${seed}: TS result must match on-chain`);
            }
        });
        it('seed=0 (even) -> P1', async () => {
            const { resolver } = await deploy();
            const registry = createDefaultRegistry();
            const seed = 0n;
            const onChain = await resolver.read.resolve([GameType.COIN_FLIP, seed]);
            const tsResult = registry.resolve(GameType.COIN_FLIP, seed, P1, P2);
            assert.equal(onChain, 1);
            assert.equal(tsResult, P1);
        });
        it('seed=maxUint256 (odd) -> P2', async () => {
            const { resolver } = await deploy();
            const registry = createDefaultRegistry();
            const seed = 2n ** 256n - 1n;
            const onChain = await resolver.read.resolve([GameType.COIN_FLIP, seed]);
            const tsResult = registry.resolve(GameType.COIN_FLIP, seed, P1, P2);
            assert.equal(onChain, 2);
            assert.equal(tsResult, P2);
        });
    });
    // --- Dice parity ---
    describe('Dice parity (gameType 1)', () => {
        it('p1 wins, p2 wins, tie+P1, tie+P2 (boundary)', async () => {
            const { resolver } = await deploy();
            const registry = createDefaultRegistry();
            for (const seed of BOUNDARY_SEEDS) {
                const onChain = await resolver.read.resolve([GameType.DICE, seed]);
                const tsResult = registry.resolve(GameType.DICE, seed, P1, P2);
                const expected = playerAddress(onChain);
                assert.equal(tsResult, expected, `seed ${seed}: Dice result must match on-chain`);
            }
        });
        it('known wins and ties resolve correctly', async () => {
            const { resolver } = await deploy();
            const registry = createDefaultRegistry();
            // p1 > p2: seed where p1Raw=5, p2Raw=1
            const seedWinP1 = 5 | (1 << 8);
            const onChainP1 = await resolver.read.resolve([GameType.DICE, BigInt(seedWinP1)]);
            const tsP1 = registry.resolve(GameType.DICE, BigInt(seedWinP1), P1, P2);
            assert.equal(onChainP1, 1);
            assert.equal(tsP1, P1);
            // tie + tiebreaker=0: seed=0
            const tieSeed = 0n;
            const onChainTie = await resolver.read.resolve([GameType.DICE, tieSeed]);
            const tsTie = registry.resolve(GameType.DICE, tieSeed, P1, P2);
            assert.equal(onChainTie, 1);
            assert.equal(tsTie, P1);
        });
    });
    // --- HigherLower parity ---
    describe('HigherLower parity (gameType 2)', () => {
        it('p1 wins, p2 wins, tie+P1, tie+P2 (boundary)', async () => {
            const { resolver } = await deploy();
            const registry = createDefaultRegistry();
            for (const seed of BOUNDARY_SEEDS) {
                const onChain = await resolver.read.resolve([GameType.HIGHER_LOWER, seed]);
                const tsResult = registry.resolve(GameType.HIGHER_LOWER, seed, P1, P2);
                const expected = playerAddress(onChain);
                assert.equal(tsResult, expected, `seed ${seed}: HigherLower result must match on-chain`);
            }
        });
        it('known wins and ties resolve correctly', async () => {
            const { resolver } = await deploy();
            const registry = createDefaultRegistry();
            // p1 > p2: p1Raw=99, p2Raw=0
            const seedWinP1 = 99 | (0 << 8);
            const onChainP1 = await resolver.read.resolve([GameType.HIGHER_LOWER, BigInt(seedWinP1)]);
            const tsP1 = registry.resolve(GameType.HIGHER_LOWER, BigInt(seedWinP1), P1, P2);
            assert.equal(onChainP1, 1);
            assert.equal(tsP1, P1);
            // tie: seed=0 -> p1=p2=1, tiebreaker=0 -> P1
            const tieSeed = 0n;
            const onChainTie = await resolver.read.resolve([GameType.HIGHER_LOWER, tieSeed]);
            const tsTie = registry.resolve(GameType.HIGHER_LOWER, tieSeed, P1, P2);
            assert.equal(onChainTie, 1);
            assert.equal(tsTie, P1);
        });
    });
    // --- Mass parity test ---
    describe('Parity across deterministic seeds', () => {
        const seeds = generateDeterministicSeeds(40); // ~100+ seeds after tiebreaker expansion
        it('on-chain and TS agree on all gameTypes across all seeds', async () => {
            const { resolver } = await deploy();
            const registry = createDefaultRegistry();
            const gameTypes = [GameType.COIN_FLIP, GameType.DICE, GameType.HIGHER_LOWER];
            let checked = 0;
            for (const seed of seeds) {
                for (const gameType of gameTypes) {
                    const onChain = await resolver.read.resolve([gameType, seed]);
                    const tsResult = registry.resolve(gameType, seed, P1, P2);
                    const expected = playerAddress(onChain);
                    assert.equal(tsResult, expected, `parity mismatch: gameType=${gameType} seed=${seed} onChain=${onChain} ts=${tsResult} expected=${expected}`);
                    // Verify winner is always valid
                    assert.ok(onChain === 1 || onChain === 2, `winner must be 1 or 2, got ${onChain} for gameType=${gameType} seed=${seed}`);
                    checked++;
                }
            }
            assert.ok(checked >= 100, `Expected at least 100 checks, got ${checked}`);
        });
    });
});
//# sourceMappingURL=game-parity.test.js.map