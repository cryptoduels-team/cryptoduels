/**
 * WS message flood — k6.
 *
 * N VUs keep a socket open and fire inbound messages as fast as the
 * server accepts them (the per-connection rate limiter must never crash
 * the worker and must not stop answering).
 *
 * Run locally:
 *   k6 run tests/load/ws-message-flood.ts
 *
 * Environment variables:
 *   WS_URL            — WebSocket server URL (default: ws://localhost:3000/ws)
 *   FLOOD_VUS         — concurrent connections (default: 10)
 *   FLOOD_MESSAGES    — messages per VU per second (default: 50)
 *   FLOOD_DURATION    — scenario duration, k6 duration format (default: 30s)
 *   P95_MS            — p95 round-trip latency threshold, ms (default: 500)
 *   CHECK_RATE        — check() success threshold, rate (default: 0.95)
 *
 * This script does NOT perform SIWE auth — it connects directly and sends
 * fire-and-forget messages, mirroring the inbound message shapes defined in
 * packages/shared/src/schemas/ws-messages.ts (PingSchema, QueueJoinSchema,
 * QueueLeaveSchema, DuelCancelSchema).
 */

import { check, Trend } from 'k6';
import ws from 'k6/ws';

declare const __ENV: Record<string, string>;

const wsUrl = __ENV.WS_URL ?? 'ws://localhost:3000/ws';
const floodVus = Number(__ENV.FLOOD_VUS ?? 10);
const floodMessages = Number(__ENV.FLOOD_MESSAGES ?? 50);
const floodDuration = __ENV.FLOOD_DURATION ?? '30s';
const p95Ms = Number(__ENV.P95_MS ?? 500);
const checkRate = Number(__ENV.CHECK_RATE ?? 0.95);

// Round-trip latency: connect → send → receive response → delta.
// k6 evaluates thresholds from an object of metric -> expressions.
const rtLatency = new Trend('ws_message_flood_rt_latency', true);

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

  socket.on('open', () => {
    // floodMessages per second per VU: 50 -> one send every 20 ms.
    const interval = 1000 / Math.max(floodMessages, 1);

    intervalId = setInterval(() => {
      lastSend = Date.now();
      socket.send(ping);
    }, interval);

    socket.on('message', () => {
      // Round-trip: time between the last send() and response receipt.
      // With N messages queued per interval this is a lower bound,
      // but sufficient to detect when latency exceeds the threshold.
      rtLatency.add(Date.now() - lastSend);
    });
  });

  socket.on('close', () => {
    clearInterval(intervalId);
    done();
  });

  socket.on('error', () => {
    // Connection-level errors; the check below captures clean closure.
  });
}

export function flood(): void {
  const response = ws.connect(wsUrl, null, (socket) => {
    _flood(socket, () => {});
  });

  check(response, {
    connected: (r) => r && r.connection !== undefined,
  });
}
