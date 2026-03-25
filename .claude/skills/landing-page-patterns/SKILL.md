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

Conversion-focused landing page patterns for Web3 gaming. Covers page structure, copy frameworks, visual hierarchy, and CTA optimization. All code examples use Next.js 16, React 19, Tailwind v4, and shadcn/ui.

## Page Structure -- Above the Fold

```
+----------------------------------+
| Nav: Logo | Links | CTA button   |
+----------------------------------+
| Hero Section                     |
| +------------+-----------------+ |
| | Headline   |    Visual/      | |
| | Subheadline|    Game Demo    | |
| | CTA Button |    or Animation | |
| | Social proof|               | |
| +------------+-----------------+ |
+----------------------------------+
```

La primera impresion se forma en 5 segundos. Todo lo critico debe estar visible sin scroll.

**Regla de oro**: Un solo objetivo por pagina. Cada seccion empuja al visitante hacia el CTA principal.

## Hero Section Checklist

| Elemento | Best Practice | Ejemplo (CryptoDuels) |
|----------|---------------|------------------------|
| Headline | Beneficio, <10 palabras, outcome-driven | "Duelos P2P instantaneos en blockchain" |
| Subheadline | Como funciona, 1-2 frases | "Elige tu juego, deposita USDC, gana al instante con VRF verificable" |
| CTA primario | Verbo de accion, alto contraste | "Conectar Wallet" / "Jugar Ahora" |
| Visual | Screenshot de producto o animacion | Animacion de moneda volteandose o dados |
| Social proof | Metricas en vivo | "2,500+ duelos jugados | 500+ jugadores activos" |

### Hero Section Component

```tsx
// src/app/(marketing)/components/hero-section.tsx
import { Button } from '@/components/ui/button'
import { Sword } from '@phosphor-icons/react'

export function HeroSection() {
  return (
    <section className="relative overflow-hidden py-20 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
          <div className="space-y-8">
            <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
              Duelos P2P instantaneos en blockchain
            </h1>
            <p className="max-w-lg text-lg text-muted-foreground">
              Cara o Cruz, Dados, Higher/Lower. Deposita USDC, reta a otro jugador,
              y el ganador se lleva todo. Resultados verificables con VRF on-chain.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="gap-2">
                <Sword size={16} /> Jugar Ahora
              </Button>
              <Button size="lg" variant="outline">Como funciona</Button>
            </div>
            <div className="flex gap-8 text-sm text-muted-foreground">
              <div><span className="text-2xl font-bold text-foreground">2,500+</span><br />duelos jugados</div>
              <div><span className="text-2xl font-bold text-foreground">500+</span><br />jugadores activos</div>
              <div><span className="text-2xl font-bold text-foreground">&lt;3s</span><br />por duelo</div>
            </div>
          </div>
          <div className="relative">
            {/* Animacion del juego o screenshot */}
          </div>
        </div>
      </div>
    </section>
  )
}
```

## Copy Frameworks

### PAS (Pain - Agitate - Solve)

| Paso | Proposito | Ejemplo CryptoDuels |
|------|-----------|---------------------|
| Pain | Identificar problema | "Los juegos online no son transparentes — no sabes si el resultado es justo" |
| Agitate | Intensificar urgencia | "Cada partida podria estar manipulada. Nunca sabes si la casa tiene ventaja" |
| Solve | Presentar solucion | "CryptoDuels usa VRF verificable on-chain. Cada resultado es publico y auditable" |

### 4U Headline Test

| U | Pregunta | Ejemplo |
|---|----------|---------|
| Useful | Resuelve problema real? | "Gana USDC con duelos P2P verificables" |
| Urgent | Razon para actuar ahora? | "Hay jugadores buscando oponente ahora mismo" |
| Unique | Es diferenciador? | "El unico P2P con VRF nativo en Ronin" |
| Ultra-specific | Datos concretos? | "3 juegos, duelos en menos de 3 segundos, 0% house edge" |

## Section Order (Full Page)

| Orden | Seccion | Proposito |
|-------|---------|-----------|
| 1 | Hero | Hook + CTA primario (Conectar Wallet) |
| 2 | Live stats bar | Confianza (duelos en vivo, jugadores online) |
| 3 | How it works | Proceso en 3 pasos |
| 4 | Games showcase | Los 3 juegos con demos visuales |
| 5 | Fairness / VRF | Transparencia on-chain, verificable |
| 6 | Tiers / Entry fees | Opciones de monto (no pricing — son entry fees) |
| 7 | FAQ | Manejo de objeciones |
| 8 | Final CTA | Repetir CTA primario |
| 9 | Footer | Links, legal, social media |

**Nota**: NO hay seccion de pricing. CryptoDuels es free-to-use, los jugadores solo pagan entry fees por duelo.

