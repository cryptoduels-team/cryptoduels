/**
 * GET /api/stats — public product counters for the lobby ticker.
 *
 * Scale rationale (same shape as /api/activity, deliberately):
 *   - The worker sees at most one upstream request per 30 s per warm instance,
 *     with single-flight dedupe so a traffic burst collapses into one fetch.
 *   - The response carries CDN-friendly `s-maxage` + `stale-while-revalidate`,
 *     so thousands of visitors cost the origin nothing.
 *   - A transient failure shortly after a good read serves the stale copy once
 *     within a 2×TTL grace window instead of blanking the ticker.
 *
 * Failure contract (fail-closed, never fabricated): no WORKER_HTTP_URL, an
 * upstream error or a malformed payload all yield 503 with `{ error }`. The UI
 * hides the ticker rather than inventing a zero
 * (design/HANDOFF-v2.md §6.7).
 */

import { NextResponse } from 'next/server';
import { webEnv } from '@/config/env.server';

interface ProductStats {
  readonly activeDuels: number;
  readonly queued: number;
  readonly escrowUsdc: number | null;
  readonly resolvedToday: number;
  readonly avgResolutionMs: number | null;
}

interface StatsResponse {
  readonly timestamp: number;
  readonly stats: ProductStats;
}

interface CacheEntry {
  readonly data: StatsResponse;
  readonly fetchedAt: number;
}

const TTL_MS = 30_000;
const STALE_GRACE_MS = TTL_MS * 2;
const UPSTREAM_TIMEOUT_MS = 3_000;

let cached: CacheEntry | undefined;
let pending: Promise<StatsResponse | null> | undefined;

function getWorkerUrl(): string | undefined {
  const url = webEnv.WORKER_HTTP_URL;
  if (!url) return undefined;
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/**
 * Strict shape validation before anything is cached or served. Every field is
 * a non-negative integer: a string or a negative number reaching the ticker
 * would either render `NaN` or claim a state the platform cannot be in.
 */
function isValidResponse(body: unknown): body is StatsResponse {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  if (typeof b.timestamp !== 'number' || !Number.isFinite(b.timestamp) || b.timestamp < 0) {
    return false;
  }
  const stats = b.stats;
  if (!stats || typeof stats !== 'object') return false;
  const s = stats as Record<string, unknown>;
  // Required: the figures the ticker always shows. Optional nulls are the
  // honest "not measured" state for escrow and latency.
  const optionalCount = (value: unknown) => value === null || isCount(value);
  return (
    isCount(s.activeDuels) &&
    isCount(s.queued) &&
    isCount(s.resolvedToday) &&
    optionalCount(s.escrowUsdc) &&
    optionalCount(s.avgResolutionMs)
  );
}

async function fetchStats(workerUrl: string): Promise<StatsResponse | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(`${workerUrl}/statsz`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isValidResponse(body) ? body : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function unavailable() {
  return NextResponse.json({ error: 'unavailable' }, { status: 503 });
}

export async function GET(): Promise<NextResponse> {
  const workerUrl = getWorkerUrl();
  if (!workerUrl) return unavailable();

  const now = Date.now();
  if (cached && now - cached.fetchedAt < TTL_MS) {
    return NextResponse.json(cached.data, {
      headers: { 'X-Stats-Cache': 'fresh', 'Cache-Control': 'public, s-maxage=30' },
    });
  }

  // Single-flight: concurrent requests share one upstream call.
  pending ??= fetchStats(workerUrl).finally(() => {
    pending = undefined;
  });
  const fresh = await pending;

  if (fresh) {
    cached = { data: fresh, fetchedAt: Date.now() };
    return NextResponse.json(fresh, {
      headers: { 'X-Stats-Cache': 'miss', 'Cache-Control': 'public, s-maxage=30' },
    });
  }

  // Transient failure: serve the previous good copy once, inside the grace
  // window, rather than blanking the ticker for a blip.
  if (cached && Date.now() - cached.fetchedAt < STALE_GRACE_MS) {
    return NextResponse.json(cached.data, {
      headers: {
        'X-Stats-Cache': 'stale',
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
      },
    });
  }

  return unavailable();
}
