---
name: landing-page-patterns
description: Landing page conversion patterns for Web3 gaming platforms. Hero sections, social proof, feature grids, CTA placement, and conversion copywriting. Use when building or improving landing pages, marketing pages, or product pages.
trigger: "cuando construyas landing pages, paginas de marketing, o optimices conversion"
scope: frontend
version: 1.1.0
last_verified: 2026-11-24
auto_invoke:
  - "construir landing page"
  - "optimizar conversion/CTA"
  - "disenar hero section"
  - "crear pagina de marketing Web3"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Landing Page Patterns

Conversion-focused landing page patterns for Web3 gaming. Cubre estructura, copy, jerarquia visual y CTA. Codigo en Next.js 16 App Router (repo pinned `next@16.4.5`; latest **16.4.6**, 2026-11-09 — backport-only, sin cambios de seguridad ni breaking), React 19.3.1, Tailwind v4.2.4 (`@theme` tokens), shadcn/ui. GSAP ^3.15.1 para scrolltelling. `motion` ^14.8.0 — solo in-app, NUNCA en la landing. TanStack Query ^5.107.1 para data fetching server-side (cross-ref `tanstack-query`). `web-vitals` standalone: latest **6.2.3**, y el repo NO lo instala — Next expone `useReportWebVitals` (cross-ref `core-web-vitals`).

> **Evidencia**: las cifras de conversion sin URL en este documento (porcentajes de filler words, bento +47%/+38%, CTA +202%, tabla de forms, thumb zone +15%) son heuristicas editoriales, no datos medidos. Lo que tiene fuente primaria lleva link inline; lo que no, no se cita como hecho.

## Security Notes (revalidado 2026-11-17)