## Feature Grid Pattern — Games Showcase

```tsx
import { Coin, Dice, TrendingUp } from '@phosphor-icons/react'

const games = [
  { icon: Coin, title: 'Cara o Cruz',
    description: 'Clasico 50/50. El VRF decide. Resultado en menos de 3 segundos.' },
  { icon: Dice, title: 'Dados',
    description: 'Cada jugador tira un dado. El numero mas alto gana.' },
  { icon: TrendingUp, title: 'Higher / Lower',
    description: 'Recibe un numero del 1 al 100. El mas alto se lleva el premio.' },
]
```

## How It Works -- 3-Step Pattern

```tsx
const steps = [
  { number: '01', title: 'Conecta tu wallet',
    description: 'Usa Ronin Wallet via Tanto. Deposita USDC en el vault.' },
  { number: '02', title: 'Elige juego y monto',
    description: 'Cara o Cruz, Dados, o Higher/Lower. Entry fees desde 1 USDC.' },
  { number: '03', title: 'Juega y gana',
    description: 'Matchmaking instantaneo. VRF resuelve. Ganador acreditado al instante.' },
]
```

## Fairness Section (replaces Pricing)

```tsx
const trustPoints = [
  { title: 'VRF verificable', description: 'Ronin VRF nativo genera resultados on-chain. Cualquiera puede verificar.' },
  { title: '0% house edge', description: 'Facilitador P2P, no casino. Solo una pequena fee del prize pool.' },
  { title: 'Fondos seguros', description: 'Smart contract auditado. Retira cuando quieras, sin restricciones.' },
  { title: 'Codigo abierto', description: 'Contratos verificados en Sourcify. Transparencia total.' },
]
```

## CTA Copy Rules (Web3 Gaming)

| Pattern | Ejemplo | Cuando usar |
|---------|---------|-------------|
| Accion directa | "Jugar Ahora" | CTA primario |
| Conectar | "Conectar Wallet" | Primer paso |
| Explorar | "Ver juegos" | Reducir friccion |
| Social | "Unirse a la arena" | Comunidad |

**Evitar**: "Apostar", "Bet", "Gamble", "Wager" — CryptoDuels es P2P, NO casino.

## FAQ Section -- Objection Handling

| Objecion | FAQ que la resuelve |
|----------|---------------------|
| "Es justo?" | "Como se generan los resultados?" → VRF explicado |
| "Mis fondos estan seguros?" | "Puedo retirar cuando quiera?" → Si, withdraw() siempre accesible |
| "Es gambling?" | "Es CryptoDuels un casino?" → No, facilitador P2P |
| "Cuanto cuesta?" | "Hay comisiones?" → Solo una fee % del prize pool |

## Performance Notes

| Regla | Implementacion |
|-------|----------------|
| Hero image con priority | `<Image priority>` para LCP < 2.5s |
| Lazy-load below fold | Imagenes sin `priority` |
| Minimizar JS client | Sections como Server Components |
| WebSocket stats | Client component solo para live stats |

**Target Core Web Vitals**: LCP < 2.5s, CLS < 0.1, INP < 200ms

## Anti-Patrones

```
MAL: Multiples CTAs compitiendo en el hero
BIEN: Un CTA primario + un secundario maximo

MAL: "Apuesta ahora" / "Gamble" / "Bet"
BIEN: "Jugar Ahora" / "Retar" / "Duelo" — SIEMPRE lenguaje P2P

MAL: Generic stock photos de crypto
BIEN: Screenshots reales del juego, animaciones de dados/monedas

MAL: Landing page como app (mucho JavaScript client-side)
BIEN: Server Components, minimal interactivity, lazy-load below fold

MAL: No mostrar contratos verificados
BIEN: Links directos al explorer de Ronin con contratos verificados
```

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `web-design-guidelines` | Spacing, contraste, accesibilidad | Visual design y a11y |
| `tailwind-v4-shadcn` | Design tokens y variantes CVA | Consistencia visual |
| `core-web-vitals` | LCP, CLS, INP optimization | Performance |
| `framer-motion-game-animations` | Animaciones de moneda, dados, partidas | Hero section y game showcase |
| `siwe-authentication` | Flujo connect-wallet en la landing | CTA "Conectar Wallet" |
| `sileo-toast-notifications` | Feedback al conectar wallet o errores | Interacciones CTA |
| `frontend-web3` | Tanto widget, Wagmi v2, aprobacion USDC | Seccion "Como funciona" |

> Verificado: 2026-03-18 — Fuentes: gam3s.gg, blockmanity.com (Web3 gaming 2026: stablecoins, play-to-own, sustainability > speculation). Patrones vigentes.
