---
name: landing-page-patterns
description: Landing page conversion patterns for Web3 gaming platforms. Hero sections, social proof, feature grids, CTA placement, and conversion copywriting. Use when building or improving landing pages, marketing pages, or product pages.
trigger: "cuando construyas landing pages, paginas de marketing, o optimices conversion"
scope: frontend
auto_invoke:
  - "construir landing page"
  - "optimizar conversion/CTA"
  - "disenar hero section"
  - "crear pagina de marketing Web3"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Landing Page Patterns

Conversion-focused landing page patterns for Web3 gaming. Cubre estructura, copy, jerarquia visual y CTA. Codigo en Next.js 16.3, React 19, Tailwind v4, shadcn/ui. GSAP 3.15 para scrolltelling. Framer Motion fue renombrado a `motion` (package `motion`, import `motion/react`) — solo se usa in-app, NUNCA en la landing.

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

DappRadar Q1 2026: protocolos con onboarding moderno (smart wallet, passkey, gas sponsored) crecieron MAU **+28% QoQ** vs **+4%** los que dependen de wallet tradicional. La friccion del wallet connect es real y medible.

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

| Campos | Conversion |
|--------|-----------|
| 3 campos | 10.1% |
| 4-7 campos | drop pronunciado |
| 9+ campos | 3.6% |

Regla: un campo = una pregunta = un dato. Si no es critico, fuera.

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

## Performance (Cache Components stable)

| Regla | Implementacion | Por que |
|-------|----------------|---------|
| Hero con `priority` | `<Image priority>` / `<video poster>` | LCP < 2.5s |
| Lazy below fold | `loading="lazy"` | Bandwidth + INP |
| Minimizar JS client | Server Components | INP < 200ms |
| WebSocket stats client-only | Aislar live activity | Resto Server Component |
| Cache Components stable | `cacheComponents: true` en next.config | PPR estable (reemplaza PPR experimental) |

**Target Core Web Vitals 2026**: LCP < 2.5s, CLS < 0.1, **INP < 200ms**.

### Impacto de Core Web Vitals en conversion

No son solo metrics de performance — son conversion factors directos:
- Paginas CWV-compliant tienen **24% menos abandono**
- Cada segundo de delay en LCP reduce conversiones **~7%**
- CLS > 0.1 causa **~10% loss** en interacciones (clicks perdidos)
- INP > 200ms hace la interaccion percibida como "lenta" → abandonment incrementado

