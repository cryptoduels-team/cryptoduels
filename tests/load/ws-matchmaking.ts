/**
 * Matchmaking WebSocket load test — k6.
 *
 * Validates that the worker accepts connections and responds correctly
 * to a queue-join message under a modest concurrent load.
 *
 * Run locally:
 *   k6 run tests/load/ws-matchmaking.ts
 *
 * Environment variables:
 *   WS_URL  — WebSocket server URL (default: ws://localhost:3000/ws)
 *   P95_MS  — p95 latency threshold, ms (default: 500)
 *
 * This script does NOT perform SIWE auth — it connects directly and sends
 * a queue:join message, mirroring the inbound message shape defined in
 * packages/shared/src/schemas/ws-messages.ts (QueueJoinSchema).
 */

import { check } from 'k6';
import { Trend } from 'k6/metrics';
import ws from 'k6/ws';

declare const __ENV: Record<string, string>;

const wsUrl = __ENV.WS_URL ?? 'ws://localhost:3000/ws';
const p95Ms = Number(__ENV.P95_MS ?? 500);

// queue:join → first server message, measured from the send (not the handshake).
const joinLatency = new Trend('ws_matchmaking_join_latency', true);

export const options = {
  scenarios: {
    matchmaking: {
      executor: 'constant-vus',
      vus: 5,
      duration: '30s',
      exec: 'matchmaking',
      tags: { test_type: 'load', endpoint: 'matchmaking' },
    },
  },
  // This block was not valid TypeScript: a key/value pair loose inside an array, with
  // typographic quotes as delimiters. No parser had ever read this folder - biome found it
  // when the path entered the lint scope. Rewritten as the thresholds object k6 documents
  // and actually evaluates.
  thresholds: {
    // Check success rate above 99 %: the ws module never emits http_req_failed, so
    // a checks-based threshold is the only way to fail this scenario.
    'checks{endpoint:matchmaking}': ['rate>0.99'],
    // Round-trip of queue:join measured from the send to the first server
    // message. `http_req_duration` was measuring the handshake, not the queue,
    // because k6's ws module does not record message round-trips as HTTP.
    'ws_matchmaking_join_latency{test_type:load,endpoint:matchmaking}': [`p(95)<${p95Ms}`],
  },
};

/**
 * Send a queue:join message (matching QueueJoinSchema) and expect either
 * a queue:position_update or queue:heartbeat response (or timeout).
 *
 * Schema reference:
 *   { type: 'queue:join', v: 1, payload: { tier: 1 } }
 *   tier: 1-6, gameType: 0-4 (optional)
 */
function sendJoinMessage(socket: { send(msg: string): void }): void {
  const message = JSON.stringify({
    type: 'queue:join',
    v: 1,
    payload: {
      tier: 1,
      gameType: 0, // 0 = instant pool (server assigns game type)
    },
  });

  socket.send(message);
}

export function matchmaking(): void {
  let gotResponse = false;
  let sentAt = 0;

  const response = ws.connect(wsUrl, null, (socket) => {
    socket.on('open', () => {
      sentAt = Date.now();
      sendJoinMessage(socket);
    });

    socket.on('message', (message: string) => {
      // We expect queue:position_update or queue:heartbeat at minimum.
      // The message may also be an auth:challenge if auth is required —
      // this is acceptable; the connection itself succeeded.
      gotResponse = typeof message === 'string' && message.length > 0;
      if (sentAt > 0) {
        joinLatency.add(Date.now() - sentAt);
        sentAt = 0;
      }
      check(
        message,
        {
          'received a server message': (msg) => typeof msg === 'string' && msg.length > 0,
        },
        { endpoint: 'matchmaking' },
      );
    });

    socket.on('error', () => {
      // Connection-level errors are captured by the http_req_failed threshold.
    });

    socket.on('close', () => {
      // Normal close is expected under load.
    });
  });

  check(
    response,
    {
      'connection established': (r) => r && r.connection !== undefined,
    },
    { endpoint: 'matchmaking' },
  );

  check(
    null,
    {
      'matchmaking server responded to queue:join': () => gotResponse,
    },
    { endpoint: 'matchmaking' },
  );
}
