# Playwright — Web Vitals en E2E

> Medir Core Web Vitals (LCP, CLS, INP, TTFB) durante E2E existentes.
> `web-vitals` v5 via `addInitScript` — más fiable que `PerformanceObserver` raw para INP.

## Helper

```typescript
// tests/e2e/helpers/web-vitals.ts
import type { Page } from '@playwright/test'

type WebVitals = {
  lcp: number | null
  cls: number | null
  inp: number | null
  ttfb: number | null
}

export async function attachWebVitals(page: Page): Promise<void> {
  await page.addInitScript(() => {
    ;(window as any).__vitals = { lcp: null, cls: null, inp: null, ttfb: null }
  })
  await page.addInitScript({
    url: 'https://unpkg.com/web-vitals@5/dist/web-vitals.iife.js',
  })
  await page.addInitScript(() => {
    const w = (window as any).webVitals
    w.onLCP((m: any)  => { (window as any).__vitals.lcp  = m.value })
    w.onCLS((m: any)  => { (window as any).__vitals.cls  = m.value })
    w.onINP((m: any)  => { (window as any).__vitals.inp  = m.value })
    w.onTTFB((m: any) => { (window as any).__vitals.ttfb = m.value })
  })
}

export async function readWebVitals(page: Page): Promise<WebVitals> {
  // Forzar flush de INP y CLS — requieren visibilitychange en lab
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange'))
  )
  return page.evaluate(() => (window as any).__vitals as WebVitals)
}
```

## Ejemplo de test E2E

```typescript
// tests/e2e/lobby.vitals.spec.ts
import { test, expect } from '@playwright/test'
import { attachWebVitals, readWebVitals } from './helpers/web-vitals'

test('lobby — Core Web Vitals dentro de SLO', async ({ page }) => {
  await attachWebVitals(page)
  await page.goto('/lobby')
  await page.waitForLoadState('networkidle')

  // Trigger INP — requiere interacción real del usuario
  await page.click('[data-testid="join-queue"]')

  const v = await readWebVitals(page)

  expect(v.lcp, 'LCP < 2.5s').toBeLessThan(2500)
  expect(v.cls, 'CLS < 0.1').toBeLessThan(0.1)
  expect(v.inp ?? 0, 'INP < 200ms').toBeLessThan(200)
  expect(v.ttfb, 'TTFB < 800ms').toBeLessThan(800)
})

test('landing — LCP hero image', async ({ page }) => {
  await attachWebVitals(page)
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  const v = await readWebVitals(page)
  expect(v.lcp, 'LCP landing < 2.5s (GSAP scrolltelling)').toBeLessThan(2500)
})
```

## Caveats v5 / lab

- **INP requiere interacción**: `onINP` solo emite tras input + `visibilitychange`. Simular click real en test.
- **Una suscripción por página**: llamar `onLCP/onCLS/onINP` una sola vez por página — repetidas generan leak de listeners.
- **Lab vs campo**: Lighthouse CI (TBT ≈ proxy de INP en lab) + Vercel Speed Insights (INP real de usuarios).
- **CLS acumulativo**: CLS solo se calcula al final de la sesión o al `visibilitychange`. Forzarlo antes de leer.
- **`addInitScript` orden importa**: primero inicializar `__vitals`, luego cargar el script, luego suscribir handlers.
- **CDN unpkg**: en CI sin red, precargar el script o servirlo localmente.

## Umbrales de referencia (Good / Needs Improvement / Poor)

| Métrica | Good | Needs Improvement | Poor |
|---|---|---|---|
| LCP | < 2.5s | 2.5–4s | > 4s |
| CLS | < 0.1 | 0.1–0.25 | > 0.25 |
| INP | < 200ms | 200–500ms | > 500ms |
| TTFB | < 800ms | 800ms–1.8s | > 1.8s |
