# k6 Test Examples — CryptoDuels

> Referencia completa de scripts k6 **v2.4.0** para load testing. Ver skill principal para contexto.
> `k6/websockets` es el módulo moderno; **los tres scripts WS del repo usan `k6/ws`** (legacy, sigue soportado y su `ws.connect(url, params, cb)` con callback encaja con medir handshake y round-trip). No mezclar APIs en un mismo script: los métricas y el ciclo de vida son distintos. `k6/experimental/websockets` ya no existe.
> Desde v2.4.0, crear una conexión en el **init context** es un error explícito ([#6379](https://github.com/grafana/k6/pull/6379)): los ejemplos de abajo conectan dentro de la función del escenario, no a nivel de módulo.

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

## Test: WS Concurrent — N conexiones sostenidas con heartbeat

```typescript
// tests/load/ws-concurrent.ts
// Escenario 1: N jugadores conectados simultáneamente, heartbeat 30s activo
import { WebSocket } from 'k6/websockets'
import { check, sleep } from 'k6'
import { Trend, Counter, Gauge } from 'k6/metrics'

const WS_URL = __ENV.WS_URL || 'ws://localhost:8080/ws'
const IS_SMOKE = __ENV.SMOKE === 'true'

const connectLatency = new Trend('ws_connect_latency_ms', true)
const heartbeatLatency = new Trend('ws_heartbeat_latency_ms', true)
const wsErrors = new Counter('ws_errors')
const activeConnections = new Gauge('ws_active_connections')

export const options = {
  thresholds: {
    ws_connect_latency_ms: ['p(95)<500', 'p(99)<1000'],
    ws_heartbeat_latency_ms: ['p(99)<200'],  // SLO: p99 < 200ms
    ws_errors: ['count<10'],
  },
  scenarios: {
    sustained_connections: {
      executor: 'ramping-vus',
      stages: IS_SMOKE
        ? [{ duration: '30s', target: 10 }, { duration: '30s', target: 0 }]
        : [
            { duration: '1m',  target: 100 },  // ramp a 100 VUs
            { duration: '3m',  target: 100 },  // sostener 100 conexiones
            { duration: '2m',  target: 500 },  // escalar a 500
            { duration: '3m',  target: 500 },  // sostener
            { duration: '1m',  target: 0 },    // ramp down
          ],
    },
  },
}

export default function () {
  const token = `vu-token-${__VU}-${__ITER}`
  const connectStart = Date.now()

  const ws = new WebSocket(WS_URL, [], {
    headers: { Authorization: `Bearer ${token}` },
  })

  ws.addEventListener('open', () => {
    connectLatency.add(Date.now() - connectStart)
    activeConnections.add(1)
  })

  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data as string)
    if (msg.type === 'pong' && msg.sentAt) {
      heartbeatLatency.add(Date.now() - msg.sentAt)
    }
  })

  ws.addEventListener('error', () => wsErrors.add(1))

  ws.addEventListener('close', (e) => {
    activeConnections.add(-1)
    check(e, { 'closed normally': (ev) => ev.code === 1000 })
  })

  // Simular sesión activa: enviar ping cada 30s durante ~2 minutos
  for (let i = 0; i < 4; i++) {
    sleep(30)
    ws.send(JSON.stringify({ type: 'ping', sentAt: Date.now() }))
  }

  ws.close(1000, 'test complete')
}
```

## Test: WS Matchmaking Queue — pair time bajo carga

```typescript
// tests/load/ws-matchmaking.ts
// Escenario 2: N jugadores entran a la cola simultáneamente. Medir tiempo hasta par.
import { WebSocket } from 'k6/websockets'
import { check } from 'k6'
import { Trend, Counter } from 'k6/metrics'

const WS_URL = __ENV.WS_URL || 'ws://localhost:8080/ws'

const matchLatency = new Trend('matchmaking_pair_latency_ms', true)
const resolveLatency = new Trend('duel_resolve_latency_ms', true)
const wsErrors = new Counter('ws_errors')

export const options = {
  thresholds: {
    matchmaking_pair_latency_ms: ['p(95)<3000', 'p(99)<6000'],  // SLO: p99 < 6s
    duel_resolve_latency_ms: ['p(95)<5000', 'p(99)<8000'],
    ws_errors: ['count<5'],
  },
  scenarios: {
    matchmaking_queue: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: 20 },
        { duration: '4m',  target: 100 },
        { duration: '30s', target: 0 },
      ],
    },
  },
}

export default function () {
  const token = `vu-token-${__VU}-${__ITER}`
  const ws = new WebSocket(WS_URL, [], {
    headers: { Authorization: `Bearer ${token}` },
  })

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
      ws.close(1000, 'duel complete')
    }
  })

  ws.addEventListener('error', () => wsErrors.add(1))
  ws.addEventListener('close', (e) => {
    check(e, { 'closed normally': (ev) => ev.code === 1000 })
  })
}
```

## Test: WS Message Flood — burst de acciones de duelo

```typescript
// tests/load/ws-message-flood.ts
// Escenario 3: simular burst de duel.action.* messages (alta frecuencia por VU)
import { WebSocket } from 'k6/websockets'
import { sleep } from 'k6'
import { Trend, Counter } from 'k6/metrics'

const WS_URL = __ENV.WS_URL || 'ws://localhost:8080/ws'
const MSG_RATE = 10  // mensajes/s por VU

const msgLatency = new Trend('ws_action_latency_ms', true)
const wsErrors = new Counter('ws_errors')

export const options = {
  thresholds: {
    ws_action_latency_ms: ['p(99)<200'],  // SLO mensaje: p99 < 200ms
    ws_errors: ['count<20'],
  },
  scenarios: {
    message_flood: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: 50 },
        { duration: '2m',  target: 50 },
        { duration: '30s', target: 0 },
      ],
    },
  },
}

export default function () {
  const token = `vu-token-${__VU}-${__ITER}`
  const ws = new WebSocket(WS_URL, [], {
    headers: { Authorization: `Bearer ${token}` },
  })

  const sentAt: Record<string, number> = {}

  ws.addEventListener('open', () => {
    // Simular burst: 10 mensajes/s durante 2 minutos
    for (let i = 0; i < 120 * MSG_RATE; i++) {
      const id = `${__VU}-${i}`
      sentAt[id] = Date.now()
      ws.send(JSON.stringify({ type: 'duel.action.move', id, payload: { move: 'A' } }))
      sleep(1 / MSG_RATE)
    }
    ws.close(1000, 'flood complete')
  })

  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data as string)
    if (msg.type === 'duel.action.ack' && sentAt[msg.id]) {
      msgLatency.add(Date.now() - sentAt[msg.id])
      delete sentAt[msg.id]
    }
  })

  ws.addEventListener('error', () => wsErrors.add(1))
}
```

## Test: WS Reconnect Storm — kill connections y medir recovery

```typescript
// tests/load/ws-reconnect-storm.ts
// Escenario 4: cerrar conexiones abruptamente, medir tiempo de reconexión y re-auth
import { WebSocket } from 'k6/websockets'
import { sleep } from 'k6'
import { Trend, Counter } from 'k6/metrics'

const WS_URL = __ENV.WS_URL || 'ws://localhost:8080/ws'

const reconnectLatency = new Trend('ws_reconnect_latency_ms', true)
const wsErrors = new Counter('ws_errors')

export const options = {
  thresholds: {
    ws_reconnect_latency_ms: ['p(95)<2000', 'p(99)<4000'],
    ws_errors: ['count<20'],
  },
  scenarios: {
    reconnect_storm: {
      executor: 'constant-vus',
      vus: 100,
      duration: '3m',
    },
  },
}

export default function () {
  const token = `vu-token-${__VU}-${__ITER}`

  // Conexión inicial — mantener 30s
  let ws = new WebSocket(WS_URL, [], { headers: { Authorization: `Bearer ${token}` } })
  ws.addEventListener('error', () => wsErrors.add(1))
  sleep(30)

  // Simular corte abrupto (code 1006 = abnormal closure, sin close frame)
  ws.close(1006, 'simulated disconnect')

  // Medir reconnect + re-auth
  const reconnectStart = Date.now()
  ws = new WebSocket(WS_URL, [], { headers: { Authorization: `Bearer ${token}` } })

  ws.addEventListener('open', () => {
    reconnectLatency.add(Date.now() - reconnectStart)
    // Re-auth y enqueue inmediato tras reconexión
    ws.send(JSON.stringify({ type: 'auth', token }))
    sleep(10)
    ws.close(1000, 'reconnect test complete')
  })

  ws.addEventListener('error', () => wsErrors.add(1))
}
