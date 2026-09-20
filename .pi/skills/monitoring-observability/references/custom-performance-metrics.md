# Custom Performance Metrics (Frontend)

> Cargar cuando se implementen mediciones custom de performance en frontend (VRF wait, WS latency, animation jank). Para Web Vitals estandar (LCP/INP/CLS), usar Vercel Speed Insights — ver SKILL.md.

## Performance API: marks, measures, observer

Custom performance measurement para timings especificos de CryptoDuels: VRF wait, WS latency, animation smoothness.

```typescript
// Mark start/end of CryptoDuels-specific operations
performance.mark("vrf-request-sent");
// ... VRF callback received via WS ...
performance.mark("vrf-result-received");
performance.measure("vrf-wait-time", "vrf-request-sent", "vrf-result-received");

// WS round-trip: performance.mark("ws-send") → mark("ws-ack") → measure("ws-latency", ...)

// PerformanceObserver with buffered:true captures retroactively
const observer = new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) {
    if (entry.name === "vrf-wait-time") {
      // Emit via structured logger wide event or thin metrics interface
      metrics.distribution("vrf_wait_ms", entry.duration, { unit: "millisecond" });
    }
    if (entry.name === "ws-latency") {
      metrics.distribution("ws_latency_ms", entry.duration, { unit: "millisecond" });
    }
  }
});
observer.observe({ type: "measure", buffered: true });
```

## Long Animation Frames (LoAF) Detection

Frames >50ms cause jank durante animaciones de juego. LoAF API (Chrome 123+, Edge 123+, ahora estable cross-browser):

```typescript
if (PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame")) {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.duration > 100) { // only report severe jank
        metrics.distribution("loaf_duration_ms", entry.duration, {
          unit: "millisecond", attributes: { page: window.location.pathname },
        });
      }
    }
  }).observe({ type: "long-animation-frame", buffered: true });
}
```

## Sending Metrics on Page Unload

`navigator.sendBeacon()` envia datos sin bloquear navegacion. Usa `visibilitychange` (NO `beforeunload` — unreliable on mobile). Payload limit ~64KB.

```typescript
const metricsBuffer: Array<{ name: string; value: number; timestamp: number }> = [];

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && metricsBuffer.length > 0) {
    navigator.sendBeacon("/api/metrics",
      new Blob([JSON.stringify(metricsBuffer)], { type: "application/json" }));
    metricsBuffer.length = 0;
  }
});
```

## Backing the metrics.distribution() Interface

The thin `metrics.distribution()` interface used above can be backed by any metrics emitter the project adopts later (Pino structured-logger wide events, OTel metrics, or a vendor SDK). Current alert thresholds are defined in `alerting-strategy.md` and `accounting-invariant-monitoring.md`:
- `vrf_wait_ms` p95 > 15s → P1 alert
- `ws_latency_ms` p95 > 500ms → P2 alert
- `loaf_duration_ms` count > 10/min → investigate animation perf

## What to Measure (CryptoDuels)

| Metric | Expected range | Alert threshold |
|--------|---------------|-----------------|
| VRF wait (duel created → result WS msg) | 3-9s | p95 > 15s |
| WS latency (send → ACK) | 20-100ms | p95 > 500ms |
| Animation FPS (rAF loop) | 55-60 fps | < 30 fps sustained |
| LoAF (browser API, automatic) | < 50ms | > 100ms frames |

## Vercel Speed Insights — Custom route attribution

Para single-page apps con dynamic routes (e.g. `/duel/[id]`), pasar `route` explicito al SpeedInsights component agrega las metricas correctamente:

```tsx
import { SpeedInsights } from '@vercel/speed-insights/next'

<SpeedInsights route="/duel/[id]" sampleRate={1.0} debug={false} />
```

Opciones:
- `sampleRate`: fraccion de eventos enviados (default 1.0). Bajar para reducir uso si llegas al cap del plan
- `endpoint`: redirige a custom collector si tienes multiples proyectos bajo el mismo dominio
- `beforeSend`: filtrar/redactar antes de enviar
- `debug`: logs en consola del browser (dev only)

> **Speed Insights Intake API deprecated**: la API HTTP directa (basada en `process.env.VERCEL_ANALYTICS_ID`) esta deprecada. Usar siempre `@vercel/speed-insights` package.
