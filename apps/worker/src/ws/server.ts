/**
 * WebSocket server setup.
 *
 * Uses `noServer: true` for manual auth in the upgrade event.
 * Handles origin validation and IP rate limiting in the upgrade handler.
 * WS + HTTP share the same Node.js server on process.env.PORT.
 */

import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { logger } from '../logger.js';
import { CLOSE_CODES } from './close-codes.js';
import { handleAuthMessage, handleMessage, type HandlerDeps } from './handlers.js';
import type { AuthenticatedWebSocket } from './types.js';
import type { Config } from '../config.js';

const MAX_CONNECTIONS_PER_IP = 3;
const AUTH_TIMEOUT_MS = 10_000; // 10 seconds

export interface WsServerDeps extends HandlerDeps {
  readonly config: Config;
}

export class WsServer {
  readonly wss: WebSocketServer;
  private readonly connectionsByIp = new Map<string, number>();

  constructor(
    private readonly httpServer: Server,
    private readonly deps: WsServerDeps,
  ) {
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 4 * 1024, // 4KB — control JSON only
      clientTracking: false, // We manage sessions ourselves
      perMessageDeflate: false, // CRIME attack prevention
    });

    this.setupUpgradeHandler();
    this.setupConnectionHandler();
  }

  /** Handle HTTP upgrade to WebSocket */
  private setupUpgradeHandler(): void {
    this.httpServer.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      // Register error handler on raw socket first
      socket.on('error', (err) => {
        logger.error('ws:upgrade_socket_error', { error: err.message });
      });

      // Origin validation (CSWSH prevention)
      const origin = request.headers.origin;
      if (origin && !this.deps.config.allowedOrigins.includes(origin)) {
        logger.warn('ws:origin_rejected', { origin });
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      // IP connection limit
      const ip = request.socket.remoteAddress ?? 'unknown';
      const currentCount = this.connectionsByIp.get(ip) ?? 0;
      if (currentCount >= MAX_CONNECTIONS_PER_IP) {
        logger.warn('ws:ip_limit', { ip, count: currentCount });
        socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
        socket.destroy();
        return;
      }

      this.connectionsByIp.set(ip, currentCount + 1);
      socket.removeAllListeners('error');

      this.wss.handleUpgrade(request, socket, head, (ws) => {
        // Decrement IP count on close
        ws.on('close', () => {
          const count = this.connectionsByIp.get(ip) ?? 1;
          if (count <= 1) this.connectionsByIp.delete(ip);
          else this.connectionsByIp.set(ip, count - 1);
        });

        this.wss.emit('connection', ws, request);
      });
    });
  }

  /** Handle new WebSocket connections */
  private setupConnectionHandler(): void {
    this.wss.on('connection', (rawWs: WebSocket, _request: IncomingMessage) => {
      // Cast to our extended type
      const ws = rawWs as AuthenticatedWebSocket;
      ws.authenticated = false;
      ws.connectedAt = Date.now();
      ws.isAlive = true;
      ws.rateLimitViolations = 0;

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

      // Auth timeout: 10s to authenticate or get kicked
      ws.authTimeout = setTimeout(() => {
        if (!ws.authenticated) {
          logger.warn('ws:auth_timeout', { connectedAt: ws.connectedAt });
          ws.close(CLOSE_CODES.AUTH_FAILED, 'Auth timeout');
        }
      }, AUTH_TIMEOUT_MS);

      // Generate and send nonce for SIWE
      const nonce = this.deps.sessions.onlineCount; // Will be replaced with NonceManager
      ws.expectedNonce = this.generateNonce();
      ws.send(JSON.stringify({ type: 'nonce', nonce: ws.expectedNonce }));

      // Message routing
      ws.on('message', (data: Buffer) => {
        if (!ws.authenticated) {
          handleAuthMessage(ws, data, this.deps).catch((err) => {
            logger.error('ws:auth_handler_error', {
              error: err instanceof Error ? err.message : String(err),
            });
            ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
          });
          return;
        }
        handleMessage(ws, data, this.deps).catch((err) => {
          logger.error('ws:handler_error', {
            address: ws.address,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      });

      // Cleanup on close
      ws.on('close', () => {
        if (ws.authTimeout) {
          clearTimeout(ws.authTimeout);
          ws.authTimeout = undefined;
        }
        if (ws.address) {
          this.deps.sessions.remove(ws.address);
          this.deps.matchmaking.removePlayer(ws.address);
        }
      });
    });
  }

  /** Generate nonce using the NonceManager from deps */
  private generateNonce(): string {
    // This is wired to the NonceManager from auth/nonce.ts
    // The actual nonce generation happens there
    const { nonceManager } = this.deps as unknown as { nonceManager: { generate(): string } };
    if (nonceManager && typeof nonceManager.generate === 'function') {
      return nonceManager.generate();
    }
    // Fallback: crypto random (should not reach here in production)
    return crypto.randomUUID().replace(/-/g, '');
  }

  /** Close the WebSocket server */
  close(): void {
    this.wss.close();
    logger.info('ws:server_closed');
  }
}

// Use node:crypto for fallback nonce
import crypto from 'node:crypto';
