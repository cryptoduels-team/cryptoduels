# Profiling del Worker Node.js con Clinic.js

> Complemento server-side de k6. k6 mide latencias desde el cliente; clinic.js diagnostica por qué el worker es lento.
> Usar cuando los thresholds k6 fallan y el problema no está en la red ni en el código de test.

## Instalación

```bash
pnpm add -g clinic
# Verificar
clinic --version
```

## Las 4 herramientas

| Herramienta | Diagnóstica | Overhead | Cuándo usarla |
|---|---|---|---|
| `clinic doctor` | Health check general: CPU, I/O, event loop | ~5% | Primera pasada — orienta hacia dónde ir |
| `clinic flame` | CPU flamegraph — qué función consume más tiempo | ~5% | CPU alto, latencia p99 elevada |
| `clinic bubbleprof` | Async delays — tiempo idle entre callbacks/promises | ~5% | Matchmaking queue lenta, p99 matchmaking > SLO |
| `clinic heapprofiler` | Memory leaks — objetos que crecen sin GC | ~3% | Memoria del worker sube con conexiones WS |

## Workflow CryptoDuels: k6 + clinic.js en paralelo

```bash
# Terminal 1: arrancar el worker perfilado
npx clinic doctor -- node apps/worker/dist/index.js

# Terminal 2: disparar carga con k6 (mismo staging o local)
k6 run tests/load/ws-concurrent.ts \
  --env WS_URL=ws://localhost:8080/ws \
  --env SMOKE=true   # ramp reducido: 10 VUs x 30s

# Al terminar k6, Ctrl+C en Terminal 1
# clinic abre automáticamente el reporte HTML en el browser
```

## Paso a paso: Doctor → Flame → fix → verificar

### 1. clinic doctor — health check

```bash
npx clinic doctor -- node apps/worker/dist/index.js
# Genera: .clinic/<pid>-clinic-doctor/
# Abre reporte HTML con categoría: CPU / I/O / Memory / Event Loop
```

Categorías de diagnóstico:
- **CPU**: función síncrona bloqueante en el event loop (crypto, JSON parse de payloads grandes)
- **I/O**: esperas largas en Redis, DB, o RPC Ronin/Alchemy
- **Memory**: referencias que no se liberan (listeners WS no removidos, maps que crecen)
- **Event Loop**: delays > 10ms sostenidos = el servidor no puede procesar nuevas conexiones

### 2. clinic flame — CPU flamegraph

```bash
npx clinic flame -- node apps/worker/dist/index.js
# Genera flamegraph interactivo
# Barras anchas = función que consume mucho tiempo total
```

Pattern típico en workers WS bajo carga:
- JSON parse/stringify de mensajes grandes → migrar a `fast-json-stringify` o reducir payload
- `crypto` síncrono → mover a `worker_threads` o usar versiones async
- Regex costosas en validación de mensajes → precompilar y cachear

### 3. clinic bubbleprof — async delays

```bash
npx clinic bubbleprof -- node apps/worker/dist/index.js
# Muestra burbujas de tiempo: a qué espera el servidor entre operaciones async
```

Relevante para CryptoDuels:
- Matchmaking: tiempo idle entre `enqueue` → Redis sorted set → `pair` → emit `duel_matched`
- VRF callback: tiempo de espera entre dispatch y respuesta on-chain
- Burbujas grandes en Redis pipeline → evaluar `pipeline()` vs llamadas individuales

### 4. clinic heapprofiler — memory leaks en conexiones WS

```bash
npx clinic heapprofiler -- node apps/worker/dist/index.js
# Tomar snapshot antes de carga, durante, y después
# Buscar objetos que crecen sin decrecer (especialmente con GC forzado)
```

Pattern típico en workers WS:
- Listeners `ws.on('message', ...)` sin `removeListener` al cerrar → cada reconexión duplica listeners
- Maps de estado de duelo que no se limpian al resolver → `duelStateMap` que crece con el tiempo
- Referencia a `socket` dentro de closure que impide GC al desconectar

## Ejemplo: fix de event loop blocking en matchmaking

```typescript
// ANTES — crypto síncrono en hot path (bloquea event loop para todos)
function generateDuelId(): string {
  return crypto.randomBytes(16).toString('hex')  // síncrono, bloquea ~0.1ms
}

// DESPUÉS — crypto async
import { randomBytes } from 'node:crypto'
async function generateDuelId(): Promise<string> {
  return new Promise((resolve, reject) =>
    randomBytes(16, (err, buf) => err ? reject(err) : resolve(buf.toString('hex')))
  )
}
```

Resultados esperados tras fix: latencia p99 matchmaking baja ~20-40% con 100+ VUs concurrentes.

## Integración con k6: ciclo completo

```bash
# 1. Baseline sin carga
npx clinic doctor -- node apps/worker/dist/index.js &
sleep 5  # esperar arranque
curl http://localhost:8080/health  # verificar worker activo
kill %1

# 2. Con carga k6 (30s smoke)
npx clinic flame -- node apps/worker/dist/index.js &
sleep 5
k6 run tests/load/ws-matchmaking.ts --env WS_URL=ws://localhost:8080/ws --env SMOKE=true
kill %1  # clinic genera reporte automáticamente

# 3. Comparar p99 antes/después en terminal k6:
# ws_matchmaking p99: 6100ms → 3800ms (tras fix event loop)
```

## Notas de overhead en producción

- Overhead: 2-5% CPU adicional — aceptable para staging Railway, NO en producción bajo carga real
- Para producción: `--prof` de Node.js nativo (sin overhead visual, requiere `node --prof-process`)
- clinic.js no soporta worker_threads profiling nativo; usar `--inspect` + Chrome DevTools si el fix ya migró operaciones costosas a threads

## Sources

- [Clinic.js GitHub](https://github.com/clinicjs/node-clinic)
- [Clinic Doctor docs](https://clinicjs.org/documentation/doctor/)
- [Node.js Performance Profiling con Clinic.js](https://dev.to/axiom_agent/nodejs-performance-profiling-in-production-v8-flame-graphs-clinicjs-and-heap-snapshots-2d70)
