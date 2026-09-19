#!/usr/bin/env node
/**
 * Composition root for the gambit-runner.
 *
 * Usage: node --import tsx scripts/mutation/cli.ts \
 *          --config gambit-config-vault.json \
 *          --target contracts/CryptoDuelsVault.sol \
 *          --output mutation-report.md \
 *          [--timeout-ms 60000]
 *
 * The CLI orchestrates: gambit-cli → mutation-runner → reporter → file write.
 * Returns exit code 0 if score >= threshold (when set), else 1.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { generateMutants } from './gambit-cli.js';
import { generateMarkdownReport } from './mutation-reporter.js';
import { runMutationCampaign } from './mutation-runner.js';
import { computeScore } from './result-classifier.js';
/** Parse a positive finite integer from a CLI string argument; throw with context. */
function parsePositiveInt(flag, raw) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) {
        throw new Error(`${flag} must be a positive integer; got "${raw}"`);
    }
    return n;
}
/** Parse a 0-100 score percent from a CLI string argument; throw with context. */
function parseScorePercent(flag, raw) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
        throw new Error(`${flag} must be a number in [0, 100]; got "${raw}"`);
    }
    return n;
}
function parseArgs(argv) {
    const args = {};
    for (let i = 0; i < argv.length; i++) {
        const flag = argv[i];
        const value = argv[i + 1];
        if (typeof flag === 'string' && flag.startsWith('--') && typeof value !== 'string') {
            throw new Error(`${flag} requires a value`);
        }
        switch (flag) {
            case '--config':
                args.configPath = value;
                i++;
                break;
            case '--target':
                args.targetFile = value;
                i++;
                break;
            case '--output':
                args.outputPath = value;
                i++;
                break;
            case '--timeout-ms':
                args.timeoutMs = parsePositiveInt(flag, value);
                i++;
                break;
            case '--cwd':
                args.workingDir = value;
                i++;
                break;
            case '--test-command':
                // Repeatable flag: accumulate one token per occurrence so the user can
                // pass commands with spaces in arguments (e.g. paths containing
                // "Program Files") without naive split(' ') tokenization breaking them.
                // Usage: --test-command pnpm --test-command hardhat --test-command test
                args.testCommand = args.testCommand ?? [];
                args.testCommand.push(value);
                i++;
                break;
            case '--score-threshold':
                args.scoreThreshold = parseScorePercent(flag, value);
                i++;
                break;
        }
    }
    if (typeof args.configPath !== 'string')
        throw new Error('--config is required');
    if (typeof args.targetFile !== 'string')
        throw new Error('--target is required');
    if (typeof args.outputPath !== 'string')
        throw new Error('--output is required');
    return {
        configPath: path.resolve(args.configPath),
        targetFile: args.targetFile,
        outputPath: path.resolve(args.outputPath),
        timeoutMs: args.timeoutMs ?? 60_000,
        testCommand: args.testCommand ?? ['pnpm', 'hardhat', 'test'],
        workingDir: path.resolve(args.workingDir ?? process.cwd()),
        scoreThreshold: args.scoreThreshold,
    };
}
/** Structured logger — emits one JSON object per line on stderr (canonical log lines). */
function log(event, fields = {}) {
    const line = JSON.stringify({
        ts: new Date().toISOString(),
        source: 'mutation',
        event,
        ...fields,
    });
    process.stderr.write(`${line}\n`);
}
async function main() {
    const args = parseArgs(process.argv.slice(2));
    log('generating_mutants', { configPath: args.configPath });
    const mutants = await generateMutants({
        configPath: args.configPath,
        workingDir: args.workingDir,
    });
    log('mutants_generated', { count: mutants.length });
    if (mutants.length === 0) {
        log('no_mutants_writing_empty_report');
    }
    log('campaign_starting', { timeoutMs: args.timeoutMs, total: mutants.length });
    const result = await runMutationCampaign({
        mutants,
        config: {
            mutantTimeoutMs: args.timeoutMs,
            testCommand: args.testCommand,
            testCwd: args.workingDir,
        },
        targetFile: args.targetFile,
        onProgress: (i, total, outcome) => {
            log('mutant_completed', {
                index: i + 1,
                total,
                id: outcome.id,
                status: outcome.status,
                operator: outcome.operator,
            });
        },
    });
    const md = generateMarkdownReport(result);
    await writeFile(args.outputPath, md, 'utf8');
    log('report_written', { outputPath: args.outputPath });
    const score = computeScore(result.outcomes);
    log('campaign_complete', {
        scorePercent: score.scorePercent,
        killed: score.killed,
        survived: score.survived,
        equivalent: score.equivalent,
        indeterminate: score.indeterminate,
        total: score.total,
    });
    if (typeof args.scoreThreshold === 'number' && score.scorePercent < args.scoreThreshold) {
        log('threshold_failed', {
            scorePercent: score.scorePercent,
            threshold: args.scoreThreshold,
        });
        return 1;
    }
    return 0;
}
main()
    .then((code) => process.exit(code))
    .catch((err) => {
    log('fatal_error', {
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
    });
    process.exit(2);
});
//# sourceMappingURL=cli.js.map