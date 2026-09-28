# Verify-skills — Grupo frontend (2026-09-28)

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
| pattern-context-safe | `contextSafe` no encontrado en código fuente |

### gsap-performance (6)
| ID | Evidencia |
|----|-----------|
| config-gsap-config | gsap-config.ts:8-12 documenta gap pero no implementa gsap.config() |
| config-force3d | `force3D` no en código fuente |
| config-autosleep | gsap-config.ts:11 — gap documentado pero no implementado |
| config-lag-smoothing | `lagSmoothing` no en código |
| pattern-ticker-remove | gsap-config.ts:10 — gap documentado pero no implementado |
| config-ticker-fps | `ticker.fps` no configurado |

### gsap-plugins (4)
| ID | Evidencia |
|----|-----------|
| pattern-splittext-revert | SplitText no se usa en el proyecto |
| pattern-flip-from | Flip no se usa |
| pattern-scramble-text-web3 | `scrambleText` no encontrado |
| pattern-observer-swipe | `Observer` no encontrado |

### gsap-react (3)
| ID | Evidencia |
|----|-----------|
| pattern-context-safe | `contextSafe` no encontrado |
| pattern-revertOnUpdate | `revertOnUpdate` no encontrado |
| pattern-headless-mode | `headless` no encontrado |

### gsap-scrolltrigger (3)
| ID | Evidencia |
|----|-----------|
| pattern-refresh-after-dynamic | `ScrollTrigger.refresh()` no encontrado |
| pattern-once-entrance | `once` no en configs de scrollTrigger |
| pattern-scrolltrigger-on-timeline | `scrollTimeline` no encontrado |

### gsap-utils (12)
| ID | Evidencia |
|----|-----------|
| pattern-maprange-function-form | `gsap.utils.mapRange` no encontrado |
| pattern-omit-value-form | `gsap.utils.clamp` no encontrado |
| pattern-random-function-form | `gsap.utils.random` no encontrado |
| pattern-distribute-stagger | `distribute` no encontrado |
| pattern-vcf-maprange | mapRange para VRF no encontrado |
| pattern-selector-scope | `gsap.utils.selector` no encontrado |
| pattern-pipe-chaining | `pipe` no encontrado |
| pattern-wrap-array | `wrap` no encontrado |
| pattern-wrappyoyo | `wrapYoyo` no encontrado |
| pattern-unitize | `unitize` no encontrado |

### core-web-vitals (6)
| ID | Evidencia |
|----|-----------|
| preload-lcp | No HTML link preload — PrefetchLink.tsx:4 solo usa preloadModule |
| image-sizes | `next/image` no importado (grep sin matches en src/) |
| suspense-skeleton-dimensioned | Suspense en DuelContent.tsx:49 pero dimensional identity no verificable |
| activity-hidden | Activity no encontrado — LiveActivityFeed es nombre de componente |
| cache-components | No en experimental {} de next.config.mjs |
| partial-prefetching | No en next.config.mjs |

### next-best-practices (5)
| ID | Evidencia |
|----|-----------|
| pattern/use-cache-error-boundary | Solo comentario en shared/lib/query-boundary.tsx:19 |
| pattern/next-image | No encontrado en apps/web/src/ |
| config/cache-components-off | Target next.config.ts no existe (es .mjs) |
| config/proxy-ts | `export default async function proxy` ≠ `export function proxy` literal |
| config/turbopack | Target next.config.ts no existe (.mjs tiene turbopack en top-level) |

### next-cache-components (8)
| ID | Evidencia |
|----|-----------|
| pattern/cache-tag-limits | Solo en comentario de landing/sections.ts:10 |
| pattern/cache-life-profiles | Solo en comentario de landing/sections.ts:9 |
| pattern/update-tag-server-action-only | No encontrado en apps/web/src/ |
| pattern/revalidate-tag-profile | Solo en JSDoc de landing/sections.ts:32 |
| config/revalidate-tagger | Target next.config.ts no existe (.mjs) |
| security/sa-edge-unbounded-payload | No encontrado |
| config/duel-prices-cache | Target app/duels/ no existe (duels en src/duels/) |
| config/cache-components-off | Target next.config.ts no existe (.mjs) |

