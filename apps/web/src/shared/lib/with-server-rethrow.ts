import { unstable_rethrow } from "next/navigation";

/**
 * Wraps an async function to safely catch errors in Server Components.
 *
 * Uses `unstable_rethrow` from Next.js to re-throw framework errors
 * (`notFound()`, `redirect()`, `unauthorized()`, `forbidden()`) before
 * wrapping regular errors with a custom message. This prevents catching
 * framework control-flow errors that would break navigation.
 *
 * @example
 * // In a Server Component fetching duel data:
 * const getDuel = withServerRethrow(
 *   async (duelId: string) => fetchDuel(duelId),
 *   "Failed to load duel data",
 * );
 * const duel = await getDuel(duelId);
 *
 * @param fn - Async function to wrap
 * @param errorMessage - Custom error message for non-framework errors
 * @returns Wrapped function that re-throws framework errors, wraps others
 */
export function withServerRethrow<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  errorMessage: string,
): (...args: TArgs) => Promise<TResult> {
  return async (...args: TArgs) => {
    try {
      return await fn(...args);
    } catch (error) {
      unstable_rethrow(error);
      throw new Error(errorMessage, { cause: error });
    }
  };
}
