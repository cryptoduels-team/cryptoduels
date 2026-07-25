/**
 * Error aggregation — collect multiple errors, throw as AggregateError.
 *
 * Accumulates errors during validation or batch operations, then throws
 * once with all of them. Avoids the "fail on first error" anti-pattern.
 */

export class ErrorCollector {
  private errors: Error[] = [];

  add(error: Error): void {
    this.errors.push(error);
  }

  hasErrors(): boolean {
    return this.errors.length > 0;
  }

  getErrors(): Error[] {
    return [...this.errors];
  }

  /**
   * Throw collected errors.
   * - 0 errors: no-op (safe to call unconditionally)
   * - 1 error: rethrows that exact error (no AggregateError overhead)
   * - 2+ errors: throws AggregateError with all collected errors
   */
  throw(): never | undefined {
    if (this.errors.length === 0) return;
    if (this.errors.length === 1) throw this.errors[0];
    throw new AggregateError(this.errors, `${this.errors.length} errors occurred`);
  }
}
