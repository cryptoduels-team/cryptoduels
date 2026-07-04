import { unstable_rethrow } from 'next/navigation';

/**
 * Wraps an async function to safely catch errors in Server Components.
 *
 * Uses `unstable_rethrow` from Next.js to re-throw framework errors
 * (`notFound()`, `redirect()`, `unauthorized()`, `forbidden()`) before
 * handling regular errors. This prevents catching framework control-flow
 * errors that would break navigation.
 *
 * @example
 * // In a Server Component:
 * const duel = await withServerRethrow(() => fetchDuel(duelId));
 *
 * // With arguments:
 * const data = await withServerRethrow(fetchUser, userId);
 *
 * @param fn - Async function to execute
 * @param args - Arguments to pass to the function
 * @returns The result of the function
 * @throws The original error (after rethrowing framework errors)
 */
export async function withServerRethrow<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  ...args: TArgs
): Promise<TResult> {
  try {
    return await fn(...args);
  } catch (error) {
    unstable_rethrow(error);
    throw error;
  }
}
