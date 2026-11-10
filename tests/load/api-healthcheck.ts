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
 */

import { check, sleep } from 'k6';
import http from 'k6/http';

declare const __ENV: Record<string, string>;

const baseUrl = __ENV.BASE_URL ?? 'http://localhost:3000';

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
    // p95 response time must be under 500ms
    'http_req_duration{test_type:load,endpoint:healthcheck,http_req_method:GET,http_req_url:/api/healthcheck}':
      ['p(95)<500'],
    // Error rate below 1 %
    'http_req_failed{test_type:load,endpoint:healthcheck,http_req_method:GET,http_req_url:/api/healthcheck}':
      ['rate<0.01'],
  },
};

export function healthcheck(): void {
  const res = http.get(`${baseUrl}/api/healthcheck`);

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
    'p95 < 500ms': (r) => r.timings.duration < 500,
  });

  // Think-time: without it each VU fires back-to-back requests and the run stops
  // measuring a user against the API and starts measuring the VU loop.
  sleep(1);
}
