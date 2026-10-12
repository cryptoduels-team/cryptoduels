/**
 * GET /api/activity — proxied feed of recently resolved duels for the landing.
 *
 * Scale contract: the landing can face thousands of visitors per minute while
 * the worker must see at most ~2 upstream requests per minute regardless of
 * traffic. Achieved with a 30 s in-process TTL + single-flight dedupe here,
 * plus CDN-level `s-maxage`/`stale-while-revalidate` on the response. Vercel
 * isolates module state per warm instance, so the worst case is one upstream
 * fetch per 30 s per instance — bounded and negligible for a Redis LRANGE.
 *
 * Failure contract (fail-closed, never fabricated):
 * - WORKER_HTTP_URL absent → 503 (the landing hides the feed; no fake proof).
 * - Upstream error / malformed payload → 503, and the payload is NOT cached.
 * - Transient failure shortly after a good fetch → stale copy served once
 *   within a 2×TTL grace window (`X-Activity-Cache: stale`).
 *
 * The proxied data is on-chain-public (addresses, prizes). Upstream error
 * details are never echoed — the client only ever sees { error: 'unavailable' }.
 */

import type { ResolvedDuelActivity } from '@cryptoduels/shared/types/activity';
import { NextResponse } from 'next/server';
import { webEnv } from '@/config/env.server';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ActivityResponse {
  readonly timestamp: number;
  readonly feed: readonly ResolvedDuelActivity[];
}

interface CacheEntry {
  readonly data: ActivityResponse;
  readonly fetchedAt: number;
}

// ---------------------------------------------------------------------------
// Module-level cache with single-flight dedupe
// ---------------------------------------------------------------------------

const TTL_MS = 30_000;
const STALE_GRACE_MS = TTL_MS * 2;
const UPSTREAM_TIMEOUT_MS = 3_000;

let cached: CacheEntry | undefined;
let pending: Promise<FetchResult> | undefined;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Proxy target from the validated server env (`@/config/env.server`).
 * Absent means the feed is disabled for this deployment — fail closed.
 * Trailing slashes are normalized so `${url}/activityz` never doubles up.
 */
function getWorkerUrl(): string | undefined {
  const url = webEnv.WORKER_HTTP_URL;
  if (!url) return undefined;
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

const DECIMAL_RE = /^\d+$/;
const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const HASH_RE = /^0x[0-9a-fA-F]{64}$/;

/**
 * Strict shape validation before anything is cached or served. Regex fields
 * matter beyond tidiness: the landing feeds `BigInt(prize)` straight into
 * formatUnits, so a malformed string could otherwise crash a UI section.
 */
function isValidResponse(body: unknown): body is ActivityResponse {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  if (typeof b.timestamp !== 'number' || !Number.isFinite(b.timestamp) || b.timestamp < 0) {
    return false;
  }
  if (!Array.isArray(b.feed)) return false;
  for (const item of b.feed) {
    if (!item || typeof item !== 'object') return false;
    const i = item as Record<string, unknown>;
    if (typeof i.duelId !== 'string' || !DECIMAL_RE.test(i.duelId)) return false;
    if (typeof i.gameType !== 'number' || !Number.isInteger(i.gameType)) return false;
    if (typeof i.winner !== 'string' || !ADDR_RE.test(i.winner)) return false;
    if (i.loser !== undefined && (typeof i.loser !== 'string' || !ADDR_RE.test(i.loser))) {
      return false;
    }
    if (typeof i.prize !== 'string' || !DECIMAL_RE.test(i.prize)) return false;
    if (typeof i.blockNumber !== 'string' || !DECIMAL_RE.test(i.blockNumber)) return false;
    if (typeof i.resolvedAt !== 'number' || !Number.isFinite(i.resolvedAt) || i.resolvedAt < 0) {
      return false;
    }
    if (typeof i.txHash !== 'string' || !HASH_RE.test(i.txHash)) return false;
  }
  return true;
}

/**
 * Truncate an address to the 6+4 form the feed displays.
 *
 * Minimisation happens at THIS boundary, not in the component: whatever the
 * browser receives is what a visitor can read in devtools, and truncating after
 * delivery would leave the full address in the response body and in the cache.
 */
function shortenAddress(address: string): string {
  return address.length <= 10 ? address : `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function ok(res: ActivityResponse, cacheState: 'hit' | 'miss' | 'stale'): NextResponse {
  // A public feed must not hand out wallet addresses: they are personal data in
  // this repo's own compliance matrix, and a 6-hex prefix is already linkable to
  // on-chain history.
  const feed = res.feed.map((entry) => ({
    ...entry,
    winner: shortenAddress(entry.winner),
    ...(entry.loser ? { loser: shortenAddress(entry.loser) } : {}),
  }));
  return NextResponse.json(
    { timestamp: res.timestamp, feed },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
        'X-Activity-Cache': cacheState,
      },
    },
  );
}

function unavailable(): NextResponse {
  return NextResponse.json({ error: 'unavailable' }, { status: 503 });
}

// ---------------------------------------------------------------------------
// Fetch with TTL + single-flight
// ---------------------------------------------------------------------------

interface FetchResult {
  readonly entry: CacheEntry;
  readonly state: 'hit' | 'miss';
}

async function fetchWithSingleFlight(): Promise<FetchResult> {
  const now = Date.now();

  // Fast path: valid cache hit (within TTL).
  if (cached && now - cached.fetchedAt < TTL_MS) {
    return { entry: cached, state: 'hit' };
  }

  // Single-flight: concurrent cold callers share exactly one upstream fetch.
  if (pending) {
    return pending;
  }

  const fetchPromise = (async (): Promise<FetchResult> => {
    const workerUrl = getWorkerUrl();
    if (!workerUrl) {
      throw new Error('WORKER_HTTP_URL not configured');
    }

    const res = await fetch(`${workerUrl}/activityz`, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`upstream ${res.status}`);
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new Error('malformed JSON');
    }
    if (!isValidResponse(body)) {
      throw new Error('invalid response shape');
    }

    const entry: CacheEntry = { data: body, fetchedAt: now };
    cached = entry;
    return { entry, state: 'miss' };
  })();

  pending = fetchPromise;
  try {
    return await fetchPromise;
  } finally {
    pending = undefined;
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function GET(): Promise<NextResponse> {
  const before = cached;
  try {
    const { entry, state } = await fetchWithSingleFlight();
    // Fresh miss after TTL expiry still counts as 'miss'; only a copy older
    // than TTL (served while a background-equivalent revalidation failed)
    // reports 'stale'.
    const stale = state === 'hit' ? false : Date.now() - entry.fetchedAt >= TTL_MS;
    return ok(entry.data, stale ? 'stale' : state);
  } catch (err) {
    if (before && Date.now() - before.fetchedAt < STALE_GRACE_MS) {
      return ok(before.data, 'stale');
    }
    // Emit a server-side diagnostic that distinguishes causes while the
    // HTTP response stays fail-closed (no detail leak — client sees only
    // { error: 'unavailable' }).
    const reason = err instanceof Error ? err.message : 'unknown';
    console.error(JSON.stringify({ action: 'api/activity:unavailable', reason }));
    return unavailable();
  }
}
