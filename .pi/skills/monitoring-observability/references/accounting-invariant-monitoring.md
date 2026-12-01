# monitoring-observability — material de referencia

## Accounting Invariant Monitoring

The critical fund-safety invariant for CryptoDuels Vault:

```
sum(balances[all_players]) + sum(activeEscrows[all_duels]) == USDC.balanceOf(vaultAddress)
```

If this breaks, funds are either lost, stuck, or being drained. This is the **single most important health check** in the system.

> **Estado real (2026-11-18)**: el worker **no** ejecuta hoy este chequeo. `apps/worker/src/duels/reconcile.ts` reconcilia estado de duelos al arrancar, y el sintoma que si se vigila es el monitor `duels-expiring` de `ops/axiom-alerts.json` (un duelo que expira significa que el oraculo o el keeper no lo resolvio). Lo de abajo es el diseno del chequeo pendiente, no codigo existente: si lo implementas, el gate es que emita un evento que un monitor pueda consultar — un log que nadie alerta no protege nada.

### Why It Can Break

| Cause | Example |
|-------|---------|
| Bug in duel resolution | Winner credited but escrow not released |
| Reentrancy / double-spend | `withdraw()` called before state update |
| VRF late callback | Callback arrives after duel cancelled, credits winner twice |
| Operator bug | `createDuel` called with wrong escrow amount |
| Upgrade regression | UUPS upgrade changes storage layout |

### Verification Script (viem)

```typescript
// scripts/verify-invariant.ts — uses viem multicall + readContract
export async function checkInvariant(vault: `0x${string}`, usdc: `0x${string}`, players: `0x${string}`[]) {
  const client = createPublicClient({ chain: ronin, transport: http() })
  // 1. Sum player balances via multicall on vault.balances(addr)
  const results = await client.multicall({ contracts: players.map((addr) => ({
    address: vault, abi: VAULT_ABI, functionName: 'balances' as const, args: [addr],
  }))})
  const totalBalances = results.reduce((sum, b) => sum + (b.result as bigint ?? 0n), 0n)
  // 2. Sum active escrows: vault.getActiveDuelIds() → vault.duels(id).amount × 2
  const duelIds = await client.readContract({ address: vault, abi: VAULT_ABI, functionName: 'getActiveDuelIds' })
  let totalEscrows = 0n
  for (const id of duelIds) {
    const duel = await client.readContract({ address: vault, abi: VAULT_ABI, functionName: 'duels', args: [id] })
    totalEscrows += (duel[2] as bigint) * 2n
  }
  // 3. Compare: expected == USDC.balanceOf(vault)
  const usdcBalance = await client.readContract({ address: usdc, abi: ERC20_ABI, functionName: 'balanceOf', args: [vault] })
  const delta = usdcBalance - (totalBalances + totalEscrows)
  return { totalBalances, totalEscrows, usdcBalance, delta, ok: delta === 0n }
}
```

### Periodic Verification + Structured Log Alert

Run every ~5 min (100 blocks on Ronin) via `setInterval` in the worker or Railway cron. **No implementado aun** (ver nota arriba): el evento debe ser algo que APL pueda filtrar — recuerda que OTLP aplana los campos a `attributes.<campo>` en Axiom, y una query `where action == 'x'` falla con `invalid field` (`docs/runbooks/alerts-axiom.md`).

```typescript
async function invariantCheckLoop() {
  const result = await checkInvariant(VAULT, USDC, knownPlayers)
  if (!result.ok) {
    // Emit a P0 structured log event that must page on-call per alerting-strategy
    logger.fatal({ action: 'invariant.violation', ...result })
  }
}
setInterval(invariantCheckLoop, 5 * 60 * 1000)
```

### Railway Health Check Integration

> ⚠️ **No pongas el invariante en el liveness probe**: devolver 503 por una violacion contable hace que Railway reinicie el worker en bucle sin arreglar nada. El codigo real expone `/healthz` (starting|ready|draining) y `/readyz` (dependencias) y documenta justo ese motivo. El invariante va como **evento + monitor**, no como probe.

Expose the invariant status in the worker health endpoint so Railway restarts on persistent failure:

```typescript
// GET /health — extend existing endpoint
app.get('/health', async (req, res) => {
  const invariant = await checkInvariant(VAULT, USDC, knownPlayers)
  if (!invariant.ok) {
    return res.status(503).json({
      status: 'unhealthy',
      reason: 'INVARIANT_VIOLATION',
      delta: invariant.delta.toString(),
    })
  }
  res.json({ status: 'healthy', invariantDelta: '0' })
})
```

