/**
 * L4 — Pure markdown reporter: RunResult → string.
 *
 * Honest score: denominator excludes EQUIVALENT and INDETERMINATE because
 * neither tells us anything about test quality:
 *   - EQUIVALENT means the mutation didn't actually change behavior (no signal)
 *   - INDETERMINATE means we couldn't observe the outcome (timeout, signal kill)
 *
 * Survivors are listed first because they are the actionable item.
 */
import { computeScore } from './result-classifier.js';
export function generateMarkdownReport(result) {
    const score = computeScore(result.outcomes);
    const lines = [];
    lines.push('# Mutation report');
    lines.push('');
    lines.push(`**Target file**: \`${result.targetFile}\``);
    lines.push(`**Started**: ${result.startedAt}`);
    lines.push(`**Ended**: ${result.endedAt}`);
    lines.push(`**Total duration**: ${formatDuration(result.totalDurationMs)}`);
    lines.push('');
    if (result.outcomes.length === 0) {
        lines.push('## Summary');
        lines.push('');
        lines.push('No mutants generated for this target. Score: 0%.');
        lines.push('');
        lines.push('This usually means the Gambit config produced zero applicable mutations — verify operator selection and target file path.');
        return lines.join('\n');
    }
    lines.push('## Score');
    lines.push('');
    lines.push(`**${formatScore(score.scorePercent)}** killed / actionable`);
    lines.push('');
    lines.push('| Status | Count |');
    lines.push('|--------|-------|');
    lines.push(`| Killed | ${score.killed} |`);
    lines.push(`| Survived | ${score.survived} |`);
    lines.push(`| Equivalent (excluded from denominator) | ${score.equivalent} |`);
    lines.push(`| Indeterminate (excluded from denominator) | ${score.indeterminate} |`);
    lines.push(`| Total | ${score.total} |`);
    lines.push('');
    lines.push(`> Score formula: killed / (killed + survived). EQUIVALENT and INDETERMINATE are excluded from the denominator because neither indicates test quality.`);
    lines.push('');
    const survivors = result.outcomes.filter((o) => o.status === 'SURVIVED');
    if (survivors.length > 0) {
        lines.push('## Survived (actionable — strengthen tests to kill these)');
        lines.push('');
        for (const o of survivors) {
            lines.push(formatOutcomeLine(o));
        }
        lines.push('');
    }
    const indeterminate = result.outcomes.filter((o) => o.status === 'INDETERMINATE');
    if (indeterminate.length > 0) {
        lines.push('## Indeterminate (re-run with longer timeout or investigate)');
        lines.push('');
        for (const o of indeterminate) {
            lines.push(formatOutcomeLine(o));
        }
        lines.push('');
    }
    const equivalent = result.outcomes.filter((o) => o.status === 'EQUIVALENT');
    if (equivalent.length > 0) {
        lines.push('## Equivalent (no behavioral change — informational)');
        lines.push('');
        for (const o of equivalent) {
            lines.push(formatOutcomeLine(o));
        }
        lines.push('');
    }
    const killed = result.outcomes.filter((o) => o.status === 'KILLED');
    if (killed.length > 0) {
        lines.push('## Killed (good — tests detected these mutations)');
        lines.push('');
        for (const o of killed) {
            lines.push(formatOutcomeLine(o));
        }
        lines.push('');
    }
    return lines.join('\n');
}
function formatOutcomeLine(o) {
    const base = `- **#${o.id}** \`${o.operator}\` (${formatDuration(o.durationMs)})`;
    switch (o.status) {
        case 'SURVIVED':
            return base;
        case 'EQUIVALENT':
            return `${base} — ${o.reason}`;
        case 'INDETERMINATE':
            return `${base} — ${o.reason}`;
        case 'KILLED':
            return base;
    }
}
function formatScore(percent) {
    return `${percent.toFixed(2)}%`;
}
function formatDuration(ms) {
    if (ms < 1000)
        return `${ms}ms`;
    const s = Math.round(ms / 100) / 10;
    return `${s}s`;
}
//# sourceMappingURL=mutation-reporter.js.map