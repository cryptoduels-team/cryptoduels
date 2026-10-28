/**
 * HTTP health check endpoints.
 *
 * /healthz — liveness probe (always 200 if process is running)
 * /readyz  — readiness probe (checks RPC connectivity + not draining)
 *
 * Railway uses healthcheckPath = "/healthz" for liveness.
 * Readiness is for internal monitoring — never conflate with liveness.
 *
 * CRITICAL: Do NOT check RPC/Redis in liveness probe.
 * If a dependency is down, restarting the worker won't fix it — it causes a restart loop.
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { ResolvedDuelActivity } from '@cryptoduels/shared/types/activity';
import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import { metrics } from '../infra/metrics.js';
import { type ProductStats, readResolvedToday } from '../infra/product-stats.js';
import { handleRateLimit } from '../infra/rate-limit-gateway.js';
import { sloStatus } from '../infra/slo.js';
import { logger } from '../logger.js';

export type HealthState = 'starting' | 'ready' | 'draining';

export interface HealthDeps {
  readonly publicClient: PublicClient;
  getOnlineCount: () => number | Promise<number>;
  getQueueDepth: () => number | Promise<number>;
  getActiveDuels: () => number | Promise<number>;
  /** Optional Redis health check. Returns true if Redis responds to PING. */
  checkRedis?: () => Promise<boolean>;
  /** Optional matchmaking pause check. Returns true if matchmaking is paused. */
  isMatchmakingPaused?: () => boolean;
  /** Optional reason when matchmaking is paused. */
  getPauseReason?: () => string | null;
  /**
   * Optional recent activity feed getter.
   * Public endpoint (/activityz) serves social-proof data — on-chain addresses
   * and prizes are public by design. Fails closed (503) when unavailable so the
   * landing page does not cache a stale empty 200.
   */
  getRecentActivity?: () => Promise<ResolvedDuelActivity[]>;
  /**
   * Optional sum of USDC locked in escrow across live duels, in whole units.
   * Absent means the endpoint omits the escrow figure rather than inventing it.
   */
  getEscrowUsdc?: () => number | Promise<number>;
  /** Optional mean resolution latency in ms; null when never measured. */
  getAvgResolutionMs?: () => number | null | Promise<number | null>;
  /** Optional Redis instance — used by the internal rate-limit gateway. */
  redis?: Redis;
  /**
   * Optional HMAC secret for the `/internal/rate-limit` gateway.
   * When empty or undefined the endpoint returns 404 (disabled).
   */
  internalRateLimitSecret?: string;
}

export class HealthServer {
  readonly httpServer: Server;
  private state: HealthState = 'starting';

  constructor(private readonly deps: HealthDeps) {
    this.httpServer = createServer((req, res) => this.handleRequest(req, res));
  }

