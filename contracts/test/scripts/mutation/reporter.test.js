import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateMarkdownReport } from '../../../scripts/mutation/mutation-reporter.js';
/**
 * Pure tests for L4 — mutation-reporter.
 * Filosofía: el reporter formatea una estructura inmutable a markdown.
 * Sin I/O, sin filesystem. La verificación es de contenido del string output.
 */
const baseTimes = {
    startedAt: '2026-05-08T10:00:00.000Z',
    endedAt: '2026-05-08T10:02:30.000Z',
    totalDurationMs: 150000,
};
describe('generateMarkdownReport', () => {
    it('R1 — empty run yields explicit "no mutants" message and 0% score', () => {
        const result = {
            ...baseTimes,
            outcomes: [],
            targetFile: 'contracts/CryptoDuelsVault.sol',
        };
        const md = generateMarkdownReport(result);
        assert.match(md, /Mutation report/);
        assert.match(md, /CryptoDuelsVault\.sol/);
        assert.match(md, /No mutants/i);
        assert.match(md, /0%|0\.00%/);
    });
    it('R2 — all KILLED yields 100% score and lists each mutant under killed section', () => {
        const result = {
            ...baseTimes,
            targetFile: 'contracts/CryptoDuelsVault.sol',
            outcomes: [
                { id: '1', status: 'KILLED', durationMs: 1000, operator: 'BinaryOpMutation' },
                { id: '2', status: 'KILLED', durationMs: 1500, operator: 'RequireMutation' },
                { id: '3', status: 'KILLED', durationMs: 1200, operator: 'AssignmentMutation' },
            ],
        };
        const md = generateMarkdownReport(result);
        assert.match(md, /100%|100\.00%/);
        assert.match(md, /Killed.*3/i);
        // Each mutant appears in the report
        for (const id of ['1', '2', '3']) {
            assert.ok(md.includes(`m${id}`) || md.includes(`#${id}`) || md.includes(` ${id} `));
        }
    });
    it('R3 — SURVIVED mutant appears in survivors section with operator + duration', () => {
        const result = {
            ...baseTimes,
            targetFile: 'contracts/CryptoDuelsVault.sol',
            outcomes: [
                { id: '1', status: 'KILLED', durationMs: 1000, operator: 'BinaryOpMutation' },
                {
                    id: '2',
                    status: 'SURVIVED',
                    durationMs: 1500,
                    operator: 'RequireMutation',
                    testStdout: 'all tests passed',
                },
            ],
        };
        const md = generateMarkdownReport(result);
        // 1 killed / (1 killed + 1 survived) = 50%
        assert.match(md, /50%|50\.00%/);
        assert.match(md, /Survived/i);
        assert.match(md, /RequireMutation/);
    });
    it('R4 — mix of all 4 statuses produces section per category and correct denominator', () => {
        const result = {
            ...baseTimes,
            targetFile: 'contracts/CryptoDuelsVault.sol',
            outcomes: [
                { id: '1', status: 'KILLED', durationMs: 1000, operator: 'A' },
                { id: '2', status: 'KILLED', durationMs: 1000, operator: 'B' },
                { id: '3', status: 'SURVIVED', durationMs: 1000, operator: 'C', testStdout: '' },
                {
                    id: '4',
                    status: 'EQUIVALENT',
                    durationMs: 0,
                    operator: 'D',
                    reason: 'bytecode identical',
                },
                {
                    id: '5',
                    status: 'INDETERMINATE',
                    durationMs: 60000,
                    operator: 'E',
                    reason: 'timeout',
                },
            ],
        };
        const md = generateMarkdownReport(result);
        // 2 killed / (2 killed + 1 survived) = 66.67%
        assert.match(md, /66\.67%|66%/);
        assert.match(md, /Killed/i);
        assert.match(md, /Survived/i);
        assert.match(md, /Equivalent/i);
        assert.match(md, /Indeterminate/i);
        // Equivalent and Indeterminate are documented as excluded from denominator
        assert.match(md, /excluded|excluding|denominat/i);
    });
});
//# sourceMappingURL=reporter.test.js.map