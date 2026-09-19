/**
 * L3 — Pure classifier: maps a test run outcome (exit code + signals) to MutantOutcome.
 *
 * Classification precedence (top → bottom, first match wins):
 *   1. isBytecodeEquivalent → EQUIVALENT (mutation is a no-op at bytecode level)
 *   2. timedOut OR exitCode === null → INDETERMINATE (couldn't decide)
 *   3. exitCode === 0 → SURVIVED (tests passed → mutation undetected, BAD)
 *   4. exitCode !== 0 → KILLED (tests failed → mutation caught, GOOD)
 *
 * No I/O, no side effects. Trivially testable.
 */
import type { ClassifyInput, MutantOutcome, MutationScore } from './types.js';
export declare function classifyExitCode(input: ClassifyInput): MutantOutcome;
export declare function computeScore(outcomes: readonly MutantOutcome[]): MutationScore;
//# sourceMappingURL=result-classifier.d.ts.map