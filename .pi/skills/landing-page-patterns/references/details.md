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

MAL: Animated GIF para motion de UI
BIEN: <video autoplay muted loop playsinline> o Lottie — video comprimido es mucho mas ligero (WIG 2026-08-18)

MAL: Motion autoplay >5s junto a otro contenido sin controles
BIEN: Boton pause/stop/hide accesible por teclado (WCAG 2.2.2)

MAL: Loop decorativo que sigue corriendo con prefers-reduced-motion
BIEN: Parar el loop (video y auto-spin GSAP) bajo prefers-reduced-motion

MAL: Carrusel swipe-only entre juegos
BIEN: Swipe + botones tap/click + operacion por teclado (WCAG 2.2 Dragging Movements)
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
| Lottie | Animaciones cortas de UI | Lottie para UI motion |
| Animated GIF | NUNCA (anti-pattern 2026-08) | Reemplazar por video — [web.dev](https://web.dev/articles/replace-gifs-with-videos) |

Sora (OpenAI) se apago el 2026-04-26 — API hasta 2026-09-24. Para video AI usar Veo 3.1.

Reglas de autoplay/media (WIG [commit 51af38a](https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0), 2026-08-18): autoplay solo para loops muteados no-esenciales; motion autoplay >5s junto a otro contenido exige controles pause/stop/hide ([WCAG 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)); loops decorativos se detienen bajo `prefers-reduced-motion`; media tiene captions/transcripciones/descripciones y controles keyboard-operable; media decorativa va oculta a tecnologias de apoyo. Safari: para loops cortos no-esenciales, source MP4 H.264 dentro de `<picture>` gateado por `prefers-reduced-motion` con still fallback ([Apple](https://developer.apple.com/documentation/webkit/delivering-video-content-for-safari#Use-MP4-Video-Instead-of-Animated-GIFs)).