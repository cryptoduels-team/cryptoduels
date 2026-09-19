import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyExitCode, computeScore } from '../../../scripts/mutation/result-classifier.js';
/**
 * Pure tests for L3 — result-classifier.
 * Stack: node:test + assert/strict (no Vitest — `contracts/` uses node-test-runner).
 *
 * Filosofía: classifier es una función pura. Un exit code + signals → MutantOutcome.
 * Sin I/O, sin spawn, sin filesystem. Tests triviales y deterministas.
 */
describe('classifyExitCode', () => {
    it('C1 — exit 0 without bytecode equivalence and without timeout → SURVIVED', () => {
        const outcome = classifyExitCode({
            mutantId: 'm1',
            operator: 'BinaryOpMutation',
            exitCode: 0,
            durationMs: 1234,
            stdout: 'all tests passed',
        });
        assert.equal(outcome.status, 'SURVIVED');
        assert.equal(outcome.id, 'm1');
        assert.equal(outcome.durationMs, 1234);
        assert.equal(outcome.operator, 'BinaryOpMutation');
        if (outcome.status === 'SURVIVED') {
            assert.equal(outcome.testStdout, 'all tests passed');
        }
    });
    it('C2 — exit non-zero → KILLED', () => {
        const outcome = classifyExitCode({
            mutantId: 'm2',
            operator: 'RequireMutation',
            exitCode: 1,
            durationMs: 567,
            stdout: '1 test failing',
        });
        assert.equal(outcome.status, 'KILLED');
        assert.equal(outcome.id, 'm2');
        assert.equal(outcome.durationMs, 567);
        assert.equal(outcome.operator, 'RequireMutation');
    });
    it('C3 — timeout (null exit + timedOut flag) → INDETERMINATE with reason', () => {
        const outcome = classifyExitCode({
            mutantId: 'm3',
            operator: 'AssignmentMutation',
            exitCode: null,
            durationMs: 60000,
            stdout: '',
            timedOut: true,
        });
        assert.equal(outcome.status, 'INDETERMINATE');
        if (outcome.status === 'INDETERMINATE') {
            assert.match(outcome.reason, /timeout/i);
        }
    });
    it('C4 — bytecode equivalent flag short-circuits to EQUIVALENT regardless of exit code', () => {
        const outcome = classifyExitCode({
            mutantId: 'm4',
            operator: 'NoOp',
            exitCode: 0,
            durationMs: 0,
            stdout: '',
            isBytecodeEquivalent: true,
        });
        assert.equal(outcome.status, 'EQUIVALENT');
        if (outcome.status === 'EQUIVALENT') {
            assert.match(outcome.reason, /bytecode/i);
        }
    });
    it('C3b — null exit without timedOut flag → INDETERMINATE (process killed by signal)', () => {
        const outcome = classifyExitCode({
            mutantId: 'm5',
            operator: 'X',
            exitCode: null,
            durationMs: 100,
            stdout: '',
        });
        assert.equal(outcome.status, 'INDETERMINATE');
    });
});
describe('computeScore', () => {
    it('C5 — mix of outcomes computes score excluding EQUIVALENT and INDETERMINATE', () => {
        const outcomes = [
            { id: '1', status: 'KILLED', durationMs: 100, operator: 'X' },
            { id: '2', status: 'KILLED', durationMs: 100, operator: 'X' },
            { id: '3', status: 'KILLED', durationMs: 100, operator: 'X' },
            { id: '4', status: 'SURVIVED', durationMs: 100, operator: 'X', testStdout: '' },
            {
                id: '5',
                status: 'EQUIVALENT',
                durationMs: 0,
                operator: 'X',
                reason: 'bytecode identical',
            },
            {
                id: '6',
                status: 'INDETERMINATE',
                durationMs: 60000,
                operator: 'X',
                reason: 'timeout',
            },
        ];
        const score = computeScore(outcomes);
        assert.equal(score.killed, 3);
        assert.equal(score.survived, 1);
        assert.equal(score.equivalent, 1);
        assert.equal(score.indeterminate, 1);
        assert.equal(score.total, 6);
        // 3 killed / (3 killed + 1 survived) = 75%
        assert.equal(score.scorePercent, 75);
    });
    it('C6 — empty outcomes returns 0 score, never NaN', () => {
        const score = computeScore([]);
        assert.equal(score.total, 0);
        assert.equal(score.scorePercent, 0);
        assert.ok(!Number.isNaN(score.scorePercent));
    });
    it('C6b — all EQUIVALENT outcomes returns 0 score (denominator is 0), not NaN', () => {
        const outcomes = [
            { id: '1', status: 'EQUIVALENT', durationMs: 0, operator: 'X', reason: 'r' },
            { id: '2', status: 'EQUIVALENT', durationMs: 0, operator: 'X', reason: 'r' },
        ];
        const score = computeScore(outcomes);
        assert.equal(score.scorePercent, 0);
        assert.ok(!Number.isNaN(score.scorePercent));
    });
});
//# sourceMappingURL=classifier.test.js.map