/**
 * Shared types for the gambit-runner — discriminated unions over string magic.
 *
 * Layered architecture:
 *   L1 gambit-cli       → produces Mutant[]
 *   L2 mutation-runner  → consumes Mutant[], produces MutantOutcome[]
 *   L3 result-classifier → exit code + signals → MutantOutcome
 *   L4 mutation-reporter → RunResult → markdown
 *
 * Design intent: every type expresses an invariant the compiler enforces.
 * Status is a discriminated union, never a free-form string.
 */
/** Errors raised by the L1 Gambit CLI wrapper. */
export class GambitCliError extends Error {
    code;
    cause;
    constructor(code, message, cause) {
        super(message);
        this.code = code;
        this.cause = cause;
        this.name = 'GambitCliError';
    }
}
/** Errors raised by the L2 mutation runner orchestration. */
export class MutationRunnerError extends Error {
    code;
    cause;
    constructor(code, message, cause) {
        super(message);
        this.code = code;
        this.cause = cause;
        this.name = 'MutationRunnerError';
    }
}
//# sourceMappingURL=types.js.map