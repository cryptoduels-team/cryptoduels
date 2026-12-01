# web-vitals 6.2.3 — instrumentacion custom (analytics)

Detalle movido desde `SKILL.md` § Medicion. La version objetivo del ecosistema es
**6.2.3** (latest stable, 2026-10-05) — **no es dependencia del proyecto**.

Fuentes primarias: [v6.2.3](https://github.com/GoogleChrome/web-vitals/releases/tag/v6.2.3) ·
[CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md) ·
[README 6.2.3](https://unpkg.com/web-vitals@6.2.3/README.md)

```typescript
// Versión objetivo del ecosistema: web-vitals 6.2.3 (latest stable, 2026-10-05) — sin breaking changes desde v6.0.0 — no es dependencia del proyecto
// Fuente: https://github.com/GoogleChrome/web-vitals/releases/tag/v6.2.3 + CHANGELOG.md (main)
// 6.2.3 (2026-10-05): fix negative resourceLoadDuration LCP attribution (#803) + INP cleanup memory leak (#799)
// 6.2.2 (2026-09-14): cap pending LoAFs para evitar memory leak (PR #796)
// 6.2.1 (2026-08-26): fix negative inputDelay en INP attribution (PR #789)
// 6.2.0 (2026-08-24): evita spurious CLS=0 tras bfcache restore (PR #786) + guard supportedEntryTypes (PR #787)
// 6.1.1 (2026-08-15): conteo de interacciones de navegacion scoped per InteractionManager (PR #783)
// 6.1.0 (2026-08-05): Resource Timing buffer para LCP attribution (PR #776)
// (los #NNN son PRs: https://github.com/GoogleChrome/web-vitals/pull/NNN — detalle en el CHANGELOG enlazado arriba)
import { onLCP, onINP, onCLS } from 'web-vitals'
import { onINP as onINPAttrib } from 'web-vitals/attribution'  // debug

// v6: Soft Navigation support — reportSoftNavs: true — navigationType incluido en metric
// v6: las metricas se reportan de nuevo tras restore de bfcache (el browser resetea INP/CLS; 6.2.0 evita el CLS=0 espurio)
// v6: RequestIdleCallback cap 1s — metrics reportan incluso cuando busy
// v6: includeProcessedEventEntries default false
// v6: new properties — navigationId, navigationInteractionId, navigationStartTime, navigationURL
onLCP(m => console.log(m.name, m.value, m.rating, m.navigationType, m.navigationURL))
onCLS(m => console.log(m.value, m.entries))
// attribution solo existe en el build 'web-vitals/attribution' (import de arriba como onINPAttrib)
onINPAttrib(m => console.log(m.attribution.inputDelay, m.attribution.processingDuration, m.attribution.presentationDelay))

// v6: Reportar soft navigations — el flag va como SEGUNDO argumento, una sola vez por metric
// (firma v6: onCls(callback, {reportSoftNavs?: boolean, reportAllChanges?: boolean}))
onCLS(doSoftNav, {reportSoftNavs: true})
onINP(doSoftNav, {reportSoftNavs: true})
onLCP(doSoftNav, {reportSoftNavs: true})

// Para medir hard + soft a la vez hacen falta DOS callbacks por métrica:
onCLS(doTraditional)                          // hard nav, como v5
onCLS(doSoftNav, {reportSoftNavs: true})      // soft nav (Chrome 151+)
// Sin reportSoftNavs = hard navigation only (backwards compatible)

// ⚠️ CAMBIA EL COMPORTAMIENTO DEL PRIMER PAGE LOAD (README 6.2.3): con reportSoftNavs, las metricas
// del URL inicial se cierran en la primera soft nav (CLS/INP se "lockean"). Si comparas series
// historicas, separa ambos flujos. TTFB en soft nav se reporta como 0 por diseño.
// Fuente: https://unpkg.com/web-vitals@6.2.3/README.md#soft-navigations
```

## Nota de integracion en CryptoDuels

`apps/web` no instala `web-vitals` como dependencia: usa `useReportWebVitals` de
`next/web-vitals`, que ya registra `onCLS/onLCP/onINP/onFCP` con `{ reportSoftNavs: true }`.
Este bloque aplica solo si algun dia se necesita un backend de analytics propio
(sampling, atribucion granular o envio a un colector externo).