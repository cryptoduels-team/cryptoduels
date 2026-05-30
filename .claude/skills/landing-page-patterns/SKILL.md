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

Conversion-focused landing page patterns for Web3 gaming. Cubre estructura, copy, jerarquia visual y CTA. Codigo en Next.js 16.2, React 19, Tailwind v4, shadcn/ui. GSAP 3.15 para scrolltelling. Framer Motion fue renombrado a `motion` (package `motion`, import `motion/react`) — solo se usa in-app, NUNCA en la landing.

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

### Por que NO "Conectar Wallet" como CTA primario

Estudios de conversion 2026 son consistentes: **"Connect Wallet" pide commitment antes de generar confianza**. Para visitor cold, el CTA primario debe ser de baja friccion ("Ver actividad", "Probar demo", "Como funciona"). Mete "Conectar Wallet" mas abajo, **despues del scroll**, cuando ya hay confianza acumulada.

DappRadar Q1 2026: protocolos con onboarding moderno (smart wallet, passkey, gas sponsored) crecieron MAU **+28% QoQ** vs **+4%** los que dependen de wallet tradicional. La friccion del wallet connect es real y medible.

### Hero Section Component

```tsx
// src/app/(marketing)/components/hero-section.tsx
import { Button } from '@/components/ui/button'
import { PlayCircle } from '@phosphor-icons/react'

export function HeroSection() {
  return (
    <section className="relative overflow-hidden py-20 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
          <div className="space-y-8">
            <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
              Reta y gana USDC en menos de 3 segundos
            </h1>
            <p className="max-w-lg text-lg text-muted-foreground">
              Duelos P2P verificables on-chain. Sin casa, sin trampas, sin esperas.
              Mira un duelo en vivo antes de jugar.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              {/* CTA primario: bajo friccion */}
              <Button size="lg" className="gap-2">
                <PlayCircle size={16} /> Ver duelos en vivo
              </Button>
              {/* Conectar Wallet va MAS ABAJO, despues del scroll */}
            </div>
            {/* UN solo trust cue, verificable */}
            <a
              href="https://app.roninchain.com/tx/0x..."
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-green-500" />
              Ultimo duelo resuelto hace 12s — ver on-chain
            </a>
          </div>
          <div className="relative">
            {/* Loop de juego real (preferencia) o video AI generado */}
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
// src/app/(marketing)/components/live-activity.tsx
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
import { Coin, Dice, TrendingUp } from '@phosphor-icons/react'

const games = [
  { icon: Coin, title: 'Cara o cruz',
    description: '50/50. VRF decide. Resultado en menos de 3 segundos.' },
  { icon: Dice, title: 'Dados',
    description: 'Cada jugador tira un dado. Numero mas alto gana.' },
  { icon: TrendingUp, title: 'Higher / lower',
    description: 'Recibe un numero del 1 al 100. El mas alto se lleva el premio.' },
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

**Friccion psicologica en el copy**: cambiar "Registrarse" por "Probar gratis" puede subir la tasa de inicio en un **+104%** — "probar" implica evaluacion temporal, no compromiso permanente. Aplicar el mismo principio: "Ver un duelo" > "Empezar" para cold visitors.

**Mobile**: pon el CTA primario en el "thumb zone" (tercio inferior de la pantalla) — +15% click-through vs top-heavy.

**Evitar SIEMPRE**: "Apostar", "Bet", "Gamble", "Wager", "Casino" — CryptoDuels es P2P facilitator, NO casino.

## Forms — menos campos = mas conversion

Si la landing tiene algun form (waitlist, newsletter, alpha access):

| Campos | Conversion |
|--------|-----------|
| 3 campos | 10.1% |
| 4-7 campos | drop pronunciado |
| 9+ campos | 3.6% |

**El mayor lever en A/B testing**: reducir el numero de campos entrega hasta **+120% de lift en conversion** — es el impacto mas alto documentado en tests de formularios. Prioridad sobre casi cualquier otro cambio visual.

Regla: un campo = una pregunta = un dato. Si no es critico, fuera.

## FAQ Section -- Objection Handling (post-2026-05-07)

| Objecion | FAQ que la resuelve |
|----------|---------------------|
| "Es justo?" | "Como se generan los resultados?" → VRF + link a explorer |
| "Mis fondos estan seguros?" | "Puedo retirar cuando quiera?" → Si, withdraw() siempre accesible |
| "Es gambling?" | "Es CryptoDuels un casino?" → No, facilitador P2P |
| "Cuanto cuesta?" | "Hay comisiones?" → Solo una fee % del prize pool |
| "Necesito ETH para gas?" | "Como pago el gas?" → RON (no ETH), o gas sponsored si aplica |

**FAQPage schema (cambio 2026-05-07):** Google elimino los FAQ rich results del SERP. El schema `FAQPage` sigue siendo inofensivo si ya existe, pero Google no documenta beneficio para AI Overviews. **Accion**: no añadir markup nuevo; exportar datos historicos de Search Console antes de agosto 2026 (cuando desaparece el API). Cross-ref: skill `seo` para detalles de structured data.

## Hero Video — pattern 2026

Video hero esta volviendo, pero con una condicion: **NO debe retrasar el understanding**. Si el video tarda 2s en cargar y oculta la headline, mata conversion.

| Tipo | Cuando usar | Tooling 2026 |
|------|-------------|--------------|
| Loop de juego real | Default — siempre que se pueda | Captura WebM/MP4 del producto |
| Video AI generado | Concept reels, hero stylized | **Veo 3.1** (audio nativo, 4K 60fps) |
| GIF/Lottie | Animaciones cortas, decorativas | Lottie para UI motion |

**IMPORTANTE 2026**: Sora (OpenAI) **se apago el 2026-04-26** — API hasta 2026-09-24, despues nada. Para video hero AI usar **Veo 3.1** (Google) que ahora es el benchmark: audio sincronizado, 4K 60fps, 8s clips listos para timeline.

Reglas tecnicas:
- `<video autoplay muted playsinline loop poster="...">` — poster es CRITICO para LCP
- Preferir loop corto (4-8s) WebM con fallback MP4
- Lazy si no esta above the fold
- NUNCA bloquear interaccion con el video — texto y CTA siempre tappables

## Performance Notes

| Regla | Implementacion | Por que |
|-------|----------------|---------|
| Hero image/video con `priority` | `<Image priority>` o `<video poster>` | LCP < 2.5s |
| Lazy-load below fold | `loading="lazy"` por defecto | Bandwidth + INP |
| Minimizar JS client | Sections como Server Components | INP < 200ms |
| WebSocket stats client-only | Aislar live activity en client component | Resto Server Component |
| Speed = ingresos | 0.1s de mejora = +8-10% conversion | Velocidad = revenue |
| Formato WebP obligatorio | Convertir todas las imagenes a WebP | 25-35% menos peso que JPEG/PNG sin perdida visible |

**Target Core Web Vitals 2026**: LCP < 2.5s, CLS < 0.1, **INP < 200ms** (INP es ranking signal de Google desde 2024 y sigue siendo critico).

## Anti-Patrones (actualizado 2026)

```
MAL: Multiples CTAs compitiendo en el hero
BIEN: UN CTA primario unico, secundarios en nav o links discretos