### Dashboard Metric

Track `vault.invariant.delta` as a time-series gauge. Any non-zero value triggers P0 alert. Recommended SLO: `delta == 0` at 100% of checks (no error budget — fund safety is binary).

El monitor tiene que ir en `ops/axiom-alerts.json` (fuente unica) y pasar `pnpm check:alerts` — no lo configures a mano en una consola.

---

## Game Analytics Events

### Event Definitions

| Event | When | Key Properties |
|-------|------|----------------|
| `game_selected` | Player clicks a game card | `gameType`, `source` (lobby/featured) |
| `queue_joined` | Player enters matchmaking | `gameType`, `tierId`, `entryAmount` |
| `queue_left` | Player leaves queue (timeout/cancel) | `gameType`, `tierId`, `waitDurationMs`, `reason` |
| `duel_created` | Operator creates on-chain duel | `duelId`, `gameType`, `tierId`, `entryAmount`, `player1`, `player2` |
| `duel_resolved` | VRF callback resolves duel | `duelId`, `gameType`, `tierId`, `winner`, `loser`, `prizeAmount`, `resolutionMs`, `vrfRequestId` |
| `verification_completed` | Player verifies result on-chain | `duelId`, `gameType`, `verified` (bool), `verificationMethod` |

### Implementation (Vercel Analytics + structured log)

```typescript
import { track } from '@vercel/analytics'

// Frontend — user-facing events
track('game_selected', { gameType: 'CoinFlip', source: 'lobby' })
track('queue_joined', { gameType: 'CoinFlip', tierId: 'tier-2', entryAmount: '5.00' })

// Backend — system events (structured log)
logger.info({
  action: 'duel.resolved',
  duelId: '42',
  gameType: 'CoinFlip',
  tierId: 'tier-2',
  winner: '0xabc...',
  loser: '0xdef...',
  prizeAmount: '9.50',
  resolutionMs: 3200,
})
```

### Win Rate Anomaly Detection

Track per-address win rate to detect manipulation or collusion:

```typescript
interface PlayerStats {
  address: string
  wins: number
  losses: number
  winRate: number  // wins / (wins + losses)
}

function detectWinRateAnomaly(
  player: PlayerStats,
  globalStats: { meanWinRate: number; stdDev: number },
  sigmaThreshold = 3,
): boolean {
  if (player.wins + player.losses < 20) return false  // minimum sample size
  const zScore = (player.winRate - globalStats.meanWinRate) / globalStats.stdDev
  return Math.abs(zScore) > sigmaThreshold
}

// On anomaly detection:
if (detectWinRateAnomaly(player, globalStats)) {
  // Emit a P1 structured log event for analytics review
  logger.warn({ action: 'analytics.win_rate_anomaly', ...result })
}
```

Expected win rate for fair VRF games is ~50%. Alert thresholds:
- **> 3 sigma** (win rate > ~65% over 20+ duels): `warning` — flag for review
- **> 4 sigma** (win rate > ~70% over 50+ duels): `error` — auto-restrict from matchmaking

### Sybil Detection Signals

Track patterns that suggest one person controlling multiple accounts:

| Signal | How to detect | Action |
|--------|---------------|--------|
| Same IP in same queue | Two addresses from same IP join same tier queue | Log + flag |
| Device fingerprint overlap | Same browser fingerprint across addresses | Log + flag |
| Coordinated queue timing | Addresses consistently queue within < 2s of each other | Statistical alert |
| One-sided duels | Same pair of addresses repeatedly, same winner | Block pair |

Implementation: maintain `Map<hashedIP, Set<address>>` in worker memory. On `queue_joined`, check if multiple addresses share the same hashed IP in the same tier queue. Log `sybil.signal` with `hashForPrivacy(ip)` — **never store raw IPs**. Discard map entries after session/TTL.

---

## Frontend Performance Metrics

Custom performance measurement para timings especificos de CryptoDuels: VRF wait, WS latency, animation smoothness (LoAF), envio en page unload (`sendBeacon`).

> **Detalle completo + snippets**: ver `references/custom-performance-metrics.md`. Cargar solo cuando se vaya a instrumentar este bloque.

Resumen de targets:

| Metric | Expected range | Alert threshold |
|--------|---------------|-----------------|
| VRF wait (duel created → result WS msg) | 3-9s | p95 > 15s |
| WS latency (send → ACK) | 20-100ms | p95 > 500ms |
| Animation FPS (rAF loop) | 55-60 fps | < 30 fps sustained |
| LoAF (browser API, automatic) | < 50ms | > 100ms frames |

