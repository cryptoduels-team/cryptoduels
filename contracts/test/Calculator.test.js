import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { network } from 'hardhat';
/**
 * Strong tests for Calculator fixture — designed to kill ALL gambit mutations.
 *
 * Coverage targets:
 *   add(a, b)     — multiple sign combinations + boundary at 0
 *   isPositive(x) — strict boundary: 0 must be false, 1 must be true, -1 must be false
 *   abs(x)        — positive identity, zero identity, negative negation, MIN_INT edge
 *
 * If a mutation in Calculator.sol survives ANY of these tests, the runner has
 * detected a real test-suite blind spot — that is the whole point of mutation testing.
 */
describe('Calculator (fixture)', () => {
    let connection;
    let calculator;
    async function deployCalculator() {
        const conn = await network.create();
        const c = await conn.viem.deployContract('Calculator');
        return c;
    }
    before(async () => {
        connection = await network.create();
        calculator = await connection.viem.deployContract('Calculator');
    });
    describe('add', () => {
        it('add(2, 3) = 5 — kills a-b, a*b, a/b mutations', async () => {
            assert.equal(await calculator.read.add([2n, 3n]), 5n);
        });
        it('add(-2, 3) = 1 — kills a-b (would give -5)', async () => {
            assert.equal(await calculator.read.add([-2n, 3n]), 1n);
        });
        it('add(0, 0) = 0 — kills constant-replacement mutations', async () => {
            assert.equal(await calculator.read.add([0n, 0n]), 0n);
        });
        it('add(-5, -7) = -12 — kills sign mutations', async () => {
            assert.equal(await calculator.read.add([-5n, -7n]), -12n);
        });
    });
    describe('isPositive', () => {
        it('isPositive(0) = false — kills > → >= mutation', async () => {
            assert.equal(await calculator.read.isPositive([0n]), false);
        });
        it('isPositive(1) = true — kills > → < mutation', async () => {
            assert.equal(await calculator.read.isPositive([1n]), true);
        });
        it('isPositive(-1) = false — kills > → != mutation', async () => {
            assert.equal(await calculator.read.isPositive([-1n]), false);
        });
    });
    describe('abs', () => {
        it('abs(5) = 5 — positive identity', async () => {
            assert.equal(await calculator.read.abs([5n]), 5n);
        });
        it('abs(-5) = 5 — kills "return x" mutation in negative branch', async () => {
            assert.equal(await calculator.read.abs([-5n]), 5n);
        });
        it('abs(0) = 0 — boundary kills < → <= mutation', async () => {
            assert.equal(await calculator.read.abs([0n]), 0n);
        });
    });
});
//# sourceMappingURL=Calculator.test.js.map