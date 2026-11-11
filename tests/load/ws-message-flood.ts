/**
 * WS message flood — k6.
 *
 * N VUs keep a socket open and fire inbound messages at a rate the worker's
 * per-connection rate limiter accepts, so the measurement is the message path
 * and not the limiter.
 *
 * WHY THE RATE IS LOW ON PURPOSE: `ping` falls into the worker's `_default`
 * bucket (capacity 10, refill 5/s) and under the GLOBAL limit of 60 messages
 * per MINUTE per connection; three violations close the socket (see
 * apps/worker/src/ws/rate-limiter.ts). Firing 50 msg/s per connection — the
 * previous default — made every sample a `RATE_LIMITED` reply and closed the
 * socket within a second, while the only check ("connected") still passed: a
 * green gate measuring the limiter. Load now comes from CONCURRENCY (many
 * connections at 1 msg/s), which is also the real production shape.
 *
 * Run locally:
 *   k6 run tests/load/ws-message-flood.ts
 *
 * Environment variables:
 *   WS_URL            — WebSocket server URL (default: ws://localhost:3000/ws)
 *   FLOOD_VUS         — concurrent connections (default: 50)
 *   FLOOD_MESSAGES    — messages per VU per second (default: 1; keep <= 1 to stay
 *                       under the 60/min per-connection global cap)
 *   FLOOD_DURATION    — scenario duration, k6 duration format (default: 30s)
 *   P95_MS            — p95 round-trip latency threshold, ms (default: 500)
 *   CHECK_RATE        — check() success threshold, rate (default: 0.95)
 */

import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import ws from 'k6/ws';

declare const __ENV: Record<string, string>;

const wsUrl = __ENV.WS_URL ?? 'ws://localhost:3000/ws';
// The worker rejects an upgrade with no allowed Origin (CSWSH protection), so a
// probe against a deployed worker must send one; locally it stays absent.
const origin = __ENV.ORIGIN ?? '';
const connectParams = origin === '' ? null : { headers: { Origin: origin } };
const floodVus = Number(__ENV.FLOOD_VUS ?? 50);
const floodMessages = Number(__ENV.FLOOD_MESSAGES ?? 1);
const floodDuration = __ENV.FLOOD_DURATION ?? '30s';
const p95Ms = Number(__ENV.P95_MS ?? 500);
const checkRate = Number(__ENV.CHECK_RATE ?? 0.95);

// Round-trip latency: connect → send → receive response → delta.
// k6 evaluates thresholds from an object of metric -> expressions.
const rtLatency = new Trend('ws_message_flood_rt_latency', true);
// Any rate-limited or non-pong reply means the run measured the limiter, not
// the message path. A zero-count threshold turns that into a red gate instead
// of a green one.
const rateLimited = new Counter('ws_message_flood_rate_limited');
const pongs = new Counter('ws_message_flood_pongs');

export const options = {
  scenarios: {
    flood: {
      executor: 'constant-vus',
      vus: floodVus,
      duration: floodDuration,
      exec: 'flood',
      tags: { test_type: 'load', endpoint: 'ws-message-flood' },
    },
  },
  thresholds: {
    // p95 round-trip latency must stay under P95_MS
    'ws_message_flood_rt_latency{test_type:load,endpoint:ws-message-flood}': [`p(95)<${p95Ms}`],
    // Overall check success rate must stay above CHECK_RATE.
    'checks{test_type:load,endpoint:ws-message-flood}': [`rate>${checkRate}`],
    // The flood must actually reach the handler: no rate limiting, and pongs
    // recorded. Without these two the run is green while measuring nothing.
    ws_message_flood_rate_limited: ['count==0'],
    ws_message_flood_pongs: ['count>0'],
  },
};

// ONE payload type, on purpose: `ping` is the only inbound message with no side
// effect. Flooding with queue:join would enqueue ghost players and could create
// duels on staging, and duel:cancel would cancel real duels — a load test is not
// allowed to touch match state or funds.
const ping = JSON.stringify({ type: 'ping' });

/**
 * Send `floodMessages` messages per second from an open socket.
 * Measures round-trip latency (send → response).
 */
function _flood(socket: { send(msg: string): void }, done: () => void): void {
  let intervalId: ReturnType<typeof setInterval>;
  let lastSend = 0;
  let pongsSeen = 0;

  socket.on('open', () => {
    // floodMessages per second per VU: 1 -> one send every 1000 ms.
    const interval = 1000 / Math.max(floodMessages, 1);

    intervalId = setInterval(() => {
      lastSend = Date.now();
      socket.send(ping);
    }, interval);

    socket.on('message', (raw: string) => {
      // Round-trip: time between the last send() and response receipt.
      // With N messages queued per interval this is a lower bound, but the
      // reply type is what makes it meaningful: RATE_LIMITED replies are
      // counted apart and fail the run.
      let type = '';
      try {
        type = JSON.parse(String(raw)).type ?? '';
      } catch {
        type = 'unparsable';
      }
      if (type === 'pong') {
        pongsSeen++;
        pongs.add(1);
        rtLatency.add(Date.now() - lastSend);
      } else {
        rateLimited.add(1);
      }
    });
  });

  socket.on('close', () => {
    clearInterval(intervalId);
    check(
      null,
      { 'received pong replies (not rate-limited)': () => pongsSeen > 0 },
      { endpoint: 'ws-message-flood' },
    );
    done();
  });

  socket.on('error', () => {
    // Connection-level errors; the check below captures clean closure.
  });
}

export function flood(): void {
  const response = ws.connect(wsUrl, connectParams, (socket) => {
    _flood(socket, () => {});
  });

  check(response, {
    connected: (r) => r && r.connection !== undefined,
  });
}