MAL: "Conectar Wallet" como primer CTA en hero
BIEN: CTA bajo friccion ("Ver duelos en vivo") en hero, wallet connect post-trust

MAL: "Apuesta ahora" / "Gamble" / "Bet" / "Casino"
BIEN: "Jugar Ahora" / "Retar" / "Duelo" — SIEMPRE lenguaje P2P

MAL: Generic stock photos de crypto / Lambo / Bitcoin holograms
BIEN: Loops reales del juego, animaciones GSAP de dados/monedas

MAL: Logo wall ("Featured in CoinDesk") + testimonials estaticos
BIEN: Live activity feed con tx hashes verificables on-chain

MAL: Headline explicando mecanismo ("Powered by Ronin VRF")
BIEN: Headline prometiendo outcome ("Gana USDC en 3 segundos")

MAL: Filler words (delve, leverage, amazing, cutting-edge, revolutionary)
BIEN: Verbos directos + features con nombre concreto

MAL: Copy a nivel "professional" (tech jargon)
BIEN: 5th-7th grade reading level — abuela-test

MAL: Form de 9 campos para waitlist
BIEN: Maximo 3 campos (email + un dato critico)

MAL: Video hero pesado que retrasa LCP
BIEN: Loop corto WebM con poster, o sin video si performance esta en riesgo

MAL: Landing como app (mucho JS client-side)
BIEN: Server Components, minimal interactivity, lazy below fold

MAL: No mostrar contratos verificados
BIEN: Links directos al explorer de Ronin con contratos verificados

MAL: Menu de navegacion completo en la landing page
BIEN: Nav minima (logo + CTA) o sin nav — datos Unbounce: nav completa = -10-15% conversion

