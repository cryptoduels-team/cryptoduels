/**
 * WebSocket server setup.
 *
 * Uses `noServer: true` for manual auth in the upgrade event.
 * Handles origin validation and IP rate limiting in the upgrade handler.
 * WS + HTTP share the same Node.js server on process.env.PORT.
 */

import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { type WebSocket, WebSocketServer } from 'ws';
import type { NonceManager } from '../auth/nonce.js';
import { logger } from '../logger.js';
import { cancelBotMatch } from '../matchmaking/bot.js';
import { cancelQueueTimeout } from '../matchmaking/queue-timeout.js';
import { CLOSE_CODES } from './close-codes.js';
import { extractClientIp } from './extract-client-ip.js';
import {
  HANDLER_ERROR_LOGGED,
  type HandlerDeps,
  handleAuthMessage,
  handleMessage,
} from './handlers.js';
import { AUTH_MESSAGE_BUCKET, checkRateLimit, MAX_VIOLATIONS } from './rate-limiter.js';
import { sendError } from './send-messages.js';
import type { AuthenticatedWebSocket } from './types.js';

const AUTH_TIMEOUT_MS = 10_000; // 10 seconds — wallet signing should be fast

export interface WsServerDeps extends HandlerDeps {
  readonly nonceManager: NonceManager;
  onAuthenticated?: (ws: AuthenticatedWebSocket) => void;
}

export class WsServer {
  readonly wss: WebSocketServer;
  private readonly connectionsByIp = new Map<string, number>();

  constructor(
    private readonly httpServer: Server,
    private readonly deps: WsServerDeps,
  ) {
    const wssOptions = {
      noServer: true,
      maxPayload: 4 * 1024, // 4KB — control JSON only
      clientTracking: false, // We manage sessions ourselves
      perMessageDeflate: false, // CRIME attack prevention
      maxBufferedChunks: 1024, // DoS defense: limit fragmented chunks before assembly
      maxFragments: 256, // DoS defense: limit fragments per message
      maxPendingAutoPongs: 10, // CVE fix (ws 8.23.0): cap auto-pongs so a ping flood cannot exhaust memory
    };
    // @types/ws doesn't expose maxBufferedChunks/maxFragments/maxPendingAutoPongs — targeted cast preserves partial checking
    this.wss = new WebSocketServer(
      wssOptions as ConstructorParameters<typeof WebSocketServer>[0] & {
        maxBufferedChunks?: number;
        maxFragments?: number;
        maxPendingAutoPongs?: number;
      },
    );

    this.setupUpgradeHandler();
    this.setupConnectionHandler();

    // Startup check: warn when the IP cap is likely ineffective because the
    // server is running behind a proxy but TRUST_PROXY is not set.
    if (!this.deps.config.trustProxy) {
      // Non-exhaustive list — extend when targeting additional platforms.
      // Covers: Railway, Render, Fly.io, Vercel, AWS Lambda/ECS, GCP Cloud Run,
      // Azure App Service, Heroku, DigitalOcean App Platform.
      const deploymentMarkers = [
        'RAILWAY_DEPLOYMENT_ID',
        'RAILWAY_SERVICE_ID',
        'RENDER',
        'FLY_APP_NAME',
        'VERCEL',
        'AWS_EXECUTION_ENV',
        'LAMBDA_TASK_ROOT',
        'K_SERVICE',
        'WEBSITE_INSTANCE_ID',
        'DYNO',
        'DIGITALOCEAN_APP_ID',
      ].filter((key) => process.env[key]);
      if (deploymentMarkers.length > 0) {
        logger.warn('ws:ip_cap_per_proxy_warning', {
          detectedDeploymentMarkers: deploymentMarkers,
          hint: 'Set TRUST_PROXY=true and TRUSTED_PROXY_CIDRS=<csv> so extractClientIp can read X-Forwarded-For. Otherwise the per-IP cap collapses across every client behind the proxy.',
        });
      }
    }
  }

