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

export function classifyExitCode(input: ClassifyInput): MutantOutcome {
  const { mutantId, operator, durationMs, stdout } = input;

  if (input.isBytecodeEquivalent === true) {
    return {
      id: mutantId,
      status: 'EQUIVALENT',
      durationMs,
      operator,
      reason: 'compiled bytecode identical to original',
    };
  }

  if (input.timedOut === true || input.exitCode === null) {
    return {
      id: mutantId,
      status: 'INDETERMINATE',
      durationMs,
      operator,
      reason:
        input.timedOut === true
          ? `test command exceeded timeout (${durationMs}ms)`
          : 'test process killed by signal — no exit code',
    };
  }

  if (input.exitCode === 0) {
    return {
      id: mutantId,
      status: 'SURVIVED',
      durationMs,
      operator,
      testStdout: stdout,
    };
  }

  return {
    id: mutantId,
    status: 'KILLED',
    durationMs,
    operator,
  };
}

export function computeScore(outcomes: readonly MutantOutcome[]): MutationScore {
  let killed = 0;
  let survived = 0;
  let equivalent = 0;
  let indeterminate = 0;

  for (const o of outcomes) {
    switch (o.status) {
      case 'KILLED':
        killed++;
        break;
      case 'SURVIVED':
        survived++;
        break;
      case 'EQUIVALENT':
        equivalent++;
        break;
      case 'INDETERMINATE':
        indeterminate++;
        break;
      default: {
        // Exhaustiveness check — if we add a new status, this fails to compile.
        const _exhaustive: never = o;
        throw new Error(`unreachable: unhandled outcome status ${JSON.stringify(_exhaustive)}`);
      }
    }
  }

  const denominator = killed + survived;
  const scorePercent = denominator === 0 ? 0 : Math.round((killed / denominator) * 10000) / 100;

  return {
    killed,
    survived,
    equivalent,
    indeterminate,
    total: outcomes.length,
    scorePercent,
  };
}
