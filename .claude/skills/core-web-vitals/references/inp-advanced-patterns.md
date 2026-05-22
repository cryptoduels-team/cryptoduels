# INP — Patrones Avanzados

Referencia complementaria a `SKILL.md`. Contiene patrones de baja frecuencia de uso
pero alta criticidad en casos especificos de CryptoDuels.

## yieldUnlessUrgent — Yields en handlers criticos

`yieldUnlessUrgent` es una variante del patron `yieldToMain` creada por Philip Walton
(Google) para handlers donde el codigo posterior al yield es obligatorio (no puede
perderse si el usuario abandona la pagina).

**Caso de uso CryptoDuels**: handler de "confirmar duelo" que debe registrar el evento
de negocio ANTES de navegar. Si usas `yieldToMain` (o `scheduler.yield` naif), el
browser podria descargar la pagina antes de que el codigo post-yield ejecute.

```typescript
// lib/yield-unless-urgent.ts
let lastYieldTime = 0

export async function yieldUnlessUrgent(): Promise<void> {
  // Solo yield si han pasado >50ms desde el ultimo yield (evita overhead excesivo)
  // y si hay tareas pendientes en la cola del browser.
  if (performance.now() - lastYieldTime > 50) {
    lastYieldTime = performance.now()
    if ('scheduler' in window && 'yield' in (window as any).scheduler) {
      await (window as any).scheduler.yield()
    } else {
      await new Promise((r) => setTimeout(r, 0))
    }
  }
}

// Uso en un handler critico (ej: confirmar resultado de duelo)
async function handleDuelConfirm(duelId: string) {
  // 1. Feedback visual inmediato (sincrono — no yield aqui)
  setConfirming(true)

  // 2. Yield para que el browser pinte el estado "confirmando"
  await yieldUnlessUrgent()

  // 3. Logica de negocio — DEBE ejecutar aunque el usuario navegue
  await recordDuelResult(duelId)
  trackAnalytics('duel_confirmed', { duelId })

  setConfirming(false)
}
```

**Diferencia clave vs yield simple**:
- `scheduler.yield()` solo → la continuacion puede no ejecutar si hay unload
- `yieldUnlessUrgent` → incluye salvaguarda para handlers que deben completarse

## Batching de yields — Evitar overhead en loops cortos

Si cada iteracion del loop es < 1ms, el overhead de `scheduler.yield()` supera el
beneficio. El patron correcto es yield solo cuando el tiempo transcurrido supera un
umbral (tipicamente 50ms = 1 long task).

```typescript
// lib/batch-yield.ts — yield solo si llevamos > 50ms sin ceder
export async function processWithBatchYield<T>(
  items: T[],
  handler: (item: T) => void,
  yieldIntervalMs = 50,
): Promise<void> {
  let lastYield = performance.now()

  for (const item of items) {
    handler(item)

    const now = performance.now()
    if (now - lastYield >= yieldIntervalMs) {
      lastYield = now
      if ('scheduler' in window && 'yield' in (window as any).scheduler) {
        await (window as any).scheduler.yield()
      } else {
        await new Promise((r) => setTimeout(r, 0))
      }
    }
  }
}

// Ejemplo: procesar historial de duelos para calcular stats
await processWithBatchYield(duelHistory, (duel) => {
  stats.totalWins += duel.result === 'win' ? 1 : 0
  stats.totalAmount += duel.amount
})
```

**Regla**: si el handler por item es < 0.5ms, usar umbral de 50ms. Si es > 5ms por
item, volver al patron de cada N items (como en SKILL.md seccion 3).

## webVitalsAttribution — Diagnostico en produccion

### Configuracion Next.js (next.config.ts)

```typescript
// next.config.ts
const nextConfig = {
  // Habilitar attribution solo para las metricas que quieres debuggear
  // Por defecto esta desactivado (overhead de recoleccion)
  experimental: {
    webVitalsAttribution: ['LCP', 'INP', 'CLS'],
  },
}
```

### generateTarget() — Selector customizado para elementos del juego

Por defecto, attribution usa `element.outerHTML` truncado como selector. Para elementos
dinamicos (duelos, jugadores) el selector generado puede ser inutilizable. Usar
`generateTarget()` para incluir IDs de negocio.

```typescript
// lib/web-vitals-attribution.ts
import { onINP } from 'web-vitals/attribution'

onINP(
  (metric) => {
    const { attribution } = metric
    console.group(`INP ${metric.value}ms (${metric.rating})`)
    console.log('Input delay:', attribution.inputDelay, 'ms')
    console.log('Processing:', attribution.processingDuration, 'ms')
    console.log('Presentation:', attribution.presentationDelay, 'ms')
    console.log('Target:', attribution.interactionTarget)
    // Long Animation Frames que bloquearon — gold para debug de long tasks
    console.log('LoAF entries:', attribution.longAnimationFrameEntries)
    console.groupEnd()

    // Enviar a Sentry / Vercel Analytics
    sendToAnalytics({
      metric: 'INP',
      value: metric.value,
      rating: metric.rating,
      target: attribution.interactionTarget,
      inputDelay: attribution.inputDelay,
      processingDuration: attribution.processingDuration,
    })
  },
  {
    // Solo reportar cuando INP empeora (no en cada interaccion)
    reportAllChanges: false,
    // Selector customizado: incluye data-duel-id para trazabilidad
    generateTarget: (element) => {
      if (!element) return null
      const duelId = element.closest('[data-duel-id]')?.getAttribute('data-duel-id')
      return duelId ? `[data-duel-id="${duelId}"] ${element.tagName}` : null
    },
  },
)
```

### Interpretacion del desglose INP

```
INP = inputDelay + processingDuration + presentationDelay

inputDelay alto (> 100ms)     → main thread ocupado cuando llego el evento
                                  (long task anterior, JS pesado cargando)
processingDuration alto (> 50ms) → handler costoso (filtrar lista, calcular stats)
                                    → usar useTransition / useDeferredValue / yield
presentationDelay alto (> 50ms)  → React tardo en reconciliar + browser en pintar
                                    → revisar re-renders, usar React Compiler
```

**Objetivo CryptoDuels**: cada uno de los 3 componentes < 50ms para INP total < 150ms
(margen de seguridad sobre el threshold de 200ms).

## Estado de scheduler API en browsers (2026)

| Browser | postTask | yield | Baseline |
|---------|----------|-------|---------|
| Chrome 129+ | ✅ | ✅ | — |
| Edge (Chromium) | ✅ | ✅ | — |
| Firefox (ago 2025+) | ✅ | ✅ | — |
| Safari | ❌ | ❌ | ❌ No Baseline |

`scheduler-polyfill` disponible (npm) — emula `postTask` y `yield` en Safari via
`MessageChannel` / `setTimeout`. La prioridad inheritance de `yield` no se emula
perfectamente, pero el beneficio de fragmentar tasks si se mantiene.

> Fuentes: MDN Web Docs Scheduler.yield(), Chrome Platform Status #6266249336586240,
> dev.to/benriemer/core-web-vitals-in-2026, kurtextrem.de/posts/improve-inp,
> web.dev/case-studies/quintoandar-inp. Verificado: 2026-05-22.