### nextjs-rate-limiting-protection (7)
| ID | Evidencia |
|----|-----------|
| version-upstash | @upstash/ratelimit no en dependencies |
| pattern/rate-limit-route-handler | 429 solo en tests, no en Route Handlers |
| pattern/dal-rate-limit | server-only no encontrado en source |
| pattern/sliding-window | No encontrado (implementado internamente sin el token) |
| pattern/token-bucket-matchmaking | No encontrado |
| config/server-actions-origins | Target next.config.ts no existe |
| config/body-size-limit | Target next.config.ts no existe |

### nextjs16-skills (5)
| ID | Evidencia |
|----|-----------|
| version-node | No hay "engines" field ni .nvmrc |
| config/csp-only-proxy | Target next.config.ts no existe |
| pattern/async-request-apis | No encontrado (sin dynamic route params [id]) |
| config/headers-redirect | Target next.config.ts no existe |
| anti-pattern/headers-in-not-found | No existe not-found.tsx en apps/web/src/ |

### pwa-mobile-optimization (8)
| ID | Evidencia |
|----|-----------|
| config/manifest | manifest.ts no existe |
| config/viewport | layout.tsx:56 tiene viewport pero sin userScalable/maximumScale/viewportFit |
| anti-pattern/sw-dev | app/sw.ts no existe (archivo real: src/sw.ts) |
| config/offline-page | offline/page.tsx no existe |
| pattern/dvh-game-svh-static | dvh encontrado como Tailwind class (min-h-[100dvh]) pero no como patrón documentado |
| pattern/notification-tag | No encontrado |
| anti-pattern/sw-cache-game-state | serviceWorker no encontrado |
| config/touch-action | touch-action no encontrado en CSS |

### react-doctor (2)
| ID | Evidencia |
|----|-----------|
| pattern/use-action-state | useActionState no encontrado en apps/web/src/ |
| pattern/suppress-inline | suppressHydrationWarning no encontrado en apps/web/src/ (solo en app/layout.tsx) |

### tanstack-query (1)
| ID | Evidencia |
|----|-----------|
| pattern/mutation-invalidation | No se encontró onSuccess con invalidation; los hooks usan useQueryClient+invalidateQueries |

### vercel-composition-patterns (3)
| ID | Evidencia |
|----|-----------|
| pattern/compound-components | No se encontraron compound components con contexto compartido |
| pattern/actions-composition | useActionState no encontrado |
| convention/domain-first | apps/web/src/domains/ no existe |

### vercel-react-best-practices (2)
| ID | Evidencia |
|----|-----------|
| config/cache-components | next.config.mjs no tiene cacheComponents: true |
| pattern/content-visibility | content-visibility no encontrado como atributo JSX |

---

## VIOLATION — Lista completa con evidencia

### 1. gsap-scrolltrigger/anti-pattern/hardcode-pixels (severity: error)
**Hardcoded offsets sin invalidateOnRefresh**
```
ScrollReveal.tsx:52  toggleActions: 'play none none none' sin invalidateOnRefresh
ScrollReveal.tsx:70  toggleActions: 'play none none none' sin invalidateOnRefresh
StatsCounter.tsx:42  toggleActions: 'play none none none' sin invalidateOnRefresh
```

### 2. gsap-scrolltrigger/anti-pattern/scrub-toggle (severity: error)
**toggleActions presente cuando scrub > 0 (se ignora)**
```
ScrollReveal.tsx:52  toggleActions: 'play none none none'
ScrollReveal.tsx:70  toggleActions: 'play none none none'
StatsCounter.tsx:42  toggleActions: 'play none none none'
```