**next/image → Next.js 16:** `priority` **deprecado**. Ver [Hero image LCP](#hero-image-lcp--priority-esta-deprecado-nextjs-16).

**Next.js 16.4.5 (repo pin) ya cubre los 7 advisories moderados de noviembre 2026**, incluido GHSA-vcvr-r3jv-pc5j (RCE via `next/og` ImageResponse, patcheado antes en 16.3.6). **16.4.6** (2026-11-09) es backport-only: sin arreglos de seguridad y sin fixes que afecten la landing — no hay urgencia de upgrade ([v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6), [v16.4.5](https://github.com/vercel/next.js/releases/tag/v16.4.5)). Si algun dia se migra: `pnpm dlx next@canary upgrade --agent=latest` (**nunca `npx`** — invariante del repo, [Next.js 16 guide](https://nextjs.org/docs/app/guides/upgrading/version-16)).

**web-vitals 6.2.3 (2026-10-05):** arregla el memory leak de INP y `resourceLoadDuration` negativo. Sigue en 6.x — la version "24.x" no existe ([registry](https://registry.npmjs.org/web-vitals), [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)).

**CrUX (diagnostico, no gate):** variantes experimentales soft-navigation de LCP/INP/CLS estan en BigQuery y las APIs CrUX (release sept-2026 publicado 2026-10-13; expansion oct-2026 publicada 2026-11-11 **agrego FCP y Navigation Types** a las variantes soft-nav, disponibles en BigQuery al mes siguiente). Inclusion oficial prevista desde mayo 2027 — hoy solo sirve para explicar por que el field data de la landing→dapp discrepa del lab ([CrUX release notes](https://developer.chrome.com/docs/crux/release-notes)).

## Page Structure -- Above the Fold

```
+----------------------------------+
| Nav: Logo | Links | CTA secundario |
+----------------------------------+
| Hero Section                     |
| +------------+-----------------+ |
| | Headline   |    Visual/      | |
| | Subheadline|    Game Demo    | |
| | CTA primario|   o video loop | |
| | Trust cue (1)|              | |
| +------------+-----------------+ |
+----------------------------------+
```

Primera impresion = 5 segundos. Todo lo critico sin scroll.

**Regla de oro 2026**: Un solo objetivo por pagina, **un solo CTA primario** en el hero. Multi-CTA en hero envejecio mal — los estudios 2026 (2,000 paginas testeadas) lo marcan como anti-pattern. CTA secundario va en nav o como link discreto, NO compitiendo en el hero.

## Hero Section Checklist

| Elemento | Best Practice 2026 | Ejemplo (CryptoDuels) |
|----------|---------------|------------------------|
| Headline | Outcome, NO mecanismo, <10 palabras | "Reta y gana USDC en menos de 3 segundos" |
| Subheadline | Quien es la pagina + que outcome crea | "Duelos P2P verificables. Sin casa, sin trampas, sin esperas." |
| CTA primario | Bajo friccion para cold visitors | "Ver duelos en vivo" / "Probar demo" |
| Visual | Loop de juego real o video Veo 3.1 | Animacion GSAP de moneda/dados (NO stock crypto) |
| Trust cue | UNO, verificable on-chain | "Ultimo duelo: hace 12s — ver en explorer" |

### Play-and-earn framing (trend 2026)

"Play-and-earn" reemplazó a "play-to-earn" en la narrativa Web3 gaming 2026. AAA studios (Ubisoft, Square Enix) elevaron expectativas de calidad. La landing de CryptoDuels debe reflejar:

- **Gameplay-first**: El juego es el protagonista. Los rewards son el complemento, no el gancho principal.
- **Calidad AAA**: Los jugadores ahora comparan con juegos tradicionales. Animaciones pulidas, UI limpia, performance impecable.
- **P2P verificado**: No es "gana dinero", es "juega justo con resultados on-chain". El tono es gaming, no DeFi.

### Por que NO "Conectar Wallet" como CTA primario

Estudios de conversion 2026 son consistentes: **"Connect Wallet" pide commitment antes de generar confianza**. Para visitor cold, el CTA primario debe ser de baja friccion ("Ver actividad", "Probar demo", "Como funciona"). Mete "Conectar Wallet" mas abajo, **despues del scroll**, cuando ya hay confianza acumulada.

**Heuristica editorial** (sin fuente primaria citable — el informe DappRadar aludido no se localizo; no usar cifras): protocolos con onboarding moderno (smart wallet, passkey, gas sponsored) tienden a crecer maus respecto a los que dependen de wallet tradicional. La friccion del wallet connect es real; validar con analytics propios antes de citar un numero.

### Hero Section Component

```tsx
export function HeroSection() {
  return (
    <section className="relative overflow-hidden py-28">
      <div className="mx-auto max-w-7xl px-4">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-2">
          <div className="space-y-8">
            <h1 className="text-5xl font-bold tracking-tight text-foreground lg:text-6xl">
              Reta y gana USDC en menos de 3 segundos
            </h1>
            <p className="max-w-lg text-lg text-muted-foreground">
              Duelos P2P verificables on-chain. Sin casa, sin trampas, sin esperas.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="gap-2">
                <PlayCircle size={16} /> Ver duelos en vivo
              </Button>
            </div>
            <a href="/explorer/tx/..." className="text-sm text-muted-foreground hover:text-foreground">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-green-500" />
              Ultimo duelo resuelto hace 12s
            </a>
          </div>
          <div className="relative">
            {/* Loop de juego real o video AI */}
          </div>
        </div>
      </div>
    </section>
  )
}
```

### Hero image LCP — `priority` esta deprecado (Next.js 16)

`priority` de `next/image` fue deprecado en Next.js 16 junto con la prop `preload` — [next/image docs](https://nextjs.org/docs/app/api-reference/components/image#priority). La landing actual (`apps/web/src/landing/`) no usa `next/image`; si anades una imagen hero optimizada, esta es la regla:

| Necesidad | Que usar |
|---|---|
| Precargar la imagen LCP (inserta `<link>` en `<head>`) | `preload` |
| Solo desactivar lazy en above-fold | `loading="eager"` + `fetchPriority="high"` |

`fetchPriority="high"` por si solo **no** desactiva lazy loading. No combinar `preload` con `loading="eager"` en la misma imagen.

```tsx
// apps/web/src/landing/HeroVisual.tsx — imagen LCP above-the-fold
<Image
  src="/hero-duel.webp"
  alt=""
  width={960}
  height={720}
  preload
  sizes="(min-width: 768px) 45vw, 100vw"
/>
```

**Config de imagenes que cambio en Next 16** (revisar si la landing usa `/_next/image`): `images.qualities` default paso de "todas" a `[75]` — un `quality` fuera del array se coercion al valor mas cercano y `q` no soportado devuelve 400; imagenes locales con query string exigen `images.localPatterns.search` — [upgrade guide v16](https://nextjs.org/docs/app/guides/upgrading/version-16).

## Copy Frameworks

### Outcome > Process (regla 2026)

Los protocolos crypto sobre-explican el mecanismo y sub-muestran el outcome. El visitor decide si el motor esta encendido **antes** de que le importe como funciona.

| Mal (process-driven) | Bien (outcome-driven) |
|----------------------|------------------------|
| "Usamos Ronin VRF nativo on-chain" | "Cada resultado es publico. Verificable en 1 click." |
| "Smart contract UUPS upgradeable" | "Tus fondos siempre tuyos. Retira cuando quieras." |
| "Matchmaking por sorted set Redis" | "Encuentra oponente en menos de 5 segundos." |

### Filler words que MATAN conversion (-8% / -4%)

Eliminar de TODO el copy:
- **-8% conversion**: delve, leverage, synergize, utilize, holistic, paradigm
- **-4% conversion**: amazing, cutting-edge, revolutionary, world-class, best-in-class
- **-6% conversion**: paginas sin features con nombre concreto (ancla)

### Reading level: 5th-7th grade convierte 2x mas (11.1% vs 5.3%)

Test rapido: si una abuela no entiende la subheadline en 3 segundos, esta sobreingenierizada. Hemingway App o `text-readability` pueden medir.

### PAS (Pain - Agitate - Solve) — sigue valido

| Paso | Proposito | Ejemplo CryptoDuels |
|------|-----------|---------------------|
| Pain | Identificar problema | "Los juegos online no son transparentes" |
| Agitate | Intensificar urgencia | "Nunca sabes si la casa tiene ventaja" |
| Solve | Presentar solucion | "Resultado publico. Cualquiera lo verifica." |

### 4U Headline Test

| U | Pregunta | Ejemplo |
|---|----------|---------|
| Useful | Resuelve problema real? | "Gana USDC con duelos P2P verificables" |
| Urgent | Razon para actuar ahora? | "12 jugadores buscando oponente ahora mismo" |
| Unique | Es diferenciador? | "Unico P2P con VRF nativo en Ronin" |
| Ultra-specific | Datos concretos? | "3 juegos, <3s por duelo, 0% house edge" |

## Bento Grid Pattern (Feature Sections 2026)

El bento grid es el layout dominante en landing pages de producto en 2026. 67% de los top 100 SaaS en ProductHunt lo usan. Datos: +47% dwell time, +38% CTR vs layouts de tarjetas uniformes.

**Concepto**: grid CSS asimétrico donde el tamaño de cada celda refleja su importancia — como un bento box japonés. La celda más grande = la info más crítica.

```
+------------------+----------+
| Hero card (2x2)  | Stat A   |  ← celda grande = feature principal
+------------------+----------+
| Trust / VRF      | Stat B   |  ← apoya sin competir con el hero
+--------+---------+----------+
| Games  | Game 2  | Live tx  |
+--------+---------+----------+
```

**Reglas de implementacion para CryptoDuels:**
- 5-9 celdas en la seccion de features (menos = columnas; mas = caos)
- Gaps uniformes 12-24px; border-radius 12-20px en todas las celdas
- En mobile: reordenar por importancia, no por posicion desktop
- Animacion al scroll con GSAP ScrollTrigger (cross-ref `gsap-scrolltrigger`) — bento estatico se siente de 2024
- La celda "Live activity" encaja perfectamente como celda mediana (2x1) dentro de un bento

**Cuando NO usarlo**: procesos secuenciales (How It Works de 3 pasos) y la seccion FAQ — ambos necesitan flujo lineal, no grid.

## Section Order (Full Page)

| Orden | Seccion | Proposito |
|-------|---------|-----------|
| 1 | Hero | Outcome + CTA primario bajo friccion ("Ver duelos en vivo") |
| 2 | Live activity feed | On-chain real-time (deposits, duelos resueltos con tx links) |
| 3 | How it works | Proceso en 3 pasos — outcome por paso, no jerga |
| 4 | Games showcase | Los 3 juegos con loops reales |
| 5 | Fairness / VRF | Transparencia on-chain con links al explorer |
| 6 | Tiers / Entry fees | Opciones de monto (NO pricing — son entry fees) |
| 7 | FAQ | Manejo de objeciones |
| 8 | Final CTA | Aqui SI "Conectar Wallet y jugar" — visitor ya tiene confianza |
| 9 | Footer | Links, legal, social media, contratos verificados |

**Nota**: NO hay seccion de pricing. CryptoDuels es free-to-use, los jugadores solo pagan entry fees por duelo. Y NO pongas "Connect Wallet" en el hero — va en seccion 8.

## Live Activity Feed (replaces logo wall + testimonials)

Logo walls y testimonials **underperforman en Web3** — son faciles de fakear. Lo que convierte es **actividad on-chain verificable**:

```tsx
// apps/web/src/landing/LiveActivity.tsx
import { useDuelEvents } from '@/lobby/hooks/use-duel-events'

export function LiveActivity() {
  const events = useDuelEvents() // WS subscription a DuelResolved

  return (
    <section className="border-y border-border bg-background-subtle py-12">
      <div className="mx-auto max-w-4xl px-4">
        <h2 className="mb-6 text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Actividad on-chain en vivo
        </h2>
        <ul className="space-y-2">
          {events.slice(0, 5).map((e) => (
            <li key={e.txHash} className="flex items-center justify-between text-sm">
              <span>
                <span className="text-foreground font-medium">{e.winner}</span>
                <span className="text-muted-foreground"> gano </span>
                <span className="text-foreground font-medium">{e.amount} USDC</span>
                <span className="text-muted-foreground"> en {e.gameType}</span>
              </span>
              <a
                href={`https://app.roninchain.com/tx/${e.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                hace {e.secondsAgo}s · ver tx
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
```

Cada item linkea al explorer de Ronin — el visitor verifica con sus propios ojos. **Eso es trust real en Web3**.

## Feature Grid Pattern — Games Showcase

```tsx
// apps/web/src/landing/GamesSection.tsx
const games = [
  { title: 'Cara o cruz', description: '50/50. VRF decide. Resultado en <3 segundos.' },
  { title: 'Dados', description: 'Cada jugador tira un dado. Numero mas alto gana.' },
  { title: 'Higher / lower', description: 'Recibe 1-100. El mas alto se lleva el premio.' },
]
```

## How It Works -- 3-Step Pattern (outcome-led)

```tsx
const steps = [
  { number: '01', title: 'Encuentra rival',
    description: 'Elige juego y monto. Te emparejamos en menos de 5 segundos.' },
  { number: '02', title: 'Juega el duelo',
    description: 'Cara o cruz, dados o higher/lower. VRF decide al instante.' },
  { number: '03', title: 'Cobra al instante',
    description: 'Ganador acreditado en su balance. Retira cuando quieras.' },
]
```

Nota: el paso "conecta wallet/deposita" deliberadamente NO es paso 1 — es onboarding, no flujo de juego.

## Fairness Section (replaces Pricing)

```tsx
const trustPoints = [
  { title: 'VRF verificable',
    description: 'Ronin VRF nativo. Cada resultado tiene tx hash en el explorer.',
    link: 'https://app.roninchain.com/contracts/...' },
  { title: '0% house edge',
    description: 'Facilitador P2P, NO casino. Solo una pequena fee del prize pool.' },
  { title: 'Fondos seguros',
    description: 'Smart contract auditado. Retira cuando quieras, sin restricciones.' },
  { title: 'Codigo abierto',
    description: 'Contratos verificados en Sourcify. Audita el codigo tu mismo.',
    link: 'https://sourcify.roninchain.com/...' },
]
```

Cada trust point con link al explorer cuando aplica. **Trust = verificable, no afirmado**.

## CTA Copy Rules (Web3 Gaming 2026)

| Stage del visitor | CTA recomendado | Cuando usar |
|--------------------|-----------------|-------------|
| Cold (hero) | "Ver duelos en vivo" / "Probar demo" | Bajo friccion, sin commitment |
| Warming (mid-page) | "Como funciona" / "Ver juegos" | Educacion |
| Hot (post-trust) | "Conectar wallet y jugar" | Solo despues de trust acumulado |
| Final CTA (footer) | "Empezar ahora" + 1 trust cue | Cierre |

**Personalized CTA convierte +202% vs generico** — si tienes UTM source o campaña, adapta el copy.

**Mobile**: pon el CTA primario en el "thumb zone" (tercio inferior de la pantalla) — +15% click-through vs top-heavy.

**Evitar SIEMPRE**: "Apostar", "Bet", "Gamble", "Wager", "Casino" — CryptoDuels es P2P facilitator, NO casino.

## Forms — Optimizacion 2026

Si la landing tiene algun form (waitlist, newsletter, alpha access):

| Campos | Conversion |
|--------|-----------|
| 1 campo | 26.1% |
| 2 campos | 24.7% |
| 3 campos | 19.8% |
| 4-5 campos | 15.8% |
| 6+ campos | drop pronunciado |

**Reglas 2026 (basado en 2,000+ forms testeados):**
- **5 campos como maximo** inicial — campos adicionales >50% de completitud
- **Validacion en tiempo real** → +22% completitud (detecta errores mientras escribe)
- **Touch targets grandes** (min 44x44px) → +35% conversion mobile
- Un campo = una pregunta = un dato. Si no es critico, fuera.

## FAQ Section — Objection Handling

| Objecion | FAQ que la resuelve |
|----------|---------------------|
| "Es justo?" | "Como se generan los resultados?" → VRF + link a explorer |
| "Mis fondos estan seguros?" | "Puedo retirar cuando quiera?" → Si, withdraw() siempre accesible |
| "Es gambling?" | "Es CryptoDuels un casino?" → No, facilitador P2P |
| "Cuanto cuesta?" | "Hay comisiones?" → Solo una fee % del prize pool |
| "Necesito ETH para gas?" | "Como pago el gas?" → RON (no ETH), o gas sponsored si aplica |

**FAQPage schema:** Google removio FAQ rich results del SERP; schema sigue valido para AO. Cross-ref: skill `seo`.

## Hero Video — pattern 2026

Video hero volviendo pero **NO retarda understanding**.

| Tipo | Cuando usar | Tooling 2026 |
|------|-------------|--------------|
| Loop de juego real | Default — siempre que se pueda | Captura WebM/MP4 del producto |
| Video AI generado | Concept reels, hero stylized | **Veo 3.1** (audio nativo, 4K 60fps) |
| Lottie | Animaciones cortas de UI | Lottie para UI motion |
| Animated GIF | NUNCA — anti-pattern desde 2026-08 | Sustituir por `<video autoplay muted loop playsinline>` ([web.dev](https://web.dev/articles/replace-gifs-with-videos)) |

**IMPORTANTE 2026**: Sora se apagó 2026-04-26. Para video hero AI usar **Veo 3.1** (Google): audio sincronizado, 4K 60fps, 8s clips.

Reglas tecnicas:
- `<video autoplay muted playsinline loop poster="...">` — poster es CRITICO para LCP
- Preferir loop corto (4-8s) WebM/MP4. NUNCA bloquear interaccion.
- Video comprimido es tipicamente mucho mas ligero que un GIF animado equivalente — [web.dev: Replace GIFs with videos](https://web.dev/articles/replace-gifs-with-videos)

### Autoplay y motion accesible (WIG 2026-08 / WCAG 2.2.2)

Endurecido por Vercel Web Interface Guidelines el 2026-08-18 ([commit 51af38a](https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0)):

- **Autoplay solo para loops muteados no-esenciales.** Cualquier otra motion auto-iniciada exige disparo por input del usuario.
- **Motion autoplay >5s junto a otro contenido exige controles pause/stop/hide** — [WCAG 2.2.2 Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html). Un video hero de >5s junto al copy del hero NO es compliant sin boton de pausa.
- **Loops decorativos muteados deben parar bajo `prefers-reduced-motion`.** Aplica tambien al auto-spin decorativo GSAP del hero de CryptoDuels — gatear con `gsap.matchMedia()` en `(prefers-reduced-motion: reduce)`.
- **Media accesible**: captions/transcripciones/descripciones segun corresponda; controles keyboard-operable; media decorativa oculta a tecnologias de apoyo (`aria-hidden`) — [W3C Accessible Audio & Video](https://www.w3.org/WAI/media/av/).
- **Gestos**: drag/swipe/pinch/path requieren alternativa tap/click + keyboard salvo que el gesto sea esencial — [WCAG 2.2 Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html). En la landing CryptoDuels: un carrusel swipe entre los 3 juegos necesita botones anteriores/siguientes operables por teclado.

**Adiciones WIG posteriores (2026):** tiempo minimo visible de spinner/skeleton (~300–500 ms, evita flash de contenido), supresion de rubber-band en desktop, y NUNCA `transition: all` — [commits](https://github.com/vercel-labs/web-interface-guidelines/commits/main). Relevante para el live activity feed (skeleton de carga) y los componentes UI de motion en la landing.

### Safari: video-as-image en `<picture>` (loops cortos)

Para loops no-esenciales de pocos segundos (micro-demo de moneda en el hero), Safari renderiza un MP4 H.264 dentro de `<picture>` mediante su image pipeline; los demas navegadores caen al still fallback. Gatear el source MP4 con `prefers-reduced-motion`. Usar `<video>` normal cuando se necesiten controles o la animacion conveye informacion esencial. Fuente: [Apple — Delivering video content for Safari](https://developer.apple.com/documentation/webkit/delivering-video-content-for-safari#Use-MP4-Video-Instead-of-Animated-GIFs).

```tsx
// apps/web/src/landing/HeroLoop.tsx — decorative loop with still fallback
<picture>
  <source
    type="video/mp4"
    srcSet="/loops/coinflip-h264.mp4"
    media="(prefers-reduced-motion: no-preference)"
  />
  <img src="/loops/coinflip-poster.webp" alt="" width={640} height={480} aria-hidden="true" />
</picture>
```

## Enhanced Routing — Performance Automatico (Nuevo 16.3)

**Sin configuracion necesaria** — pero afecta la landing:

- **Layout deduplication**: al prefetchar multiples URLs con layout compartido, el layout se descarga UNA vez. Landing con header/footer comun = menos bytes.
- **Incremental prefetching**: solo se prefetchea lo que no esta ya en cache. Navegacion de marketing → dapp = mas ligero.
- **Impacto en perf**: mas requests con menos size total. La landing se siente mas rapida al navegar fuera.

## Next.js Metadata — Streaming y Server Components

Next.js 16.3 usa Server Components para metadata por defecto: `generateMetadata` y `generateViewport()` se ejecutan en paralelo con el rendering, **no bloquean** el HTML inicial (desde 15.2). Esto es critico para la landing page.

**Deprecations (stable, no action needed):**
- `experimental.edgeRuntime` eliminado → Edge runtime deprecated, `proxy.ts` usa `nodejs`.
- `experimental.dynamicIO` y `experimental.ppr` eliminados → migrar a `cacheComponents: true`.
- `experimental.useCache` deprecated → migra a `cacheComponents: true`.
- `prefetchInlining` activado por defecto, `unstable_io` stabilizado.
- `cacheComponents: true` and `partialPrefetching: true` declaradas como futuros defaults.

**Turbopack:** Cache habilitado por defecto en `next dev` desde 16.3.x. La landing se beneficia de cold-start mas rapido.

**React Compiler:** Estable (`reactCompiler: true`). NO `useMemo`/`useCallback` manuales — React Compiler memoiza por vos.

**Best practice — `queryClient.query()`:** Para reads solo de TanStack Query desde Server Components, usar `queryClient.query()` en vez de `queryClient.fetchQuery()` — es la API oficial actualizada (5.107.x). Retorna `data` directamente, no `{ data }`.

### generateMetadata (streaming, no blocking)

```ts
// apps/web/app/layout.tsx o apps/web/app/page.tsx (landing)
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: {
    default: 'CryptoDuels — Duelos P2P verificables en Ronin',
    template: '%s | CryptoDuels',
  },
  description: 'Juega contra otros jugadores en duelos on-chain con VRF verificable. Sin casa, sin trampas. Gana USDC.',
  metadataBase: new URL('https://cryptoduels.com'),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'es_ES',
    siteName: 'CryptoDuels',
    title: 'CryptoDuels — Duelos P2P verificables en Ronin',
    description: 'Juega contra otros jugadores en duelos on-chain con VRF verificable.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'CryptoDuels — Duelos P2P on-chain',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CryptoDuels — Duelos P2P verificables en Ronin',
    description: 'Juega contra otros jugadores en duelos on-chain con VRF verificable.',
    images: ['/og-image.png'],
  },
}
```

### generateViewport() (nuevo — reemplaza viewport/themeColor/colorScheme)

`viewport`, `themeColor` y `colorScheme` en metadata estandar estan deprecados. Usar `generateViewport()`:

```ts
import { generateViewport } from 'next'

export function viewport() {
  return generateViewport({
    themeColor: '#0a0a0a',
    colorScheme: 'dark',
    viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
  })
}
```

### htmlLimitedBots (deteccion de crawlers HTML)

Para bots que solo renderizan HTML (Facebook, Slack, LinkedIn), Next.js 16.3 detecta por User-Agent automaticamente y sirve HTML basico sin JS:

```ts
// robots.ts — htmlLimitedBots se detecta automaticamente, pero se puede ser explicito
export default function robots() {
  return {
    rules: {
      userAgent: '*',
      disallow: ['/api/', '/admin/'],
      other: ['generative-ai'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
```

> **Nota**: `metadataBase` permite paths relativos en campos URL-based (openGraph images, twitter images). Los metadata objects de segmentos multiples se mergean shallowly — el segmento hijo sobrescribe los campos del padre.

### SEO Checklist para Landing (CryptoDuels)

| Elemento | Implementacion |
|----------|----------------|
| Title tag <60 chars | ✅ (meta title template) |
| Meta description 150-160 chars | ✅ |
| OG image 1200x630 | ✅ |
| robots.txt no indexar /api | ✅ |
| sitemap.xml actualizado | ✅ |
| FAQPage schema (seccion FAQ) | ✅ |
| htmlLimitedBots OK | ✅ (automatico 16.3) |
| `other: ['generative-ai']` en robots | ✅ (16.3 stable) |
| `lastmod` real en sitemap | Google ignora `<priority>`/`<changefreq>` y solo usa `<lastmod>` si es consistentemente verificable — emitir fecha real, no relleno ([Google sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)) |

## Material de referencia

El contenido de profundidad de este documento vive en [`references/performance-cache-components-stable.md`](references/performance-cache-components-stable.md): Performance (Cache Components stable), AI Search Optimization, Anti-Patrones (actualizado 2026), Conversion Benchmarks (referencia 2024), Cross-References, Stack pinning. La lista MAL/BIEN expandida y los benchmarks de landing estan en [`references/details.md`](references/details.md).
