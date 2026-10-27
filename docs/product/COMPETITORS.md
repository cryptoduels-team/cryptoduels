# Competidores y oportunidades

> **Clase: F (ficha técnica)** · Versión **1.0** · **Snapshot de mercado: 2026-03** · 2026-10-26
>
> Este documento es un registro histórico; re-verificar las fuentes externas antes de usarlo como datos vivos para decisiones estratégicas.
>
> **Clase F, no norma:** es una foto del mercado en una fecha. Las afirmaciones sobre
> CryptDuels que contiene se verificaron en 2026-09-16; los datos de mercado son de 2026-03. La
> clasificación está definida en [`docs/README.md`](../README.md).

**Nota**: Datos de mercado al 2026-03-27. Volumenes, fees y modelos pueden haber
cambiado desde la ultima revision. Verificar fuentes antes de decisiones estrategicas.

## Competidores directos

### Rollspace (Blast/Base/BNB)
- **Modelo**: P2P real
- **Juegos**: Coin Flip, YOLO (pot comunitario), Dice, Crash
- **Fee**: 2% (1% tesoreria + 1% loteria)
- **Randomness**: On-chain (smart contracts)
- **Diferenciador**: Fee agresivamente bajo, UX "connect and play"
- **Debilidad**: Sin USDC (ETH volatil), cadenas no gaming-focused

### Degen Coin Flip (Solana)
- **Modelo**: Casa (no P2P)
- **Juegos**: Coin Flip, Crash, Towers, Spin
- **Fee**: 3.5% house edge (payout 1.9x)
- **Randomness**: Chainlink VRF
- **Diferenciador**: NFT profit-sharing, operando desde 2021
- **Debilidad**: No es P2P, solo SOL, fee alto

### Token Yugijo / Bella Protocol (Optimism)
- **Modelo**: Casa
- **Juegos**: Solo Coin Flip
- **Randomness**: ARPA Randcast VRF
- **Diferenciador**: Gasless (EIP-712), USDC nativo, AI companion
- **Debilidad**: Solo 1 juego, token -99.4%

### Cambria Duel Arena (Ronin)
- **Modelo**: P2P skill-based
- **Juegos**: Combate RPG (no instant games)
- **Fee**: 4% (2.5% jackpot + 1% rakeback + 0.5% tesoreria)
- **Volumen**: +$30M USD, 4,500 jugadores concurrentes en peak
- **Diferenciador**: Unico P2P wagering en Ronin, sistema de rakeback + jackpot progresivo
- **Debilidad**: Barrera de entrada alta (mecanicas RPG), sin USDC

## Competidores indirectos (crypto casinos)

| Plataforma | Modelo | Fee/Edge | USDC | Calidad |
|-----------|--------|----------|------|---------|
| Stake.com | Casa | 1% | Si | Top tier |
| DuelBits | Casa | Variable | Si | Buena |
| BC.Game | Casa | 1% | Si | Buena |
| Rollbit | Casa + hibrido | Variable | Si | Innovadora |

**Diferencia fundamental**: Todos son casinos (jugador vs casa). CryptoDuels es facilitador P2P (jugador vs jugador).

## Posicionamiento de CryptoDuels

**Combinacion unica**: Ronin + USDC + P2P puro + VRF on-chain. Ningun competidor tiene las 4.

| Factor | CryptoDuels | Competidores |
|--------|------------|--------------|
| Cadena | Ronin (gaming-native) | Solana, Blast, Ethereum |
| Moneda | USDC (estable) | ETH, SOL, BNB (volatiles) |
| Modelo | P2P facilitador | Mayoria casa |
| Randomness | VRF on-chain nativo | VRF o provably fair off-chain |
| Barrera entrada | 3 segundos | Variable (Cambria: alta) |

## Ideas de competidores (evaluar post-MVP)

### Jackpot progresivo (inspirado en Cambria Excalibur)
Parte del fee (0.5%) alimenta un pot comunitario sortea periodicamente. Driver principal de engagement en Cambria.

### YOLO mode (inspirado en Rollspace)
N jugadores (3-10) depositan, uno gana todo. Mas viral que 1v1. Cada jugador = 1 ticket, VRF elige ganador.

### NFT profit-sharing (inspirado en Degen Coin Flip)
NFTs cuyos holders reciben % de fees. Yield real (basado en volumen) mantiene floor price estable.

### Rakeback por volumen (inspirado en Cambria)
Devolver parte del fee proporcional al volumen. Retiene whales. Implementable como credito de balance interno.

### Gasless gameplay (inspirado en Token Yugijo)
EIP-712 en vez de transacciones por accion. CryptoDuels ya planea esto con deposito+operator.

## Analisis regulatorio

- Coin Flip/Dice/Higher-Lower son **azar puro** — clasificados como gambling
- El modelo P2P facilitador es legalmente mejor que casino (analogo a poker con rake)
- **Nevada ya demando a Polymarket** (Jan 2026) por operar sin licencia gaming
- Mitigaciones: geo-fencing, KYC opcional, priorizar juegos skill-based
- Los juegos skill-based (Ajedrez y Pong implementados) mejoran posicion legal

## Ingenieria inversa — Patrones de implementacion (2026-03-27)

Analisis etico de las webs publicas de Rollspace, Degen Coin Flip y Cambria.

### Rollspace — Mejores patrones
- **Resultado instantaneo sin matchmaking**: Contrato resuelve directo, elimina cold-start.
- **Historial en tiempo real**: "Recent Flip Stats" via WebSocket. Sensacion de actividad.
- **Input libre + i18n + audio toggle**: UX sin friccion. Debilidad: estetica meme, sin USDC.

### Degen Coin Flip — Mejores patrones
- **LAST FLIPS ticker + fairness bar + streaks**: Transparencia + gamificacion + FOMO.
- **Compliance visible**: Licencia Anjouan, KYC, Responsible Gaming en footer.
- **Eventos tematicos**: Retencion via eventos temporales. Debilidad: no P2P, 3.5% edge, solo SOL.

### Cambria — Mejores patrones
- **Prueba social masiva + "risk-to-earn" framing**: 360K registered, posicion regulatoria inteligente.
- **Seasons + leaderboard**: Urgencia y retencion. Debilidad: barrera alta (RPG), sin USDC.

### Mejores practicas que CryptoDuels debe implementar

| Practica | Fuente | Fase |
|----------|--------|------|
| Feed de actividad en vivo | Rollspace, DCF | MVP |
| Fairness stats visibles (%) | DCF | MVP |
| Audio feedback (flip, win, lose) | Rollspace | MVP |
| Streaks/rachas en lobby | DCF | Post-MVP |
| Eventos temporales/seasons | DCF, Cambria | Post-MVP |
| i18n (espanol + ingles) | Rollspace | Post-MVP |
| Compliance visible (responsible gaming) | DCF | Pre-mainnet |
| Prueba social en hero | Cambria | Landing |

## Riesgos de mercado

1. **Cold-start matchmaking**: P2P necesita 2 jugadores simultaneos. Mitiga con bots transparentes + pocos tiers
2. **Cambria se expande**: Si anaden instant games, tienen la distribucion en Ronin
3. **Regulacion**: Endurimiento global de crypto gambling
4. **Smart contract risk**: Un hack destruye reputacion permanentemente
