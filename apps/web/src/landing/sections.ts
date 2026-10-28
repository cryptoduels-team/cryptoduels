/**
 * Cache configuration for landing page sections.
 *
 * Landing marketing sections that contain only static copy (no user, wallet,
 * or blockchain data) are wrapped with `use cache` so Next.js 16 can serve
 * them from the edge cache — improving TTFB and enabling Partial Prefetching.
 *
 * Rules applied:
 * - next-cache-components/pattern/cache-life-profiles  → cacheLife('hours')
 * - next-cache-components/pattern/cache-tag-limits     → cacheTag('landing')
 * - next-cache-components/pattern/revalidate-tag-profile → revalidateTag() in server actions
 *
 * NOT applicable (not cached):
 * - LiveActivityFeed   → real-time chain events (client island, polls every 20 s)
 * - StatsSection       → live counters from /api/stats, so not cacheable
 * - Wallet-adjacent UI → per-user data
 */

/**
 * Cache tag constant for landing marketing sections.
 *
 * Used with `cacheTag()` inside `'use cache'` functions and
 * `revalidateTag()` in Server Actions.
 * See: next-cache-components/pattern/cache-tag-limits (≤256 chars/tag).
 */
export const LANDING_CACHE_TAG = 'landing';

/**
 * revalidateTag usage guide for server actions.
 *
 * When landing copy changes, call:
 *   revalidateTag('landing')
 * from a Server Action (not a route handler, where revalidateTag is used).
 *
 * See: next-cache-components/pattern/update-tag-server-action-only
 * See: next-cache-components/pattern/revalidate-tag-profile
 */
export const LANDING_REVALIDATE_TAG = 'landing';