MAL: Focus outline: none en CSS (limpieza visual)
BIEN: :focus-visible + outline visible, scroll-padding-top en html para evitar que sticky nav tape el foco (WCAG 2.2 SC 2.4.11 Focus Not Obscured)
```

## Conversion Benchmarks (referencia 2026)

| Vertical | Median | Top quartile |
|----------|--------|--------------|
| Events & entertainment | 12.3% | 18%+ |
| Financial services | 8.4% | 14%+ |
| SaaS / tech | 3.8% | 11.6% |
| Crypto (paid traffic, signup) | 3-8% | 10%+ |
| Crypto (lead gen / waitlist) | 8-15% | 18%+ |
| Top quartile cross-industry | — | 11.45%+ |

CryptoDuels es **gaming + entertainment** — apuntar al benchmark de 12.3% median, top performers >18%. Si la landing convierte <6%, hay problemas estructurales (no afinacion). Tracking minimo: visitor → conecta wallet → primer deposito.

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `web-design-guidelines` | Spacing, contraste, accesibilidad WCAG 2.2 | Visual design y a11y |
| `tailwind-v4-shadcn` | Design tokens y variantes CVA | Consistencia visual |
| `core-web-vitals` | LCP, CLS, INP (ranking signal) | Performance |
| `gsap-scrolltrigger` | Scrolltelling en landing (NO Framer Motion en marketing) | Hero reveal, stats counter |
| `gsap-react` | useGSAP, contextSafe, cleanup | Cualquier animacion en landing |
| `siwe-authentication` | Flujo connect-wallet en seccion 8 (no en hero) | CTA "Conectar Wallet" |
| `frontend-web3` | Tanto widget, Wagmi v2, aprobacion USDC | Seccion "Como funciona" |
| `sileo-toast-notifications` | Feedback al conectar wallet o errores | Interacciones CTA |
| `qa-visual` | A11y check con WCAG 2.2 (target size 24x24, focus appearance) | QA pre-deploy |
| `accessibility` | SC 2.4.11 Focus Not Obscured (Minimum), combobox gotchas, scroll-padding-top para sticky nav | WCAG 2.2 compliance |
| `seo` | JSON-LD structured data, AI Overviews / SGE optimization, FAQPage schema, Next.js metadata API | Visibilidad en AI search (ChatGPT, Perplexity, Google AI Overviews) |

## Stack pinning

- Next.js **16.2.6** App Router (Server Components default, `'use client'` solo cuando necesario)
  - `ImageResponse` (OG images al edge) es **2-20x mas rapido** en 16.2 — generar OG dinamicas ya no penaliza LCP.
  - `<Link transitionTypes>` estable (no experimental): permite disparar View Transitions distintas segun direccion de navegacion. Solo App Router. Util para la transicion landing → app.
- React 19 (React Compiler activo — NO useMemo/useCallback manuales)
- Tailwind v4.2.4 con `@theme inline` (cero hex literals)
- GSAP **3.15.0** + `@gsap/react` 2.1.2 para landing scrolltelling. Fix 3.15: ScrollTrigger snap callbacks dentro de `useGSAP()` ya se limpian correctamente. Nueva prop: `easeReverse` (reemplaza `yoyoEase`, deprecado).
- **Framer Motion → `motion`**: package renombrado a `motion`, import `motion/react`. Solo se usa in-app, NUNCA en landing. No hay breaking changes en el API React.
- shadcn/ui customizado con Radix primitives

> Verificado: 2026-05-30 — Fuentes: digitalapplied (2,000 paginas testeadas Q4 2025-Q1 2026), DappRadar Q1 2026 (account abstraction +28% MAU), OpenAI Sora shutdown 2026-04-26, Veo 3.1 release, Unbounce Conversion Benchmark 2026 (events & entertainment 12.3%), ChainVibe (wallet connect = weak primary CTA), Google Search Central (FAQPage deprecation completa 2026-05-07; API hasta ago 2026; sin beneficio documentado para AI Overviews), web.dev (CWV: LCP<2.5s, CLS<0.1, INP<200ms al dia), GSAP changelog 3.15.0, Motion changelog v12 (framer-motion rebrand), Superfiles/SaaSFrame (bento grid 2026), W3C WCAG 2.2 (SC 2.4.11 = Focus Not Obscured Minimum; SC 2.4.13 = Focus Appearance — nombres corregidos), involve.me / LandingPageFlow / OptiMonk (CTA psychology +104% trial framing, form-length +120% lift), Next.js docs 16.2 (ImageResponse 2-20x, Link transitionTypes stable), WebP 25-35% compression (ConvertCart 2026), 0.1s = +8-10% conv (OptiMonk / LandingPageFlow 2026).
