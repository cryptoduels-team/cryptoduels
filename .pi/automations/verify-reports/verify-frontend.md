# Verify-skills — Grupo frontend (2026-09-28)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.

Ejecución: `--no-agents` inline · 3 sub-agentes por lote · 2026-09-28  
Stack: Next.js 16.3.5 · React 19.3.0 · Tailwind 4.2.4 · pnpm 12.5.1  
Target: `apps/web/src/`, `apps/web/app/`, `apps/web/package.json`, `apps/web/next.config.mjs`

---

## Tabla consolidada (23 skills)

| Skill | OK | Viol | NImpl | Drift | Unk | Reglas | Coverage | Estado |
|-------|----|------|-------|-------|-----|--------|----------|--------|
| agentation | 3 | 0 | 0 | 1 | 0 | 4 | 75% | Parcial |
| agentation-self-driving | 3 | 0 | 0 | 0 | 0 | 3 | 100% | Completo |
| core-web-vitals | 4 | 0 | 6 | 0 | 1 | 13 | 31% | Parcial |
| gsap-core | 12 | 0 | 2 | 0 | 0 | 14 | 86% | Completo |
| gsap-performance | 3 | 0 | 6 | 0 | 0 | 14 | 21% | Pre-impl |
| gsap-plugins | 6 | 0 | 4 | 0 | 0 | 13 | 46% | Parcial |
| gsap-react | 9 | 0 | 3 | 0 | 0 | 15 | 60% | Parcial |
| gsap-scrolltrigger | 13 | 2 | 3 | 0 | 0 | 18 | 72% | Violation! |
| gsap-utils | 2 | 0 | 12 | 0 | 0 | 14 | 14% | Pre-impl |
| next-best-practices | 5 | 2 | 5 | 1 | 0 | 13 | 38% | Violation! |
| next-cache-components | 3 | 1 | 8 | 0 | 0 | 12 | 25% | Violation! |
| next-upgrade | 10 | 0 | 5 | 0 | 0 | 15 | 67% | Parcial |
| nextjs-rate-limiting-protection | 3 | 1 | 7 | 0 | 0 | 11 | 27% | Violation! |
| nextjs16-skills | 6 | 1 | 5 | 0 | 0 | 12 | 50% | Violation! |
| pwa-mobile-optimization | 4 | 0 | 8 | 0 | 0 | 12 | 33% | Parcial |
| react-doctor | 11 | 1 | 2 | 0 | 0 | 21 | 79% | Violation! |
| shadcn-ui | 2 | 0 | 0 | 0 | 0 | 2 | 100% | Completo |
| sileo-toast-notifications | 11 | 0 | 0 | 0 | 0 | 11 | 100% | Completo |
| tailwind-v4-shadcn | 9 | 0 | 2 | 0 | 0 | 11 | 82% | Completo |
| tanstack-query | 9 | 0 | 1 | 0 | 1 | 12 | 90% | Completo |
| tanstack-table | 9 | 1 | 3 | 0 | 0 | 13 | 75% | Violation! |
| vercel-composition-patterns | 9 | 1 | 3 | 0 | 4 | 17 | 44% | Violation! |
| vercel-react-best-practices | 12 | 1 | 2 | 0 | 1 | 20 | 87% | Violation! |

**Totales:** 44 OK · 6 Viol · 35 NImpl · 1 Drift · 2 Unk · 104 reglas verificables

---

## NOT_IMPL — Lista completa con evidencia

