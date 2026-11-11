/**
 * WS reconnect storm — k6.
 *
 * VUs connect and disconnect in a tight loop for the scenario duration,
 * measuring the connect-to-open handshake latency.
 *
 * Run locally:
 *   k6 run tests/load/ws-reconnect-storm.ts
 *
 * Environment variables:
 *   WS_URL            — WebSocket server URL (default: ws://localhost:3000/ws)
 *   RECONNECT_VUS     — concurrent VUs cycling connect/disconnect (default: 20)
 *   RECONNECT_DURATION — scenario duration, k6 duration format (default: 30s)
 *   P95_MS            — p95 handshake latency threshold, ms (default: 500)
 *   CONNECT_RATE      — connect success threshold, rate (default: 0.95)
 *
 * This script does NOT perform SIWE auth — it connects directly,
 * mirroring the lowest-level handshake the rate limiter sees.
 */

import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import ws from 'k6/ws';

declare const __ENV: Record<string, string>;

const wsUrl = __ENV.WS_URL ?? 'ws://localhost:3000/ws';
// The worker rejects an upgrade with no allowed Origin (CSWSH protection), so a
// probe against a deployed worker must send one; locally it stays absent.
const origin = __ENV.ORIGIN ?? '';
const connectParams = origin === '' ? null : { headers: { Origin: origin } };
const reconnectVus = Number(__ENV.RECONNECT_VUS ?? 20);
const reconnectDuration = __ENV.RECONNECT_DURATION ?? '30s';
const p95Ms = Number(__ENV.P95_MS ?? 500);
const connectRate = Number(__ENV.CONNECT_RATE ?? 0.95);

// Handshake latency: connect() → socket 'open' callback fired.
const handshakeLatency = new Trend('ws_reconnect_handshake_latency', true);

export const options = {
  scenarios: {
    reconnect: {
      executor: 'constant-vus',
      vus: reconnectVus,
      duration: reconnectDuration,
      exec: 'reconnect',
      tags: { test_type: 'load', endpoint: 'ws-reconnect-storm' },
    },
  },
  thresholds: {
    // p95 handshake must stay under P95_MS
    'ws_reconnect_handshake_latency{test_type:load,endpoint:ws-reconnect-storm}': [
      `p(95)<${p95Ms}`,
    ],
    // Connect success rate must stay above CONNECT_RATE.
    'checks{test_type:load,endpoint:ws-reconnect-storm}': [`rate>${connectRate}`],
  },
};

/**
 * Connect to the WS, measure the open-handshake latency, then close.
 * Repeats until the scenario duration expires.
 *
 * `startedAt` is taken immediately BEFORE `ws.connect()`: measuring from the
 * previous socket's close instead (the original code) reported close→open,
 * which folds the 100 ms reconnect sleep and the teardown itself into the
 * "handshake" number, and produced a ~1.7e12 ms sample on the first iteration
 * because the initial watermark was 0.
 */
function reconnectLoop(socket: { send(msg: string): void }, startedAt: number): void {
  socket.on('open', () => {
    handshakeLatency.add(Date.now() - startedAt);
    check(null, {
      'socket opened': () => true,
    });
  });

  socket.on('error', () => {
    // Connection error before open — captured by the check below.
  });

  socket.on('close', (reason: number, description: string) => {
    check(
      { code: reason, desc: description },
      {
        'closed cleanly (no 1011 crash)': (c) => {
          // 1011 = Internal Error (server crash). Any other close reason
          // is acceptable — normal close, server-initiated, or client-initiated.
          return c.code !== 1011 && c.code !== undefined;
        },
      },
      { endpoint: 'ws-reconnect-storm' },
    );
  });
}

export function reconnect(): void {
  while (true) {
    const startedAt = Date.now();
    const response = ws.connect(wsUrl, connectParams, (socket) => reconnectLoop(socket, startedAt));

    check(response, {
      connectionReturned: (r) => r && r.connection !== undefined,
    });

    // Wait for the close event to fire and the 'close' handler to run,
    // so the cleanup check above runs before re-connecting.
    // 100 ms is enough for the close callback to execute on the main thread.
    sleep(0.1);
  }
}
