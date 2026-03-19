# k6 Test Examples — CryptoDuels

> Referencia completa de scripts k6 para load testing. Ver skill principal para contexto.

## Test basico: Average Load

```javascript
// tests/load/api-average.js
import http from 'k6/http'
import { check, sleep } from 'k6'

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000'

export const options = {
  thresholds: {
    http_req_failed: ['rate<0.01'],        // < 1% errores
    http_req_duration: ['p(95)<500', 'p(99)<1000'], // p95 < 500ms, p99 < 1s
  },
  scenarios: {
    average_load: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: 20 },  // ramp up
        { duration: '2m',  target: 50 },  // sustain 50 VUs
        { duration: '30s', target: 0 },   // ramp down
      ],
    },
  },
}

// Login una vez y reusar token
export function setup() {
  const res = http.post(`${BASE_URL}/api/auth/callback/credentials`, JSON.stringify({
    email: 'admin@cryptoduels.com',
    password: 'admin123',
  }), { headers: { 'Content-Type': 'application/json' } })

  const cookies = res.cookies
  return { cookies }
}

export default function (data) {
  // GET clientes (paginado)
  const res = http.get(`${BASE_URL}/api/clientes?page=1&limit=20`, {
    cookies: data.cookies,
  })
  check(res, {
    'status 200': (r) => r.status === 200,
    'has data': (r) => JSON.parse(r.body).success === true,
  })
  sleep(1) // Simular tiempo de lectura del usuario
}
```

## Test: Spike (pico repentino)

```javascript
// tests/load/api-spike.js
export const options = {
  thresholds: {
    http_req_failed: ['rate<0.05'],         // 5% tolerancia en spike
    http_req_duration: ['p(95)<2000'],      // p95 < 2s (mas tolerante)
  },
  scenarios: {
    spike: {
      executor: 'ramping-vus',
      stages: [
        { duration: '10s', target: 10 },   // baseline
        { duration: '5s',  target: 100 },  // SPIKE
        { duration: '30s', target: 100 },  // sustain spike
        { duration: '10s', target: 10 },   // recover
        { duration: '30s', target: 10 },   // verify recovery
      ],
    },
  },
}
```

## Test: Breakpoint (encontrar limite)

```javascript
// tests/load/api-breakpoint.js
export const options = {
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: true }],
    http_req_duration: ['p(99)<1000'],
  },
  scenarios: {
    breaking: {
      executor: 'ramping-vus',
      stages: [
        { duration: '1m', target: 50 },
        { duration: '1m', target: 100 },
        { duration: '1m', target: 150 },
        { duration: '1m', target: 200 },
        // Abort automatico cuando falla el threshold
      ],
    },
  },
}
```

## Ejecutar

```bash
# Local
k6 run tests/load/api-average.js --env BASE_URL=http://localhost:3000

# Con output JSON (para CI)
k6 run tests/load/api-average.js --out json=results.json

# Contra staging
k6 run tests/load/api-average.js --env BASE_URL=https://staging.cryptoduels.com
```
