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
import type { RunResult } from './types.js';
export declare function generateMarkdownReport(result: RunResult): string;
//# sourceMappingURL=mutation-reporter.d.ts.map