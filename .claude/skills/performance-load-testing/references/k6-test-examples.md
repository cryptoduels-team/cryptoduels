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

## Test: WebSocket matchmaking (CryptoDuels worker, k6 v1.7+)

```typescript
// apps/worker/tests/load/ws-matchmaking.ts
// IMPORTANTE: usar k6/websockets (estable v1.7+), NO k6/ws (legacy) ni k6/experimental/websockets (removido)
import { WebSocket } from 'k6/websockets'
import { check } from 'k6'
import { Trend, Counter } from 'k6/metrics'

const WS_URL = __ENV.WS_URL || 'ws://localhost:8080/ws'

const matchLatency = new Trend('match_latency_ms', true)
const resolveLatency = new Trend('resolve_latency_ms', true)
const errors = new Counter('ws_errors')

export const options = {
  thresholds: {
    match_latency_ms: ['p(95)<500', 'p(99)<1000'],
    resolve_latency_ms: ['p(95)<5000', 'p(99)<8000'],
    ws_errors: ['count<5'],
  },
  scenarios: {
    concurrent_duels: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: 25 },
        { duration: '4m',  target: 100 }, // 100 jugadores concurrentes
        { duration: '30s', target: 0 },
      ],
    },
  },
}

export default function () {
  // Asume token SIWE pre-generado por VU (setup() externo)
  const token = `vu-${__VU}-${Date.now()}`
  const ws = new WebSocket(WS_URL, [], { headers: { Authorization: `Bearer ${token}` } })

  let enqueueAt = 0
  let matchAt = 0

  ws.addEventListener('open', () => {
    enqueueAt = Date.now()
    ws.send(JSON.stringify({ type: 'enqueue', tier: 1, gameType: 'coinflip' }))
  })

  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data as string)
    if (msg.type === 'duel_matched') {
      matchAt = Date.now()
      matchLatency.add(matchAt - enqueueAt)
    }
    if (msg.type === 'duel_resolved') {
      resolveLatency.add(Date.now() - matchAt)
      ws.close(1000, 'test complete')
    }
  })

  ws.addEventListener('error', () => { errors.add(1) })
  ws.addEventListener('close', (e) => {
    check(e, { 'closed normally': (ev) => ev.code === 1000 })
  })
}
```

**Notas:**
- `WebSocket` global en `k6/websockets` (event loop unico, sin callbacks anidados estilo `k6/ws`)
- Close code 1000 = normal closure; otros códigos indican fallo del worker
- Para tests reales, generar token SIWE con `setup()` que firme con un private key de prueba