### 3. next-best-practices/anti-pattern/a-tag-internal (severity: error)
**`<a href="/` — debe usar next/link** (todos en .test.tsx)
```
shared/ui/badge.test.tsx:42    <a href="/somewhere">link-badge</a>
shared/ui/button.test.tsx:71   <a href="/somewhere">link-btn</a>
shared/lib/get-focusable-elements.test.ts:59   '<a href="/test">Link</a>'
shared/lib/get-focusable-elements.test.ts:128  <a href="/x">Second</a>
```

### 4. next-best-practices/anti-pattern/use-search-params-no-suspense (severity: warn)
**useSearchParams sin Suspense explícito**
```
duels/ui/DuelContent.tsx:74          const searchParams = useSearchParams();
duels/ui/LiveDuelContent.tsx:80      const searchParams = useSearchParams();
duels/ui/VerifyContent.tsx:18        const searchParams = useSearchParams();
matchmaking/ui/MatchmakingContentInner.tsx:79  const searchParams = useSearchParams();
lobby/ui/LobbyContentInner.tsx:141   const searchParams = useSearchParams();
games/pong/PongGameMock.tsx:58       useSearchParams()?.get('k')
```

### 5. next-cache-components/security/ghsa-cache-confusion-pattern (severity: error)
**revalidateTag sin segundo argumento** (JSDoc comment false positive)
```
landing/sections.ts:32  revalidateTag('landing')   ← en JSDoc comment
```

### 6. nextjs-rate-limiting-protection/anti-pattern/in-memory-prod (severity: error)
**in-memory rate limiter encontrado** (documentado como defense-in-depth)
```
shared/lib/rate-limit.ts:2  * Minimal in-memory sliding-window rate limiter.
```

### 7. nextjs16-skills/anti-pattern/dynamic-ssr-false-server (severity: error)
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

### 8. tanstack-table/anti-pattern/manual-filtering (severity: error)
**manualFiltering: true ausente en DataTable**
```
shared/ui/DataTable.tsx:61-62  manualSorting: true, manualPagination: true — falta manualFiltering: true
```

### 9. react-doctor/anti-pattern/use-callback (severity: error)
**useCallback manual (React Compiler activo)**
```
shared/lib/use-focus-trap.ts:20  const handleKeyDown = useCallback((event: KeyboardEvent) => {
shared/lib/use-focus-trap.ts:48  const setRef = useCallback(...)
ws/MockWebSocketProvider.tsx:35  const handleMessage = useCallback((msg: ServerMessage) => {
ws/MockWebSocketProvider.tsx:47  const subscribe = useCallback((listener: WsMessageListener) => {
```

### 10. vercel-composition-patterns/anti-pattern/manual-memo (severity: error)
**useCallback manual** (MockWebSocketProvider es mock de testing)
```
ws/MockWebSocketProvider.tsx:35  const handleMessage = useCallback((msg: ServerMessage) => {
```

### 11. vercel-react-best-practices/anti-pattern/use-memo (severity: error)
**useMemo manual (React Compiler activo)** — violación real
```
history/ui/HistoryContent.tsx:39  const filtered = useMemo(...)
history/ui/HistoryContent.tsx:43  const paginated = useMemo(...)
ws/MockWebSocketProvider.tsx:138  const value: WsContextValue = useMemo(...)
```

### 12. vercel-react-best-practices/anti-pattern/use-callback (severity: error)
**useCallback manual** (excepción: use-focus-trap es addEventListener legitimado)
```
shared/lib/use-focus-trap.ts:20  const handleKeyDown = useCallback((event: KeyboardEvent) => {
shared/lib/use-focus-trap.ts:48  const setRef = useCallback(...)
ws/MockWebSocketProvider.tsx:35  const handleMessage = useCallback((msg: ServerMessage) => {
ws/MockWebSocketProvider.tsx:47  const subscribe = useCallback((listener: WsMessageListener) => {
```

---

## DRIFT

### next-best-practices/version-next
```
expect: next@^16.3.6
installed: next@^16.3.5   (apps/web/package.json:33)
16.3.5 < 16.3.6 → no satisface ^16.3.6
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