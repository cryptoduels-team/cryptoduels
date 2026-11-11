/**
 * API healthcheck load test — k6.
 *
 * Validates that the local/preview instance responds within latency
 * thresholds under a modest concurrent load.
 *
 * Run locally:
 *   k6 run tests/load/api-healthcheck.ts
 *
 * Environment variables:
 *   BASE_URL   — application base URL (default: http://localhost:3000)
 *   HEALTH_PATH — probe path (default: /api/healthcheck; use /healthz for the worker)
 *   P95_MS     — p95 latency threshold, ms (default: 500)
 */

import { check, sleep } from 'k6';
import http from 'k6/http';

declare const __ENV: Record<string, string>;

const baseUrl = __ENV.BASE_URL ?? 'http://localhost:3000';
// Path is a knob because the web app and the worker expose different probes:
// /api/healthcheck on the app, /healthz on the worker's health server.
const healthPath = __ENV.HEALTH_PATH ?? '/api/healthcheck';
const p95Ms = Number(__ENV.P95_MS ?? 500);

export const options = {
  scenarios: {
    healthcheck: {
      executor: 'constant-vus',
      vus: 10,
      duration: '30s',
      exec: 'healthcheck',
      tags: { test_type: 'load', endpoint: 'healthcheck' },
    },
  },
  // k6 evaluates thresholds from an object of metric -> expressions. The previous form used
  // the `metric*expression` syntax deprecated since k6 0.26, and put it inside an array, so
  // k6 would never have evaluated these thresholds at all.
  thresholds: {
    // p95 response time must be under P95_MS ms (default: 500).
    [`http_req_duration{test_type:load,endpoint:healthcheck,http_req_method:GET,http_req_url:${healthPath}}`]:
      [`p(95)<${p95Ms}`],
    // Error rate below 1 %
    [`http_req_failed{test_type:load,endpoint:healthcheck,http_req_method:GET,http_req_url:${healthPath}}`]:
      ['rate<0.01'],
  },
};

export function healthcheck(): void {
  const res = http.get(`${baseUrl}${healthPath}`);

  check(res, {
    'status is 200': (r) => r.status === 200,
    'json body has ok field': (r) => {
      try {
        const body = JSON.parse(r.body);
        return typeof body === 'object' && body !== null && 'ok' in body;
      } catch {
        return false;
      }
    },
    [`p95 < ${p95Ms}ms`]: (r) => r.timings.duration < p95Ms,
  });

  // Think-time: without it each VU fires back-to-back requests and the run stops
  // measuring a user against the API and starts measuring the VU loop.
  sleep(1);
}
