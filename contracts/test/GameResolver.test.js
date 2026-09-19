import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { deriveTestSeed, GameType } from './helpers/constants.js';
/**
 * Example-based tests for `GameResolver.sol`. Cobertura adversarial concreta
 * (seeds específicos, edge cases, tiebreaker forzado).
 *
 * Property tests con `fast-check` viven en
 * `contracts/test/invariants/resolver.property.test.ts` y cubren las 4
 * invariantes ejecutables nombradas: INV-Domain, INV-Symmetry, INV-Tiebreaker,
 * INV-DomainGuard. Ver `docs/constitutions/RESOLVER-CONSTITUTION.md` §1, §11.A.
 */
describe('GameResolver (example-based)', () => {
    async function deploy() {
        const { viem } = await network.create();
        const resolver = await viem.deployContract('GameResolver');
        return { resolver };
    }
    // ─── CoinFlip ───────────────────────────────────────────────────────
    describe('CoinFlip (gameType 0)', () => {
        it('even seed (0) -> player 1 wins', async () => {
            const { resolver } = await deploy();
            const winner = await resolver.read.resolve([GameType.CoinFlip, 0n]);
            assert.equal(winner, 1);
        });
        it('even seed (42) -> player 1 wins', async () => {
            const { resolver } = await deploy();
            const winner = await resolver.read.resolve([GameType.CoinFlip, 42n]);
            assert.equal(winner, 1);
        });
        it('odd seed (1) -> player 2 wins', async () => {
            const { resolver } = await deploy();
            const winner = await resolver.read.resolve([GameType.CoinFlip, 1n]);
            assert.equal(winner, 2);
        });
        it('odd seed (7) -> player 2 wins', async () => {
            const { resolver } = await deploy();
            const winner = await resolver.read.resolve([GameType.CoinFlip, 7n]);
            assert.equal(winner, 2);
        });
        it('large even seed -> player 1 wins', async () => {
            const { resolver } = await deploy();
            const seed = 2n ** 255n; // even
            const winner = await resolver.read.resolve([GameType.CoinFlip, seed]);
            assert.equal(winner, 1);
        });
        it('max uint256 (odd) -> player 2 wins', async () => {
            const { resolver } = await deploy();
            const maxUint = 2n ** 256n - 1n; // odd
            const winner = await resolver.read.resolve([GameType.CoinFlip, maxUint]);
            assert.equal(winner, 2);
        });
    });
    // ─── Dice ───────────────────────────────────────────────────────────
    describe('Dice (gameType 1)', () => {
        it('p1 roll > p2 roll -> player 1 wins', async () => {
            const { resolver } = await deploy();
            // p1Raw=5 -> (5%6)+1=6, p2Raw=1 -> (1%6)+1=2
            const seed = deriveTestSeed(5, 1);
            const winner = await resolver.read.resolve([GameType.Dice, seed]);
            assert.equal(winner, 1);
        });
        it('p2 roll > p1 roll -> player 2 wins', async () => {
            const { resolver } = await deploy();
            // p1Raw=0 -> (0%6)+1=1, p2Raw=5 -> (5%6)+1=6
            const seed = deriveTestSeed(0, 5);
            const winner = await resolver.read.resolve([GameType.Dice, seed]);
            assert.equal(winner, 2);
        });
        it('tie with tiebreaker=0 -> player 1 wins', async () => {
            const { resolver } = await deploy();
            // p1Raw=3 -> (3%6)+1=4, p2Raw=3 -> (3%6)+1=4, tiebreaker (0>>16)%2=0
            const seed = deriveTestSeed(3, 3, 0);
            const winner = await resolver.read.resolve([GameType.Dice, seed]);
            assert.equal(winner, 1);
        });
        it('tie with tiebreaker=1 -> player 2 wins', async () => {
            const { resolver } = await deploy();
            // p1Raw=3, p2Raw=3, tiebreaker bit = 1
            const seed = deriveTestSeed(3, 3, 1);
            const winner = await resolver.read.resolve([GameType.Dice, seed]);
            assert.equal(winner, 2);
        });
        it('all equal rolls at max modulus -> tiebreaker decides', async () => {
            const { resolver } = await deploy();
            // Need p1 == p2 for dice: (seed%6) == ((seed>>8)%6)
            // seed = 0 gives both == 0 → rolls (1,1), tiebreaker (0>>16)%2=0 → P1
            // Already tested via seed=0 above. Use a different tie seed:
            // If p2Raw=0, seed = p1Raw | (0 << 8) = p1Raw
            // p1 = (p1Raw % 6)+1, p2 = (0 % 6)+1 = 1. For tie: p1Raw % 6 = 0 → p1Raw=0,6,12...
            // Use seed = 6 | (0 << 8) | (0 << 16) = 6 → p1=(6%6)+1=1, p2=((6>>8)%6)+1=(0%6)+1=1 → tie
            const seed = 6n; // tiebreaker: (6>>16)%2 = 0 → P1
            const winner = await resolver.read.resolve([GameType.Dice, seed]);
            assert.equal(winner, 1);
        });
        it('seed=0 resolves correctly', async () => {
            const { resolver } = await deploy();
            // p1=(0%6)+1=1, p2=((0>>8)%6)+1=1, tie, (0>>16)%2=0 -> P1
            const winner = await resolver.read.resolve([GameType.Dice, 0n]);
            assert.equal(winner, 1);
        });
    });
    // ─── HigherLower ────────────────────────────────────────────────────
    describe('HigherLower (gameType 2)', () => {
        it('p1 value > p2 value -> player 1 wins', async () => {
            const { resolver } = await deploy();
            // p1Raw=99 -> (99%100)+1=100, p2Raw=0 -> (0%100)+1=1
            const seed = deriveTestSeed(99, 0);
            const winner = await resolver.read.resolve([GameType.HigherLower, seed]);
            assert.equal(winner, 1);
        });
        it('p2 value > p1 value -> player 2 wins', async () => {
            const { resolver } = await deploy();
            // p1Raw=0 -> 1, p2Raw=99 -> 100
            const seed = deriveTestSeed(0, 99);
            const winner = await resolver.read.resolve([GameType.HigherLower, seed]);
            assert.equal(winner, 2);
        });
        it('tie with tiebreaker=0 -> player 1 wins', async () => {
            const { resolver } = await deploy();
            // Need (seed%100) == ((seed>>8)%100). Use seed=0 as simplest tie case:
            // p1=(0%100)+1=1, p2=((0>>8)%100)+1=1, (0>>16)%2=0 → P1
            // Already tested. Use seed = 100 | (0 << 8) | (0 << 16) = 100
            // p1=(100%100)+1=1, p2=((100>>8)%100)+1=1 → tie, (100>>16)%2=0 → P1
            const winner = await resolver.read.resolve([GameType.HigherLower, 100n]);
            assert.equal(winner, 1);
        });
        it('tie with tiebreaker -> player 2 wins', async () => {
            const { resolver } = await deploy();
            // Need tie + tiebreaker bit 16 = 1.
            // seed = 100 | (0 << 8) | (1 << 16) = 100 + 65536 = 65636
            // p1=(65636%100)+1 = 36+1=37, p2=((65636>>8)%100)+1=(256%100)+1=56+1=57
            // Not a tie! The full seed changes p1 value.
            // Better: seed = 0 | (0 << 8) | (1 << 16) = 65536
            // p1=(65536%100)+1=36+1=37, p2=((65536>>8)%100)+1=(256%100)+1=57 → not tie
            // We need to find a seed where the math works out to a tie with bit 16 set.
            // Brute force: seed where (seed%100)==((seed>>8)%100) and (seed>>16)%2==1
            // seed = 0x010000 = 65536: p1=37, p2=57 → no
            // Let's just test a known seed. For HigherLower tie with P2 winning:
            // We need seed where (seed>>16)%2 = 1 and p1==p2
            // seed = 0x01_00_00 doesn't work. Try algebraically:
            // seed%100 must equal (seed>>8)%100. If seed < 256 (single byte):
            // seed%100 == (0%100) = 0, so seed%100=0, seed in {0,100,200}
            // seed=200: p1=(200%100)+1=1, p2=((200>>8)%100)+1=(0%100)+1=1 → TIE
            // (200>>16)%2=0 → P1. Need bit 16 set: 200 + 65536 = 65736
            // p1=(65736%100)+1=36+1=37, p2=((65736>>8)%100)+1=(256%100)+1=57 → no tie
            // Bit 16 corrupts lower bits. Use 3-byte approach:
            // We need the low 8 bits to give same % 100 as bits 8-15.
            // Let low = X, bits8_15 = Y, bit16 = 1.
            // seed = X + Y*256 + 65536. seed%100 = (X + Y*256 + 65536)%100
            // (seed>>8) = Y + 256. (seed>>8)%100 = (Y+256)%100
            // We need (X + 256*Y + 65536)%100 == (Y+256)%100
            // 65536 mod 100 = 36. 256*Y mod 100 = (56*Y) mod 100.
            // So: (X + 56Y + 36) mod 100 = (Y + 56) mod 100
            // X + 55Y + 36 ≡ 56 (mod 100)
            // X + 55Y ≡ 20 (mod 100)
            // With Y=0: X ≡ 20, so X=20. seed = 20 + 0 + 65536 = 65556
            // Verify: p1=(65556%100)+1=56+1=57, p2=((65556>>8)%100)+1=(256%100)+1=57 → TIE!
            // (65556>>16)%2=1 → P2 wins!
            const winner = await resolver.read.resolve([GameType.HigherLower, 65556n]);
            assert.equal(winner, 2);
        });
        it('seed=0 resolves correctly', async () => {
            const { resolver } = await deploy();
            // p1=(0%100)+1=1, p2=((0>>8)%100)+1=1, tie, (0>>16)%2=0 -> P1
            const winner = await resolver.read.resolve([GameType.HigherLower, 0n]);
            assert.equal(winner, 1);
        });
    });
    // ─── Invalid Game Type ──────────────────────────────────────────────
    describe('Invalid game type', () => {
        it('reverts with InvalidGameType for type 3', async () => {
            const { resolver } = await deploy();
            await assert.rejects(resolver.read.resolve([3, 0n]), (err) => {
                assert.ok(err.message.includes('InvalidGameType'), `Expected InvalidGameType error, got: ${err.message}`);
                return true;
            });
        });
        it('reverts with InvalidGameType for type 255', async () => {
            const { resolver } = await deploy();
            await assert.rejects(resolver.read.resolve([255, 0n]), (err) => {
                assert.ok(err.message.includes('InvalidGameType'), `Expected InvalidGameType error, got: ${err.message}`);
                return true;
            });
        });
    });
    // INV-Domain ("winner ∈ {1, 2} ∀ input") está cubierto por el property test
    // determinista y reproducible en `test/invariants/resolver.property.test.ts`
    // (numRuns=1000, deploy-once). El bloque fuzz previo con `Math.random` +
    // 60 deploys se eliminó: no era reproducible y duplicaba cobertura.
});
//# sourceMappingURL=GameResolver.test.js.map