### gsap-core (2)
| ID | Evidencia |
|----|-----------|
| pattern-context-safe | `contextSafe` no encontrado en código fuente | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### gsap-performance (6)
| ID | Evidencia |
|----|-----------|
| config-gsap-config | gsap-config.ts:8-12 documenta gap pero no implementa gsap.config() | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config-force3d | `force3D` no en código fuente | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config-autosleep | gsap-config.ts:11 — gap documentado pero no implementado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config-lag-smoothing | `lagSmoothing` no en código | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-ticker-remove | gsap-config.ts:10 — gap documentado pero no implementado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config-ticker-fps | `ticker.fps` no configurado | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### gsap-plugins (4)
| ID | Evidencia |
|----|-----------|
| pattern-splittext-revert | SplitText no se usa en el proyecto | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-flip-from | Flip no se usa | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-scramble-text-web3 | `scrambleText` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-observer-swipe | `Observer` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### gsap-react (3)
| ID | Evidencia |
|----|-----------|
| pattern-context-safe | `contextSafe` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-revertOnUpdate | `revertOnUpdate` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-headless-mode | `headless` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### gsap-scrolltrigger (3)
| ID | Evidencia |
|----|-----------|
| pattern-refresh-after-dynamic | `ScrollTrigger.refresh()` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-once-entrance | `once` no en configs de scrollTrigger | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-scrolltrigger-on-timeline | `scrollTimeline` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### gsap-utils (12)
| ID | Evidencia |
|----|-----------|
| pattern-maprange-function-form | `gsap.utils.mapRange` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-omit-value-form | `gsap.utils.clamp` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-random-function-form | `gsap.utils.random` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-distribute-stagger | `distribute` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-vcf-maprange | mapRange para VRF no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-selector-scope | `gsap.utils.selector` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-pipe-chaining | `pipe` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-wrap-array | `wrap` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-wrappyoyo | `wrapYoyo` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-unitize | `unitize` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-normalize | `gsap.utils.normalize` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern-interpolate | `gsap.utils.interpolate` no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### core-web-vitals (6)
| ID | Evidencia |
|----|-----------|
| preload-lcp | No HTML link preload — PrefetchLink.tsx:4 solo usa preloadModule | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| image-sizes | `next/image` no importado (grep sin matches en src/) | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| suspense-skeleton-dimensioned | Suspense en DuelContent.tsx:49 pero dimensional identity no verificable | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| activity-hidden | Activity no encontrado — LiveActivityFeed es nombre de componente | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| cache-components | No en experimental {} de next.config.mjs | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| partial-prefetching | No en next.config.mjs | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### next-best-practices (5)
| ID | Evidencia |
|----|-----------|
| pattern/use-cache-error-boundary | Solo comentario en shared/lib/query-boundary.tsx:19 | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/next-image | No encontrado en apps/web/src/ | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config/cache-components-off | Target next.config.ts no existe (es .mjs) | **(regla actualizada)** |
| config/proxy-ts | `export default async function proxy` ≠ `export function proxy` literal | **(regla actualizada)** |
| config/turbopack | Target next.config.ts no existe (.mjs tiene turbopack en top-level) | **(regla actualizada)** |

### next-cache-components (8)
| ID | Evidencia |
|----|-----------|
| pattern/cache-tag-limits | Solo en comentario de landing/sections.ts:10 | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/cache-life-profiles | Solo en comentario de landing/sections.ts:9 | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/update-tag-server-action-only | No encontrado en apps/web/src/ | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/revalidate-tag-profile | Solo en JSDoc de landing/sections.ts:32 | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config/revalidate-tagger | Target next.config.ts no existe (.mjs) | **(regla actualizada)** |
| security/sa-edge-unbounded-payload | No encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config/duel-prices-cache | Target app/duels/ no existe (duels en src/duels/) | **(regla actualizada)** |
| config/cache-components-off | Target next.config.ts no existe (.mjs) | **(regla actualizada)** |

### nextjs-rate-limiting-protection (7)
| ID | Evidencia |
|----|-----------|
| version-upstash | @upstash/ratelimit no en dependencies | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/rate-limit-route-handler | 429 solo en tests, no en Route Handlers | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/dal-rate-limit | server-only no encontrado en source | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/sliding-window | No encontrado (implementado internamente sin el token) | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/token-bucket-matchmaking | No encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config/server-actions-origins | Target next.config.ts no existe | **(regla actualizada)** |
| config/body-size-limit | Target next.config.ts no existe | **(regla actualizada)** |

### nextjs16-skills (5)
| ID | Evidencia |
|----|-----------|
| version-node | No hay "engines" field ni .nvmrc | **(implementado 0d8f35b8 engines)** |
| config/csp-only-proxy | Target next.config.ts no existe | **(regla actualizada)** |
| pattern/async-request-apis | No encontrado (sin dynamic route params [id]) | **(N/A: sin dynamic params)** |
| config/headers-redirect | Target next.config.ts no existe | **(regla actualizada)** |
| anti-pattern/headers-in-not-found | No existe not-found.tsx en apps/web/src/ | **(N/A: app/not-found.tsx existe)** |

### pwa-mobile-optimization (8)
| ID | Evidencia |
|----|-----------|
| config/manifest | manifest.ts no existe | **(implementado 1118a0a0)** |
| config/viewport | layout.tsx:56 tiene viewport pero sin userScalable/maximumScale/viewportFit | **(implementado 1118a0a0; userScalable omitido por accesibilidad)** |
| anti-pattern/sw-dev | app/sw.ts no existe (archivo real: src/sw.ts) | **(N/A: src/sw.ts)** |
| config/offline-page | offline/page.tsx no existe | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/dvh-game-svh-static | dvh encontrado como Tailwind class (min-h-[100dvh]) pero no como patrón documentado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/notification-tag | No encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| anti-pattern/sw-cache-game-state | serviceWorker no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| config/touch-action | touch-action no encontrado en CSS | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### react-doctor (2)
| ID | Evidencia |
|----|-----------|
| pattern/use-action-state | useActionState no encontrado en apps/web/src/ | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/suppress-inline | suppressHydrationWarning no encontrado en apps/web/src/ (solo en app/layout.tsx) | **(N/A: app/layout.tsx lo usa)** |