Stack: `performance.mark/measure` + `PerformanceObserver({ buffered: true })` → custom metrics interface → metricas custom (ver custom-performance-metrics). En page unload usar `navigator.sendBeacon()` con `visibilitychange` (NO `beforeunload`).

---

## OpenTelemetry (cross-service tracing)

Para correlacionar el flujo completo `web → worker → Ronin RPC → callback VRF` con un solo `trace_id`, se usa **OpenTelemetry**. Es el estandar 2026 vendor-neutral para emitir telemetria (logs, metrics, traces).

> **Detalle completo + snippets** (Next.js 16 instrumentation hook, `@vercel/otel`, worker SDK, semconv 1.45.0 `ATTR_*` naming, trace-connected logs, Node event-loop metrics, sampling strategies, Pino bridge, WS envelope): ver `references/opentelemetry-nextjs.md`.

Quick facts:
- Next.js 16 trae **instrumentation hook** built-in (`instrumentation.ts` en root con `register()`)
- `@vercel/otel` envuelve el setup (Node + Edge auto-detect) — abstrae la verbosidad de OTel raw
- `@opentelemetry/semantic-conventions` **v1.45.0** (2026-11-02) usa naming `ATTR_*` (post-1.26). El antiguo `SEMATTRS_*` esta deprecated. Especificamente: `ATTR_HTTP_URL` → `ATTR_URL_FULL`, `ATTR_HTTP_METHOD` → `ATTR_HTTP_REQUEST_METHOD`. 1.45.0 renombra ademas `db.client.connection.max` → `db.client.connection.limit` y parte `rpc.response.metadata.<key>` en header/trailer ([release](https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.45.0)). El worker **no instala** el paquete: escribe sus propios atributos (`action`, `op`, `op.outcome`)
- Importar **solo** desde el entry point estable. `@opentelemetry/semantic-conventions/incubating` puede romper en minor releases
- Trace-connected logs: inyectar `trace_id` y `span_id` del span activo en cada log line — permite correlacionar logs cross-service
- OTel acepta cualquier backend OTLP — la eleccion de backend es abierta y vendor-neutral
- **Sampling CryptoDuels**: prod `tracesSampleRate: 0.1` (10%), dev `1.0` (100%), errors siempre 100% — head-based es suficiente para MVP (ver referencia para tail-based cuando el volumen crezca)
- **WS trace propagation**: embed `traceparent` como campo en el envelope de cada mensaje WS (WebSocket no tiene headers por mensaje). Cross-ref `message-protocol-design` para schema del envelope.

### Next.js OTel export via `@vercel/otel`

