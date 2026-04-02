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

import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import type { PublicClient } from 'viem';
import { logger } from '../logger.js';
import { metrics } from '../infra/metrics.js';

export type HealthState = 'starting' | 'ready' | 'draining';

export interface HealthDeps {
  readonly publicClient: PublicClient;
  getOnlineCount: () => number | Promise<number>;
  getQueueDepth: () => number | Promise<number>;
  getActiveDuels: () => number | Promise<number>;
  /** Optional Redis health check. Returns true if Redis responds to PING. */
  checkRedis?: () => Promise<boolean>;
}

export class HealthServer {
  readonly httpServer: Server;
  private state: HealthState = 'starting';

  constructor(private readonly deps: HealthDeps) {
    this.httpServer = createServer((req, res) => this.handleRequest(req, res));
  }

  /** Start listening on the given port */
  listen(port: number): Promise<void> {
    return new Promise((resolve) => {
      this.httpServer.listen(port, () => {
        logger.info('health:listening', { port });
        resolve();
      });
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
        this.handleMetrics(res);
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

    const ready = rpcOk && (redisOk === null || redisOk);
    const statusCode = ready ? 200 : 503;
    const status = ready ? 'ready' : 'degraded';

    const checks: Record<string, boolean> = { rpc: rpcOk };
    if (redisOk !== null) checks.redis = redisOk;

    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status,
        checks,
        stats: {
          online: await this.deps.getOnlineCount(),
          queued: await this.deps.getQueueDepth(),
          activeDuels: await this.deps.getActiveDuels(),
        },
      }),
    );
  }

  /** Metrics endpoint — JSON snapshot of all in-process metrics */
  private handleMetrics(res: ServerResponse): void {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(metrics.snapshot()));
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