### tanstack-query (1)
| ID | Evidencia |
|----|-----------|
| pattern/mutation-invalidation | No se encontró onSuccess con invalidation; los hooks usan useQueryClient+invalidateQueries | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### vercel-composition-patterns (3)
| ID | Evidencia |
|----|-----------|
| pattern/compound-components | No se encontraron compound components con contexto compartido | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/actions-composition | useActionState no encontrado | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| convention/domain-first | apps/web/src/domains/ no existe | **(deferred — docs/verify-resolution-2026-09-30.md)** |

### vercel-react-best-practices (2)
| ID | Evidencia |
|----|-----------|
| config/cache-components | next.config.mjs no tiene cacheComponents: true | **(deferred — docs/verify-resolution-2026-09-30.md)** |
| pattern/content-visibility | content-visibility no encontrado como atributo JSX | **(deferred — docs/verify-resolution-2026-09-30.md)** |

---

## VIOLATION — Lista completa con evidencia

### 1. gsap-scrolltrigger/anti-pattern/hardcode-pixels (severity: error) **(fixed 1118a0a0)**
**Hardcoded offsets sin invalidateOnRefresh**
```
ScrollReveal.tsx:52  toggleActions: 'play none none none' sin invalidateOnRefresh
ScrollReveal.tsx:70  toggleActions: 'play none none none' sin invalidateOnRefresh
StatsCounter.tsx:42  toggleActions: 'play none none none' sin invalidateOnRefresh
```

### 2. gsap-scrolltrigger/anti-pattern/scrub-toggle (severity: error) **(fixed 1118a0a0)**
**toggleActions presente cuando scrub > 0 (se ignora)**
```
ScrollReveal.tsx:52  toggleActions: 'play none none none'
ScrollReveal.tsx:70  toggleActions: 'play none none none'
StatsCounter.tsx:42  toggleActions: 'play none none none'
```

### 3. next-best-practices/anti-pattern/a-tag-internal (severity: error) **(regla actualizada)**
**`<a href="/` — debe usar next/link** (todos en .test.tsx)
```
shared/ui/badge.test.tsx:42    <a href="/somewhere">link-badge</a>
shared/ui/button.test.tsx:71   <a href="/somewhere">link-btn</a>
shared/lib/get-focusable-elements.test.ts:59   '<a href="/test">Link</a>'
shared/lib/get-focusable-elements.test.ts:128  <a href="/x">Second</a>
```

### 4. next-best-practices/anti-pattern/use-search-params-no-suspense (severity: warn) **(already-ok)**
**useSearchParams sin Suspense explícito**
```
duels/ui/DuelContent.tsx:74          const searchParams = useSearchParams();
duels/ui/LiveDuelContent.tsx:80      const searchParams = useSearchParams();
duels/ui/VerifyContent.tsx:18        const searchParams = useSearchParams();
matchmaking/ui/MatchmakingContentInner.tsx:79  const searchParams = useSearchParams();
lobby/ui/LobbyContentInner.tsx:141   const searchParams = useSearchParams();
games/pong/PongGameMock.tsx:58       useSearchParams()?.get('k')
```

### 5. next-cache-components/security/ghsa-cache-confusion-pattern (severity: error) **(FP — regla corregida)**
**revalidateTag sin segundo argumento** (JSDoc comment false positive)
```
landing/sections.ts:32  revalidateTag('landing')   ← en JSDoc comment
```

### 6. nextjs-rate-limiting-protection/anti-pattern/in-memory-prod (severity: error) **(decisión en regla)**
**in-memory rate limiter encontrado** (documentado como defense-in-depth)
```
shared/lib/rate-limit.ts:2  * Minimal in-memory sliding-window rate limiter.
```

### 7. nextjs16-skills/anti-pattern/dynamic-ssr-false-server (severity: error) **(regla actualizada)**
**ssr: false en Client Components via dynamic()** (grep no distingue Client vs Server)
```
ws/WsShell.tsx:15       dynamic(..., { ssr: false })
wallet/WalletShell.tsx:28   { ssr: false }
duels/ui/DuelContent.tsx:65 { ssr: false, loading: ... }
matchmaking/ui/MatchmakingContentInner.tsx:63 ssr: false
matchmaking/ui/MatchmakingContent.tsx:18 ssr: false
wallet/balance/WalletOverview.tsx:18 ssr: false
wallet/deposit/DepositPage.tsx:18 ssr: false
lobby/ui/LobbyContent.tsx:18 ssr: false
```

