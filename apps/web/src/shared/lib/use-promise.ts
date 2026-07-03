import { use } from 'react';

/**
 * Read a Promise passed from a Server Component.
 *
 * Suspends the component until the Promise resolves.
 * Must be wrapped in `<Suspense>` (for the loading state)
 * and `<ErrorBoundary>` (for rejection handling).
 *
 * Unlike all other hooks, `use()` can be called inside
 * conditionals and loops.
 *
 * @example
 * // Server Component passes a Promise (no await)
 * // <DuelResult resultPromise={fetchDuelResult(id)} />
 * //
 * // Client Component reads it
 * function DuelResult({ resultPromise }: { resultPromise: Promise<Result> }) {
 *   const result = usePromise(resultPromise)
 *   return <ResultCard result={result} />
 * }
 */
export function usePromise<T>(promise: Promise<T>): T {
  return use(promise);
}
