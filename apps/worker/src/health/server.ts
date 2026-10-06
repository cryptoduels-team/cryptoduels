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
import type { PublicClient } from 'viem';
import { metrics } from '../infra/metrics.js';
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
   * landing page does not cache a stale empty 200.  Returns `undefined` for
   * stale feeds (initialized but empty) so the handler can return 503.
   */
  getRecentActivity?: () => Promise<ResolvedDuelActivity[] | undefined>;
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
        this.handleActivity(res);
        break;
      default:
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Not found' }));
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

    // Check RPC connectivity
    let rpcOk = false;
    try {
      await this.deps.publicClient.getBlockNumber();
      rpcOk = true;
    } catch {
      rpcOk = false;
    }

    // Check Redis connectivity (optional — only when Redis is configured)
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

    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status,
        checks,
        pauseReason: pauseReason ?? undefined,
        stats: {
          online: await this.deps.getOnlineCount(),
          queued: await this.deps.getQueueDepth(),
          activeDuels: await this.deps.getActiveDuels(),
        },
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
   * Fails closed (503) when the dep is absent, throws, or returns
   * `undefined` (stale/unavailable).  A legitimately empty feed (200 + [])
   * is allowed — it signals a fresh start with no duels yet.
   */
  private async handleActivity(res: ServerResponse): Promise<void> {
    if (!this.deps.getRecentActivity) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unavailable' }));
      return;
    }

    try {
      const feed = await this.deps.getRecentActivity();
      if (feed === undefined) {
        // Stale/unavailable — initialized but no entries.
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'unavailable' }));
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=15',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(JSON.stringify({ timestamp: Date.now(), feed }));
    } catch {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unavailable' }));
    }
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