<!-- markdown-link-check-disable-next-line -->
> Ver Next.js docs: [Migrating to Cache Components](https://nextjs.org/docs/app/guides/migrating-to-cache-components).

## AI Search Optimization

Google [Optimizing for Generative AI Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) — actualizado 2026-07-10. **Hallazgo critico 2026-08**: Google explicitamente dice que NO necesitas `llms.txt`, markup especial, ni `robots.ts` `other: ['generative-ai']` para ser citado en AI Overviews. Las practicas de SEO traditional (texto visible, FAQPage schema, contenido estructurado, `sitemap.xml`) SON lo que importa.

**Lo que SÍ importa para AO (2026-08 actualizado):**

| Pratica | Impacto en AO | Estado |
|---------|---------------|--------|
| Texto visible completo (no oculto)? | Alto — base para citation | ✅ |
| FAQPage schema JSON-LD? | Medio — ayuda a estructura de respuesta | ✅ (seccion FAQ) |
| Secciones con H2 descriptivo? | Medio — secciones citables | ✅ |
| `sitemap.xml` con `lastmod`? | Bajo-medio — descubrimiento | ⬚ (Revisar) |
| Contenido unico y verificable? | Alto — diferencia de contenido genérico | ✅ (actividad on-chain) |

**robots.ts `other` (16.3 stable):** No es necesario para AI, pero no hace daño si ya lo tienes. Google no lo menciona como factor de ranking.

```ts
// apps/web/app/robots.ts
export default function robots() {
  return {
    rules: {
      userAgent: '*',
      disallow: ['/api/', '/admin/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
```

> **Next.js 16.3 Agent Rules**: Next.js stable 16.3 introduce `agentRules` en config que permite bundlear AGENTS.md docs en la app. No aplica a CryptoDuels (deploy en Vercel sin acceso directo al AGENTS.md), pero relevante para futuros proyectos. Ver: [Next.js 16.3 blog](https://nextjs.org/blog/next-16-3-instant-navigations).

## Anti-Patrones (actualizado 2026)

Un solo CTA primario en hero. Wallet connect post-scroll. NUNCA terminologia de casino (apostar, bet, gamble, casino). Loops reales > stock photos. Live activity > logo walls. Headline de outcome, no mecanismo. Forms ≤ 5 campos con validacion en tiempo real. FAQPage visible (no tooltip oculto). No multi-CTA. No filler words. No "Conectar wallet" above fold. Gameplay-first messaging > tokenomics. No `viewport`/`themeColor` directos en metadata (usar `generateViewport()`). No animated GIF donde video comprimido es adecuado. No motion autoplay >5s sin controles pause/stop/hide (WCAG 2.2.2). No loop decorativo que ignore `prefers-reduced-motion`. No accion gesture-only sin alternativa tap/click + keyboard. Ver: [referencias inline](#anti-patrones)

## Conversion Benchmarks (referencia 2024)

| Vertical | Median | Top quartile |
|----------|--------|--------------|
| Events & entertainment | 12.3% | 18%+ |
| SaaS / tech | 3.8% | 11.6% |
| Crypto (signup) | 3-8% | 10%+ |
| Crypto (waitlist) | 8-15% | 18%+ |

CryptoDuels es **gaming + entertainment** — apuntar a 12.3% median, top >18%. Si convierte <6%, problemas estructurales. Tracking minimo: visitor → conecta wallet → primer deposito.

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `web-design-guidelines` | Spacing, contraste, accesibilidad WCAG 2.2 | Visual design y a11y |
| `tailwind-v4-shadcn` | Design tokens y variantes CVA | Consistencia visual |
| `core-web-vitals` | LCP, CLS, INP (ranking signal) | Performance |
| `seo` | FAQPage schema, generative search optimization (SEO basico, no markup especial) | SEO, AI Overviews, crawlability |
| `gsap-scrolltrigger` | Scrolltelling en landing (NO Framer Motion) | Hero reveal, stats counter |
| `siwe-authentication` | Flujo connect-wallet en seccion 8 (no en hero) | CTA "Conectar Wallet" |
| `frontend-web3` | Tanto widget, Wagmi v2, aprobacion USDC | Seccion "Como funciona" |
| `sileo-toast-notifications` | Feedback al conectar wallet o errores | Interacciones CTA |
| `qa-visual` | A11y check pre-deploy (target size, focus) | QA pre-deploy |

## Stack pinning

- Next.js **16.3.4** App Router (Server Components default, `'use client'` solo cuando necesario). Stable released 2026-08-31. Stable: **v16.3.4** (CryptoDuels: specifier `next@^16.3.2` en `apps/web/package.json`, resuelto a 16.3.4 en `pnpm-lock.yaml`). Re-habilita AVIF Image Optimization ([#97949](https://github.com/vercel/next.js/pull/97949)).
  **Security (16.3.3→16.3.4):** Critical vulnerability fix released 2026-08-26. [Announcement](https://nextjs.org/blog/upcoming-nextjs-security-release-august-2026). Always pin to latest patch — 16.3.4 includes the fix.
  **`catchError` (16.3 stable):** New error boundary helper for Server Components — enables recovery via re-fetching instead of full fallback UI. Use for landing sections that can gracefully reload data. [Docs](https://nextjs.org/blog/next-16-3).
  **Breaking 16.3**: `experimental.edgeRuntime` eliminado (Edge runtime deprecated, `proxy.ts` usa `nodejs`). `experimental.dynamicIO` y `experimental.ppr` eliminados → migrar a `cacheComponents: true`. `experimental.useCache` deprecated → migra a `cacheComponents: true`. `prefetchInlining` activado por defecto. `unstable_io` stabilizado (ya no flag). robots.ts: nuevo campo `other` para bots arbitrary (AI crawlers). `cacheComponents: true` and `partialPrefetching: true` declared as future defaults.
  **Breaking adicional**: `revalidateTag` single-arg => TS error (necesita `cacheLife` profile). Iconos y sitemap: `params` y `id` ahora son `Promise`. `images.minimumCacheTTL` default: 60s → 4h. `next lint` removed. AMP removed. `devIndicators` fields removed. `runtime prefetching` → `runtime optimising`. `next build` output: removed `size` y `First Load JS` metrics. `unstable_` prefixes removed. `buildAdapters` API (alpha).
  **Performance**: Native Node.js streams for SSR (+22% throughput). [Next.js 16.3 blog](https://nextjs.org/blog/next-16-3).
  **TypeScript 7**: `next build` can use TS 7 for type checking (10x faster). Root params (`next/root-params`) allow accessing parent route params from any Server Component.
- React 19.2.8 (`react`/`react-dom`+`react-server-dom-turbopack`) — RSC decoding performance (#37087). React Compiler activo via `reactCompiler: true` (stable) — NO useMemo/useCallback manuales. React 19.2 features: View Transitions, `useEffectEvent`, Activity.
- Tailwind v4.2.4 con `@theme inline` (cero hex literals). v4.2: `font-features-*`, `@container`, `start-*`/`end-*` deprecated. v4.3: `scroll-*`, `zoom-*`, `tab-*`, `@variant` stacked.
- GSAP **3.15.0** + `@gsap/react` 2.1.2 para landing scrolltelling. Fix 3.15: ScrollTrigger snap callbacks dentro de `useGSAP()` limpian correctamente. Nueva prop: `easeReverse` (reemplaza `yoyoEase`, deprecado).
- **Framer Motion → `motion`**: package renombrado a `motion`, import `motion/react`. Version actual **13.1.1** (CryptoDuels `motion@^13.1.1`); npm latest es **13.2.0** (sin breaking changes, adds `animate.addEffect()`, `threeEffect`, spring performance improvements — [CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)). Solo se usa in-app, NUNCA en landing. Fuente: [npm registry motion/latest](https://registry.npmjs.org/motion/latest).
- shadcn/ui customizado con **Radix primitives** (`radix-ui@^1.6.7` en `apps/web/package.json`). shadcn/ui v4 upstream cambio el default de primitives a Base UI (eso es lo que documenta `web-design-guidelines`), pero **este repo fijo Radix** — para CryptoDuels, Radix es la verdad operativa.
- Serwist 9.5+ para PWA (Service Worker, manifest, installability). CryptoDuels ya integrado (serwist.config.ts + `ServiceWorkerProvider`).

> Verificado: 2026-09-08 — Fuentes: Next.js 16.3.4 stable & changelog ([v16.3.4](https://github.com/vercel/next.js/releases/tag/v16.3.4)), Next.js 16.3 Preview releases, React 19.2 changelog, GSAP 3.15.0 changelog, Motion v13.2.0 ([npm latest](https://registry.npmjs.org/motion/latest), [CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)), Veo 3.1 release, Unbounce Conversion Benchmark 2026, DappRadar Q1 2026, Google AI Optimization Guide, Google Generative AI Search Guide, WCAG Patterns / TestParty, Tailwind 4.2-4.3 changelogs, Web3 Gaming 2026 trends (play-and-earn, AAA quality), Vercel WIG [commit 51af38a](https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0) (2026-08-18).