  /** Start listening on the given port */
  listen(port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      // Capture async `'error'` events from the underlying httpServer BEFORE
      // calling `listen` so EADDRINUSE / EACCES / EPERM during bind do not
      // bubble up as `uncaughtException` and crash the worker silently.
      //
      // The `listening` event fires on success → resolve.
      // The `error` event fires on bind failure → reject (caught by `main()`
      // upstream, which emits structured `worker:fatal` and exits cleanly).
      //
      // Listeners are removed once one fires so a later runtime `error`
      // event (e.g. socket-level) does NOT spuriously reject the already
      // settled promise. Engram #1721 (spec-03 Layer 18 port-leak cascade).
      const onError = (err: Error): void => {
        this.httpServer.removeListener('listening', onListening);
        logger.error('health:listen_failed', {
          port,
          error: err.message,
          code: (err as NodeJS.ErrnoException).code,
        });
        reject(err);
      };
      const onListening = (): void => {
        this.httpServer.removeListener('error', onError);
        logger.info('health:listening', { port });
        resolve();
      };
      this.httpServer.once('error', onError);
      this.httpServer.once('listening', onListening);
      this.httpServer.listen(port);
    });
  }

  /** Update health state */
  setState(state: HealthState): void {
    this.state = state;
    logger.info('health:state_change', { state });
  }

  /** Get current health state */
  getState(): HealthState {
    return this.state;
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = req.url ?? '/';

    try {
      switch (url) {
        case '/healthz':
          this.handleLiveness(res);
          break;
        case '/readyz':
          await this.handleReadiness(res);
          break;
        case '/metricsz':
          this.handleMetrics(req, res);
          break;
        case '/sloz':
          this.handleSLO(req, res);
          break;
        case '/activityz':
          // Awaited: a rejection here must land in the outer catch, not become an
          // unhandled rejection from a fire-and-forget call.
          await this.handleActivity(res);
          break;
        case '/statsz':
          await this.handleStats(res);
          break;
        case '/internal/rate-limit':
          await this.handleRateLimitInternal(req, res);
          break;
        default:
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Not found' }));
      }
    } catch (error) {
      // A probe must never take the process down: the stats read below can
      // reject (Redis or chain hiccup), and an unhandled rejection inside an
      // HTTP handler has no listener left to catch it.
      logger.error('health:request_failed', {
        url,
        error: error instanceof Error ? error.message : String(error),
      });
      // headersSent covers "a head went out"; writableEnded covers "the body
      // finished". Writing after either throws, and a throw from the last catch
      // becomes an unhandled rejection — which kills the worker.
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error' }));
      }
    }
  }

  /** Liveness probe — always 200 if process is running */
  private handleLiveness(res: ServerResponse): void {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', state: this.state }));
  }

  /** Readiness probe — checks dependencies */
  private async handleReadiness(res: ServerResponse): Promise<void> {
    if (this.state === 'draining') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'draining' }));
      return;
    }

    if (this.state === 'starting') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'starting' }));
      return;
    }

    // Check RPC connectivity: reaching it is the signal (the block number is
    // irrelevant), so any resolution means healthy and any throw means not.
    let rpcOk = false;
    try {
      await this.deps.publicClient.getBlockNumber();
      rpcOk = true;
    } catch {
      rpcOk = false;
    }

    // Redis is different: the probe RETURNS the verdict, and a rejection means
    // unreachable. Folding both into one helper would turn "PING answered no"
    // into healthy, which is why this block stays explicit.
    let redisOk: boolean | null = null;
    if (this.deps.checkRedis) {
      try {
        redisOk = await this.deps.checkRedis();
      } catch {
        redisOk = false;
      }
    }

    // Check matchmaking pause status (optional — only when a pause controller is wired)
    const matchmakingPaused = this.deps.isMatchmakingPaused?.() ?? false;
    const pauseReason = this.deps.getPauseReason?.() ?? null;

    const ready = rpcOk && (redisOk === null || redisOk) && !matchmakingPaused;
    const statusCode = ready ? 200 : 503;
    const status = ready ? 'ready' : 'degraded';

    const checks: Record<string, boolean> = { rpc: rpcOk };
    if (redisOk !== null) checks.redis = redisOk;
    if (matchmakingPaused) checks.matchmakingPaused = true;

    // Read the stats BEFORE writing the head. They can reject (Redis or chain
    // hiccup), and once the status line is on the wire there is no honest way to
    // report the failure — the probe would describe a state it did not measure.
    const stats = {
      online: await this.deps.getOnlineCount(),
      queued: await this.deps.getQueueDepth(),
      activeDuels: await this.deps.getActiveDuels(),
    };

    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status,
        checks,
        pauseReason: pauseReason ?? undefined,
        stats,
      }),
    );
  }

  /** SLO status endpoint — serves error-budget and burn-rate overview.
   * Gated exactly like /metricsz (METRICS_TOKEN bearer): this is operational
   * telemetry, not a liveness probe. Latency percentiles and budget burn are
   * a reconnaissance surface on a fund-handling platform, so anonymous reads
   * are not allowed. */
  private handleSLO(req: IncomingMessage, res: ServerResponse): void {
    if (!this.metricsAuthorized(req)) {
      this.notFound(res);
      return;
    }
    const status = sloStatus(metrics.snapshot());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(status));
  }

  /** Metrics endpoint — gated by optional METRICS_TOKEN env var */
  private handleMetrics(req: IncomingMessage, res: ServerResponse): void {
    if (!this.metricsAuthorized(req)) {
      this.notFound(res);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(metrics.snapshot()));
  }

  /**
   * Recent activity feed — public social-proof endpoint.
   *
   * Privacy boundary: addresses and prizes are on-chain-public. No VRF seed,
   * no fee breakdown beyond the prize field. Intended for leaderboards and
   * landing-page social proof.
   *
   * Fails closed (503) when the dep is absent or throws — prevents the
   * landing page from caching a stale empty-200 that the user would see.
   */
  private async handleActivity(res: ServerResponse): Promise<void> {
    if (!this.deps.getRecentActivity) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unavailable' }));
      return;
    }

    // Read first, then write: a failing write after a successful read must not
    // be reported as "the feed is unavailable", which would make the landing
    // page discard fresh data.
    let feed: Awaited<ReturnType<NonNullable<HealthDeps['getRecentActivity']>>>;
    try {
      feed = await this.deps.getRecentActivity();
    } catch {
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'unavailable' }));
      }
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=15',
      // No Access-Control-Allow-Origin: this endpoint lists wallet addresses and
      // prize amounts, and `*` lets any site scrape a live profile of every duel
      // from a visitor's browser. The web app reads it server-side through
      // /api/activity, which is not a cross-origin request and needs no header.
    });
    res.end(JSON.stringify({ timestamp: Date.now(), feed }));
  }

  /**
   * GET /statsz — public product counters for the lobby ticker.
   *
   * Serves only aggregate numbers: connected players, queue depth, duels in
   * progress and duels resolved. Deliberately narrower than /readyz, which
   * carries internal health checks and must not be public.
   *
   * Fails closed (503) when the resolved counter is missing, because the ticker
   * must not paint a fabricated zero (design/HANDOFF-v2.md §6.7).
   */
  private async handleStats(res: ServerResponse): Promise<void> {
    const redis = this.deps.redis;
    if (!redis) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unavailable' }));
      return;
    }

    // Read first, then write: a failing read must not look like a successful
    // snapshot, and a write after a good read must not discard fresh numbers.
    let stats: ProductStats;
    try {
      const resolvedToday = await readResolvedToday(redis);
      if (resolvedToday === null) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'unavailable' }));
        return;
      }
      stats = {
        activeDuels: await this.deps.getActiveDuels(),
        queued: await this.deps.getQueueDepth(),
        escrowUsdc: this.deps.getEscrowUsdc ? await this.deps.getEscrowUsdc() : null,
        resolvedToday,
        avgResolutionMs: this.deps.getAvgResolutionMs ? await this.deps.getAvgResolutionMs() : null,
      };
    } catch {
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'unavailable' }));
      }
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'application/json',
      // Short public cache: the lobby ticker may be fetched by every visitor,
      // and these numbers do not need sub-15s freshness.
      'Cache-Control': 'public, max-age=15',
    });
    res.end(JSON.stringify({ timestamp: Date.now(), stats }));
  }

  /**
   * POST /internal/rate-limit — called by apps/web serverless instances.
   *
   * HMAC-SHA256 authenticated, GCRA-backed, single-Lua-atomic. Returns
   * { allowed, remaining, retryAfterMs } on 200, 401 on auth failure, or 404
   * when the feature is disabled (secret not set).
   *
   * Privacy boundary: never logs or stores raw keys, signatures, or secrets.
   * Only the SHA-256 hash of the key is written to Redis.
   *
   * Body is capped at 4 096 bytes to prevent unauthenticated DoS — the body
   * is read before HMAC verification so any caller can exhaust memory.
   */
  private handleRateLimitInternal(req: IncomingMessage, res: ServerResponse): void {
    if (req.method !== 'POST') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }

    const MAX_BODY = 4_096;
    let body = '';
    let truncated = false;

    const send413 = () => {
      // This runs from a stream callback, outside handleRequest's try block, so a
      // throw here is uncaught. Guard the write and swallow the disconnect.
      try {
        if (!res.headersSent && !res.writableEnded) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Payload too large' }));
        }
      } catch (error) {
        logger.warn('health:413_write_failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      // Stop reading from the request — the 'end' handler's `truncated` check
      // prevents any further processing. Using `pause()` instead of `destroy()`
      // so the 413 response flushes cleanly to the client.
      req.pause?.();
    };

    req.on('data', (chunk: Buffer) => {
      if (truncated) return;
      body += chunk.toString();
      if (body.length > MAX_BODY) {
        truncated = true;
        send413();
      }
    });

    req.on('error', () => {
      // Stream error — already responded or being destroyed
    });
    req.on('aborted', () => {
      // Request aborted — already responded or being destroyed
    });

    req.on('end', async () => {
      if (truncated) return;

      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(req.headers)) {
        if (typeof value === 'string') {
          headers[key] = value;
        } else if (Array.isArray(value)) {
          headers[key] = value.join(', ');
        }
      }

      try {
        const result = await handleRateLimit(
          body,
          headers,
          this.deps.redis ?? null,
          this.deps.internalRateLimitSecret ?? '',
        );

        res.writeHead(result.status, { 'Content-Type': 'application/json' });
        res.end(result.body);
      } catch {
        if (!res.headersSent && !res.writableEnded) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Internal server error' }));
        }
      }
    });
  }

  /** True only when METRICS_TOKEN is configured and the bearer matches
   * (constant-time). Unconfigured token means metrics endpoints stay off. */
  private metricsAuthorized(req: IncomingMessage): boolean {
    const token = process.env.METRICS_TOKEN;
    if (!token) return false;
    const auth = req.headers.authorization ?? '';
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    return this._constantTimeMatch(bearer, token);
  }

  private notFound(res: ServerResponse): void {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  }

  /** SHA-256 hash of a string for constant-time comparison */
  private _hash(str: string): Buffer {
    return createHash('sha256').update(str).digest();
  }

  /** Constant-time equality check between two strings */
  private _constantTimeMatch(a: string, b: string): boolean {
    const bufA = this._hash(a);
    const bufB = this._hash(b);
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  }

  /** Close the HTTP server */
  close(): Promise<void> {
    return new Promise((resolve) => {
      this.httpServer.close(() => {
        logger.info('health:server_closed');
        resolve();
      });
    });
  }
}