Next.js 16 ya crea traces para tus requests. Con `@vercel/otel` (latest **2.3.0**, sin deps de runtime; [package.json](https://unpkg.com/@vercel/otel@2.3.0/package.json)) + variables de entorno, se exportan a cualquier backend OTLP compatible. **No instalado en `apps/web`** a fecha 2026-11-18.
- No requiere configuracion compleja — 2 env vars + package install
- Exporta tanto HTTP traces como DB queries si estan instrumentados
- **Relevante para CryptoDuels**: exportar traces a cualquier backend OTLP compatible (Jaeger, Honeycomb, Axiom, etc.)
### MongoDB Query Tracing (OTel generic pattern)

DB query tracing via OTel instrumentation — patrón genérico aplicable a cualquier base de datos.

- Patrón: instrumentar DB queries via OTel instrumentation, correlacionar con errors y traces
- Full correlation: cada query traceable desde el error hasta el trace completo
- **Relevante para CryptoDuels**: si se usa MongoDB (o cualquier DB) en el worker o infra, este pattern aplica

### MongoDB query tracing pattern (generico)

Para cualquier DB en el worker (ioredis, PostgreSQL, etc.), el pattern es exactamente el mismo que MongoDB query tracing arriba: instrumentar via OTel instrumentation > correlacionar con errors > full correlation en el trace view del backend OTLP elegido.

### Load Testing con k6 (2.2.0 — Aug 2026)

Para verificar SLOs de latencia y error rate antes de deploy, se usa k6. Ver skill `performance-load-testing` para scripts y patrones completos.

**k6 2.2.0** (2026-08-10) trae mejoras críticas para CryptoDuels:
- **Chromium CDP connect**: conectar con Chrome DevTools Protocol para tests mas precisos de rendimiento web
- **Log streaming**: logs en tiempo real durante el load test — sin esperar al final
- **WritableStream API**: escritura eficiente de resultados a disco
- **SharedArray memory fix**: resuelto problema de memory leak en tests de larga duracion

**Scripts de referencia para CryptoDuels** (ver `performance-load-testing` para implementacion completa):
- `load/duel-creation.k6.ts`: simula 50 concurrent users creando duelos (p95 < 500ms)
- `load/vrf-wait.k6.ts`: simula VRF wait de 3-9s — verificar que no se pierden WebSocket connections
- `load/withdraw-flow.k6.ts`: validacion de throughput de withdrawals (>= 99% success rate)

### Metricas criticas CryptoDuels

| Metrica | Metodo | Alert threshold |
|---------|--------|-----------------|
| Deposit rate (USDC/hora) | Counter | Caida > 50% vs p1h anterior |
| Withdraw success rate | Counter + error rate | < 99% en ventana 5m |
| Duel completion rate | Counter | < 98% en ventana 15m |
| VRF callback latency p50/p95/p99 | Histogram | p95 > 15s |
| Operator nonce queue depth | Gauge | > 10 pendientes |
| WS connections activas | Gauge | > 500 (escalar), < 1 (down) |
| Accounting invariant delta | Gauge | != 0 → P0 inmediato |

---

## Checklist de Produccion (Observabilidad)

- [ ] SpeedInsights + Analytics en root layout
- [ ] `/api/health` endpoint con verificacion BD
- [ ] Alertas: monitores declarados en `ops/axiom-alerts.json` y `pnpm check:alerts` en verde (CI)
- [ ] Accounting invariant check running every 5 min in worker (**no implementado** — ver nota al inicio)
- [ ] P0 structured log events configuredd as on-call alerts per alerting-strategy
- [ ] Game analytics events emitting (game_selected, queue_joined, duel_resolved)
- [ ] Win rate anomaly detection active (3-sigma threshold, 20+ duel minimum)
- [ ] Wide events emitidos con `trace_id` + `requestId` en TODAS las acciones criticas (deposit/withdraw/duel.resolved/vrf.callback)
- [ ] OpenTelemetry: worker **hecho** (`apps/worker/src/infra/otel.ts` + preload `otel-bootstrap.ts`, fail-open); web pendiente (`@vercel/otel` 2.3.0, no instalado)
- [ ] Logger inyecta `trace_id`/`span_id` del contexto OTel activo (trace-connected logging)
- [ ] WS message envelope incluye campo `traceparent` (cross-ref `message-protocol-design`)
- [ ] Worker emite `nodejs.eventloop.delay.p99` cada 30s — alerta si > 100ms
- [ ] Sampling configurado: prod 10%, dev 100%, errors 100%

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/alerting-strategy.md` | Estrategia de alertas por severidad (P0-P3), canales, anti-fatigue | Configurar o revisar alertas (monitores de Axiom en `ops/axiom-alerts.json`, Vercel Alerts para la capa web) |
| `references/custom-performance-metrics.md` | Performance API custom marks/measures, LoAF, sendBeacon, Speed Insights config | Instrumentar timings frontend (VRF wait, WS latency) |
| `references/opentelemetry-nextjs.md` | OTel setup Next.js 16 + worker, semconv 1.45.0 ATTR_*, trace-connected logs, Node event-loop metrics, sampling head/tail, Pino bridge, WS envelope traceparent | Configurar tracing cross-service, WS propagation, sampling, o migrar de SEMATTRS_* |

## Related Skills

| Necesidad | Skill |
|---|---|
| Logs estructurados (wide events, AsyncLocalStorage, redact) | `logging-best-practices` |
| Performance testing (k6 2.2.0, Lighthouse CI, Chromium CDP) | `performance-load-testing` |
| Core Web Vitals — diagnostico profundo | `core-web-vitals` |
| Deploy seguro con rollback | `deployment-strategies` |
| SLI/SLO framework detallado | `observability-sli-slo` |
| Error handling y fail-fast patterns | `error-handling-patterns` |
| Autenticación SIWE — errores de sesión a monitorear | `siwe-authentication` |
| Operator wallet — monitorear nonce queue y txs | `operator-wallet-management` |
| On-chain events — monitorear VRF callbacks | `on-chain-event-listener` |
| Circuit breaker metrics, retry budget tracking | `resilience-patterns` |
| WS message envelope con campo `traceparent` | `message-protocol-design` |
