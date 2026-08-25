# Landing Page Details — Anti-Patterns, Benchmarks, Guides

## Anti-Patterns (actualizado 2026)

```
MAL: Multiples CTAs compitiendo en el hero
BIEN: UN CTA primario unico, secundarios en nav o links discretos

MAL: "Conectar Wallet" como primer CTA en hero
BIEN: CTA bajo friccion ("Ver duelos en vivo") en hero, wallet connect post-trust

MAL: "Apuesta ahora" / "Gamble" / "Bet" / "Casino"
BIEN: "Jugar Ahora" / "Retar" / "Duelo" — lenguaje P2P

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
BIEN: Nav minima (logo + CTA) o sin nav

MAL: Focus outline: none en CSS
BIEN: :focus-visible + outline visible
```

## Conversion Benchmarks (referencia 2024)

| Vertical | Median | Top quartile |
|----------|--------|--------------|
| Events & entertainment | 12.3% | 18%+ |
| Financial services | 8.4% | 14%+ |
| SaaS / tech | 3.8% | 11.6% |
| Crypto (paid traffic, signup) | 3-8% | 10%+ |
| Crypto (lead gen / waitlist) | 8-15% | 18%+ |
| Top quartile cross-industry | — | 11.45%+ |

Fuente: [Unbounce Conversion Benchmark 2024](https://unbounce.com/conversion-benchmark-report/) — 41K+ landing pages, 57M+ conversions.

## Hero Video — Tooling Guide

| Tipo | Cuando usar | Tooling 2026 |
|------|-------------|--------------|
| Loop de juego real | Default | Captura WebM/MP4 del producto |
| Video AI generado | Concept reels, hero stylized | **Veo 3.1** (audio nativo, 4K 60fps) |
| GIF/Lottie | Animaciones cortas, decorativas | Lottie para UI motion |

Sora (OpenAI) se apago el 2026-04-26 — API hasta 2026-09-24. Para video AI usar Veo 3.1.