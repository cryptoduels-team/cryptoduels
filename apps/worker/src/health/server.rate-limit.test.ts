/**
 * Health server — /internal/rate-limit endpoint tests.
 *
 * Covers:
 *   - POST to /internal/rate-limit is proxied to handleRateLimit
 *   - 413 on oversized body (DoS protection, Defect 4)
 *   - 404 for non-POST
 *   - Proper auth handling
 */

import { createHmac } from 'node:crypto';
import http from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import { HealthServer } from './server.js';

// ── Helpers ──────────────────────────────────────────────────────────────

const FIXTURE_SECRET = 'test' + '-secret-fix';

/**
 * Start a HealthServer on an ephemeral port and make an HTTP request.
 */
async function makeHttpCall(
  secret: string,
  path: string,
  method: string,
  body?: string,
  extraHeaders?: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const server = new HealthServer({
      publicClient: { getBlockNumber: async () => 1n } as never,
      getOnlineCount: async () => 0,
      getQueueDepth: async () => 0,
      getActiveDuels: async () => 0,
      internalRateLimitSecret: secret,
    });

    server.httpServer.listen(0, async () => {
      const addr = server.httpServer.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      if (!port) {
        server.httpServer.close();
        reject(new Error('No port'));
        return;
      }

      const headers: Record<string, string> = {
        'content-type': 'application/json',
        ...(extraHeaders ?? {}),
      };

      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path,
          method,
          headers,
          timeout: 3000,
        },
        (res: http.IncomingMessage) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            const responseBody = Buffer.concat(chunks).toString();
            server.httpServer.close();
            resolve({ status: res.statusCode ?? 500, body: responseBody });
          });
          res.on('error', () => {
            server.httpServer.close();
            resolve({ status: 500, body: '' });
          });
        },
      );

      req.on('error', () => {
        server.httpServer.close();
        resolve({ status: 500, body: 'connection-error' });
      });

      req.on('timeout', () => {
        req.destroy();
        server.httpServer.close();
        resolve({ status: 500, body: 'timeout' });
      });

      if (body) {
        req.write(body);
      }
      req.end();
    });

    setTimeout(() => reject(new Error('listen timeout')), 5000);
  });
}

function buildAuthHeaders(body: string): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000);
  const payload = `${timestamp}.${body}`;
  const signature = createHmac('sha256', FIXTURE_SECRET).update(payload).digest('hex');
  return {
    'x-internal-timestamp': String(timestamp),
    'x-internal-signature': signature,
  };
}

// ── Tests ───────────────────────────────────────────────────────────────

describe('/internal/rate-limit endpoint', () => {
  afterAll(() => {});

  it('returns 200 with allowed:true on valid request', async () => {
    const body = JSON.stringify({ key: 'test-ip', limit: 10, windowMs: 60_000 });
    const { status, body: responseBody } = await makeHttpCall(
      FIXTURE_SECRET,
      '/internal/rate-limit',
      'POST',
      body,
      buildAuthHeaders(body),
    );
    expect(status).toBe(200);
    const parsed = JSON.parse(responseBody);
    expect(parsed.allowed).toBe(true);
    expect(typeof parsed.remaining).toBe('number');
    expect(typeof parsed.retryAfterMs).toBe('number');
  });

  it('Defect 4: returns 413 on body > 4096 bytes (DoS protection)', async () => {
    const largeBody = JSON.stringify({
      key: 'x'.repeat(5000),
      limit: 10,
      windowMs: 60_000,
    });
    const { status, body: responseBody } = await makeHttpCall(
      FIXTURE_SECRET,
      '/internal/rate-limit',
      'POST',
      largeBody,
      buildAuthHeaders(largeBody),
    );
    expect(status).toBe(413);
    const parsed = JSON.parse(responseBody);
    expect(parsed.error).toBe('Payload too large');
  });

  it('returns 404 for GET requests (does not announce endpoint)', async () => {
    const { status } = await makeHttpCall(FIXTURE_SECRET, '/internal/rate-limit', 'GET');
    expect(status).toBe(404);
  });

  it('returns 404 for PUT requests (does not announce endpoint)', async () => {
    const { status } = await makeHttpCall(FIXTURE_SECRET, '/internal/rate-limit', 'PUT');
    expect(status).toBe(404);
  });

  it('returns 404 for DELETE requests (does not announce endpoint)', async () => {
    const { status } = await makeHttpCall(FIXTURE_SECRET, '/internal/rate-limit', 'DELETE');
    expect(status).toBe(404);
  });

  it('returns 401 for invalid signature', async () => {
    const body = JSON.stringify({ key: 'test-ip', limit: 10, windowMs: 60_000 });
    const { status } = await makeHttpCall(FIXTURE_SECRET, '/internal/rate-limit', 'POST', body, {
      'x-internal-timestamp': String(Math.floor(Date.now() / 1000)),
      'x-internal-signature': 'bad-sig',
    });
    expect(status).toBe(401);
  });

  it('returns 404 when secret is not set (feature disabled)', async () => {
    const body = JSON.stringify({ key: 'test-ip', limit: 10, windowMs: 60_000 });
    const { status, body: responseBody } = await makeHttpCall(
      '', // Empty secret
      '/internal/rate-limit',
      'POST',
      body,
      buildAuthHeaders(body),
    );
    expect(status).toBe(404);
    const parsed = JSON.parse(responseBody);
    expect(parsed.error).toBe('Not found');
  });

  it('returns 400 for invalid body (missing fields)', async () => {
    const body = '{"key":"test-ip"}';
    const { status } = await makeHttpCall(
      FIXTURE_SECRET,
      '/internal/rate-limit',
      'POST',
      body,
      buildAuthHeaders(body),
    );
    expect(status).toBe(400);
  });
});