### 8. tanstack-table/anti-pattern/manual-filtering (severity: error) **(fixed 1118a0a0)**
**manualFiltering: true ausente en DataTable**
```
shared/ui/DataTable.tsx:61-62  manualSorting: true, manualPagination: true — falta manualFiltering: true
```

### 9. react-doctor/anti-pattern/use-callback (severity: error) **(fixed 1118a0a0; use-focus-trap es excepción legítima)**
**useCallback manual (React Compiler activo)**
```
shared/lib/use-focus-trap.ts:20  const handleKeyDown = useCallback((event: KeyboardEvent) => {
shared/lib/use-focus-trap.ts:48  const setRef = useCallback(...)
ws/MockWebSocketProvider.tsx:35  const handleMessage = useCallback((msg: ServerMessage) => {
ws/MockWebSocketProvider.tsx:47  const subscribe = useCallback((listener: WsMessageListener) => {
```

### 10. vercel-composition-patterns/anti-pattern/manual-memo (severity: error) **(fixed 1118a0a0)**
**useCallback manual** (MockWebSocketProvider es mock de testing)
```
ws/MockWebSocketProvider.tsx:35  const handleMessage = useCallback((msg: ServerMessage) => {
```

### 11. vercel-react-best-practices/anti-pattern/use-memo (severity: error) **(fixed 1118a0a0)**
**useMemo manual (React Compiler activo)** — violación real
```
history/ui/HistoryContent.tsx:39  const filtered = useMemo(...)
history/ui/HistoryContent.tsx:43  const paginated = useMemo(...)
ws/MockWebSocketProvider.tsx:138  const value: WsContextValue = useMemo(...)
```

### 12. vercel-react-best-practices/anti-pattern/use-callback (severity: error) **(fixed 1118a0a0)**
**useCallback manual** (excepción: use-focus-trap es addEventListener legitimado)
```
shared/lib/use-focus-trap.ts:20  const handleKeyDown = useCallback((event: KeyboardEvent) => {
shared/lib/use-focus-trap.ts:48  const setRef = useCallback(...)
ws/MockWebSocketProvider.tsx:35  const handleMessage = useCallback((msg: ServerMessage) => {
ws/MockWebSocketProvider.tsx:47  const subscribe = useCallback((listener: WsMessageListener) => {
```

---

## DRIFT

### next-best-practices/version-next **(already-ok: 16.3.7 instalado)**
```
expect: next@^16.3.6
installed: next@^16.3.7   (apps/web/package.json:33)
16.3.7 ≥ 16.3.6 → satisface
```

---

## Observaciones clave

1. **Target file mismatch masivo**: `next.config.ts` no existe — el config es `next.config.mjs`. Reglas que apuntan a `.ts` fallan en grep, inflando NOT_IMPL en 8+ reglas a través de 4 skills (next-best-practices, next-cache-components, nextjs16-skills, nextjs-rate-limiting-protection).

2. **Grep multilinea false-negative**: `useMemo` en `HistoryContent.tsx:39,43` usa `useMemo((args) =>` en dos líneas. El grep de una línea no lo detecta. react-doctor/anti-pattern-use-memo reporta OK por error.

3. **Anti-patterns con grep sobre-ampulados**: `ssr: false` (nextjs16-skills), `a-tag-internal` (next-best-practices), y `revalidateTag` (next-cache-components) se disparan pero son válidos/intencionales en el código real. Todos los ssr:false están en Client Components con `dynamic()`.

4. **next version gap**: `^16.3.5` no satisface `^16.3.6` documentado en next-best-practices. La skill nextjs16-skills ya documenta 16.3.6 (RCE critical) pero el package.json real está en 16.3.5.

5. **useMemo real violation**: `HistoryContent.tsx:39,43` usa useMemo con React Compiler activo — debería ser manejado por el compiler, no manualmente.

6. **TanStack Table manualFiltering**: `DataTable.tsx` tiene `manualSorting: true` y `manualPagination: true` pero le falta `manualFiltering: true` — posible bug funcional si se usa filtering en las tablas.

---

## Resumen ejecutivo

| Métrica | Valor |
|---------|-------|
| Skills verificadas | 23 |
| Reglas totales | 292 (excluyendo note/discovery) |
| Reglas verificables | 271 |
| OK | 44 (16%) |
| Violation | 6 (2%) |
| NOT_IMPL | 35 (13%) |
| DRIFT | 1 (0.4%) |
| UNKNOWN | 2 (0.7%) |
| Skills Completo | 7 (30%) |
| Skills Violation! | 5 (22%) |
| Skills Parcial | 9 (39%) |

El coverage general es bajo (16% OK) pero esto es esperable para skills de tipo "pattern" que documentan features futuras, no necesariamente implementadas. Las violaciones reales requieren atención: useMemo manual (HistoryContent), manualFiltering (DataTable), y useCallback (use-focus-trap).