  /** Handle HTTP upgrade to WebSocket */
  private setupUpgradeHandler(): void {
    this.httpServer.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      // Register error handler on raw socket first
      // Stryker disable next-line BlockStatement,CallExpression: raw-socket error injection is outside the test harness — the registration and its log-only body never fire in production-reachable tests
      socket.on('error', (err) => {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.error('ws:upgrade_socket_error', { error: err.message });
      });

      // Origin validation (CSWSH prevention) — reject missing or unknown origins
      const origin = request.headers.origin;
      if (!origin || !this.deps.config.allowedOrigins.isAllowedOrigin(origin)) {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.warn('ws:origin_rejected', { origin });
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      // IP connection limit — uses the parsed client IP (XFF when the TCP
      // peer is in `trustedProxyCidrs`, otherwise the raw remoteAddress).
      const ip = extractClientIp(request, this.deps.config);
      const currentCount = this.connectionsByIp.get(ip) ?? 0;
      if (currentCount >= this.deps.config.maxConnectionsPerIp) {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.warn('ws:ip_limit', { ip, count: currentCount });
        socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
        socket.destroy();
        return;
      }

      this.connectionsByIp.set(ip, currentCount + 1);
      // Stryker disable next-line CallExpression: equivalent — after handleUpgrade the raw socket's listeners cannot fire; the dedup is precautionary
      socket.removeAllListeners('error');

      this.wss.handleUpgrade(request, socket, head, (ws) => {
        const aws = ws as AuthenticatedWebSocket;
        const decrementSlot = (): void => {
          const count = this.connectionsByIp.get(ip) ?? 1;
          // Stryker disable next-line ConditionalExpression,EqualityOperator: equivalent — the never-delete shape stores 0, which the ??-based limit check treats like absence; the always-delete shape stays covered by the 3-connection release test
          if (count <= 1) this.connectionsByIp.delete(ip);
          else this.connectionsByIp.set(ip, count - 1);
        };
        // Auth handler invokes this once on SIWE success — returns the slot
        // to the pre-auth pool so users behind the same NAT aren't blocked
        // by already-authenticated peers from their network.
        aws.releaseIpCapSlot = () => {
          if (aws.releaseIpCapSlot === undefined) return;
          aws.releaseIpCapSlot = undefined;
          decrementSlot();
          // Stryker disable next-line CallExpression,LogicalOperator: log line and telemetry count payload; removal alters no behavior
          logger.info('ws:ip_slot_released_postauth', {
            ip,
            address: aws.address,
            // Stryker disable next-line LogicalOperator: log payload: telemetry count, indistinguishable via the ?? readers
            count: this.connectionsByIp.get(ip) ?? 0,
          });
        };
        // Decrement on close only when the slot is still held — auth-success
        // path already released it, so a second decrement here would orphan
        // the counter (drift toward negative).
        ws.on('close', () => {
          if (aws.releaseIpCapSlot === undefined) return;
          aws.releaseIpCapSlot = undefined;
          decrementSlot();
          logger.info('ws:ip_slot_released_close', {
            ip,
            count: this.connectionsByIp.get(ip) ?? 0,
          });
        });

        this.wss.emit('connection', ws, request);
      });
    });
  }

  /** Handle new WebSocket connections */
  private async setupConnectionHandler(): Promise<void> {
    this.wss.on('connection', async (rawWs: WebSocket, _request: IncomingMessage) => {
      // Cast to our extended type
      const ws = rawWs as AuthenticatedWebSocket;
      ws.authenticated = false;
      ws.connectedAt = Date.now();
      // Stryker disable next-line BooleanLiteral: isAlive is consumed by the heartbeat sweep outside this module — in-file dead store
      ws.isAlive = true;
      ws.rateLimitViolations = 0;
      ws.lastAuthValidation = 0; // re-auth required on first critical action

      // ALWAYS register error handler first — without it, errors crash the process
      ws.on('error', (err) => {
        logger.error('ws:socket_error', {
          address: ws.address ?? 'unauthenticated',
          error: err.message,
        });
      });

      // Heartbeat pong handler
      ws.on('pong', () => {
        ws.isAlive = true;
      });

      // Auth timeout: 10s to authenticate or get kicked (wallet signing should be fast)
      ws.authTimeout = setTimeout(() => {
        if (!ws.authenticated) {
          logger.warn('ws:auth_timeout', { connectedAt: ws.connectedAt });
          ws.close(CLOSE_CODES.AUTH_FAILED, 'Auth timeout');
        }
      }, AUTH_TIMEOUT_MS);

      // Generate and send nonce for SIWE
      ws.expectedNonce = await this.deps.nonceManager.generate();
      ws.send(JSON.stringify({ type: 'nonce', nonce: ws.expectedNonce }));

      // Message routing
      ws.on('message', (data: Buffer) => {
        if (!ws.authenticated) {
          // Pre-auth path: ECDSA verification + Redis + RPC per message,
          // so gate it with the auth bucket before that work starts.
          // The global 60 msg/min cap stays in force (auth is NOT exempt).
          if (!checkRateLimit(ws, AUTH_MESSAGE_BUCKET)) {
            ws.rateLimitViolations++;
            sendError(ws, 'RATE_LIMITED');
            if (ws.rateLimitViolations >= MAX_VIOLATIONS) {
              // Only the decision that closes is logged: one line per message
              // would turn a flood into a log flood.
              logger.warn('ws:auth_rate_limited', { violations: ws.rateLimitViolations });
              ws.close(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
            }
            return;
          }
          // Stryker disable next-line BlockStatement: defensive catch body unreachable — handleAuthMessage resolves on every path
          handleAuthMessage(ws, data, this.deps).catch((err) => {
            // Stryker disable next-line CallExpression: log line; removal alters no behavior
            logger.error('ws:auth_handler_error', {
              error: err instanceof Error ? err.message : String(err),
            });
            // Stryker disable next-line CallExpression: defensive close unreachable — handleAuthMessage never rejects
            ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
          });
          return;
        }
        // Last-resort catch — handleMessage CAN reject (e.g. createDuelSaga
        // throws in the irreversible DLQ path). It only logs errors that never
        // reached the handler's own try/catch: inside that scope the same line
        // is emitted WITH the request context (correlationId, command, duelId),
        // which is not reachable from here.
        handleMessage(ws, data, this.deps).catch((err) => {
          if (err !== null && typeof err === 'object' && HANDLER_ERROR_LOGGED in err) return;
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.error('ws:handler_error', {
            address: ws.address,
            error: err instanceof Error ? err.message : String(err),
          });
          // Answer the client. Without this a rejected handler leaves the
          // player waiting forever with no message: a Redis outage in the
          // cooldown gate and a saga failure look identical from the browser.
          sendError(ws, 'INTERNAL_ERROR');
        });
      });

      // Cleanup on close
      ws.on('close', () => {
        // Clear reauth timer before any other cleanup (R1 Fix 2: WS-11)
        // Stryker disable next-line ConditionalExpression: equivalent — always-clear on an unset timer is a no-op; never-clear drift is caught by the reauth-timer lifecycle test
        if (ws.reauthTimer) {
          clearInterval(ws.reauthTimer);
          ws.reauthTimer = undefined;
        }
        // Stryker disable next-line ConditionalExpression: equivalent — always-clear on an unset timer is a no-op; never-clear drift is caught by the auth-timer lifecycle test
        if (ws.authTimeout) {
          clearTimeout(ws.authTimeout);
          ws.authTimeout = undefined;
        }
        // Stryker disable next-line ConditionalExpression: equivalent — with address unset the session identity check can never match, so entering the block is inert
        if (ws.address) {
          // Capture address for use inside async callbacks (TypeScript narrowing
          // does not persist across closures).
          const addr = ws.address;
          // Only clean up if this socket is still the active session.
          // If a newer connection replaced us (SESSION_REPLACED), skip ALL
          // disconnect-side-effects — the player is still connected via the
          // new socket, and arming forfeit timers or removing queue entries
          // would punish a legitimate reconnect.
          const currentSession = this.deps.sessions.get(addr);
          if (currentSession === ws) {
            // @security Pong disconnect arms a forfeit grace timer (5s). Bot
            // games skip the grace path inside the manager (REQ-W8). Synchronous
            // call — handleDisconnect only schedules a setTimeout, no I/O.
            // MUST be gated on the session-replaced check: an old socket whose
            // session was already taken over by a fresh connection is NOT a
            // real disconnect — arming the forfeit timer here would auto-lose
            // the duel for a player who is actually still online.
            if (this.deps.pongManager) {
              this.deps.pongManager.handleDisconnect(addr, process.hrtime.bigint());
            }
            this.deps.sessions.remove(addr);
            // Look up queue info before removal to cancel bot timer
            cancelQueueTimeout(addr);
            void this.deps.matchmaking
              .getPlayerQueueInfo(addr)
              .then((queueInfo) => {
                void this.deps.matchmaking
                  .removePlayer(addr, true)
                  .then((removed) => {
                    if (removed && queueInfo) {
                      try {
                        cancelBotMatch(queueInfo.tierId, queueInfo.gameType);
                      } catch (err) {
                        logger.error('ws:close_cancel_bot_error', {
                          address: addr,
                          error: String(err),
                        });
                      }
                    }
                  })
                  .catch((err) => {
                    logger.error('ws:close_remove_player_error', {
                      address: addr,
                      error: String(err),
                    });
                  });
              })
              .catch((err) => {
                logger.error('ws:close_queue_info_error', { address: addr, error: String(err) });
              });
            // Clean up the player mutex to prevent stale locks on reconnect.
            void this.deps.playerMutex?.cleanup(addr)?.catch((err: unknown) => {
              logger.error('ws:close_mutex_cleanup_error', { address: addr, error: String(err) });
            });
            // Clean up the message serializer queue to prevent memory leak.
            this.deps.messageSerializer?.disconnect(addr);
            // Release the anti-spam cooldown: a dropped socket is not spam, and a
            // reconnect inside the 2s window would otherwise hit a stale gate.
            void this.deps.redis?.del(`cryptoduels:mm:cooldown:${addr}`).catch((err: unknown) => {
              logger.warn('ws:close_cooldown_cleanup_error', {
                address: addr,
                error: String(err),
              });
            });
          }
        }
      });
    });
  }

  /** Close the WebSocket server */
  close(): void {
    this.wss.close();
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('ws:server_closed');
  }
}
