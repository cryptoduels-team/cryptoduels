/**
 * Result type for explicit error handling in pipelines.
 *
 * Use Result<T, E> for 4+ step pipelines where exceptions would
 * obscure the failure point. WS boundaries always use try/catch;
 * domain logic can use Result for composability.
 *
 * @see .opencode/skills/error-handling-patterns/SKILL.md
 */

// ── Types ────────────────────────────────────────────────────────────

export interface Success<T> {
  readonly status: 'success';
  readonly data: T;
}

export interface Failure<E = string> {
  readonly status: 'error';
  readonly error: E;
  readonly code?: string;
}

export type Result<T, E = string> = Success<T> | Failure<E>;

// ── Constructors ─────────────────────────────────────────────────────

/** Create a success result. */
export function ok<T>(data: T): Result<T, never> {
  return { status: 'success', data };
}

/** Create a failure result. */
export function err<E = string>(error: E, code?: string): Result<never, E> {
  return { status: 'error', error, code };
}

// ── Type guards ──────────────────────────────────────────────────────

/** Narrows Result to Success. */
export function isOk<T, E>(result: Result<T, E>): result is Success<T> {
  return result.status === 'success';
}

/** Narrows Result to Failure. */
export function isErr<T, E>(result: Result<T, E>): result is Failure<E> {
  return result.status === 'error';
}

// ── Unwrap ───────────────────────────────────────────────────────────

/** Extract data from Success, throw on Failure. */
export function unwrap<T, E>(result: Result<T, E>): T {
  if (isOk(result)) return result.data;
  throw new Error(typeof result.error === 'string' ? result.error : JSON.stringify(result.error));
}
