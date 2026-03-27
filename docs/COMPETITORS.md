# Competidores y oportunidades

Estudio de mercado realizado 2026-03-27. Fuentes: 25+ sitios web, repos, documentacion publica.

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
Parte del fee (ej: 0.5%) alimenta un pot comunitario que se sortea periodicamente.
Genera retencion y expectativa. Cambria reporta que su jackpot Excalibur es uno de
los mayores drivers de engagement.

### YOLO mode (inspirado en Rollspace)
Pot comunitario donde N jugadores (3-10) depositan la misma cantidad y uno gana todo.
Mas viral que 1v1 (comparten en redes). Mecanica simple: cada jugador = 1 ticket,
VRF elige el ganador. Fee sobre el pot total.

### NFT profit-sharing (inspirado en Degen Coin Flip)
Coleccion de NFTs cuyos holders reciben porcentaje de las fees de la plataforma.
Incentiva retencion a largo plazo sin crear un token especulativo. DCF reporta que
sus NFTs tienen floor price estable porque el yield es real (basado en volumen).

### Rakeback por volumen (inspirado en Cambria)
Devolver parte del fee como recompensa proporcional al volumen del jugador.
Retiene a los jugadores de alto volumen (whales). Implementable como credito
de balance interno, no como token.

### Gasless gameplay (inspirado en Token Yugijo)
Firmas EIP-712 en vez de transacciones on-chain para cada accion. CryptoDuels
ya planea esto con el modelo deposito+operator (el jugador deposita una vez,
juega N duelos sin firmar, el operator envia las TX).

## Analisis regulatorio

- Coin Flip/Dice/Higher-Lower son **azar puro** — clasificados como gambling
- El modelo P2P facilitador es legalmente mejor que casino (analogo a poker con rake)
- **Nevada ya demando a Polymarket** (Jan 2026) por operar sin licencia gaming
- Mitigaciones: geo-fencing, KYC opcional, priorizar juegos skill-based
- Los juegos skill-based (RPS commit-reveal, Pong, Ajedrez) mejoran posicion legal

## Ingenieria inversa — Patrones de implementacion (2026-03-27)

Analisis etico de las webs publicas de Rollspace, Degen Coin Flip y Cambria.

### Rollspace — Mejores patrones

- **Resultado instantaneo sin matchmaking**: No espera oponente. Contrato resuelve directo. Elimina cold-start.
- **Historial en tiempo real**: Tabla "Recent Flip Stats" via WebSocket. Crea sensacion de actividad.
- **Input de cantidad libre**: Sin tiers fijos. Botones 1/2 y 2x para ajuste rapido.
- **i18n automatico**: Detecta idioma del navegador.
- **Audio toggle visible**: Sonido on/off en esquina. Los juegos necesitan feedback sonoro.
- **Debilidad**: Sin USDC, estetica meme (Pepe), multiplicadores variables sugieren pool model no P2P puro.

### Degen Coin Flip — Mejores patrones

- **LAST FLIPS ticker**: Barra superior con resultados H/T en tiempo real. Accion constante.
- **Fairness bar**: HEADS 50% / TAILS 50% historico visible. Transparencia verificable.
- **Streak display**: "Doubled 7 times" en recent plays. Gamificacion + FOMO.
- **Compliance visible**: Licencia Anjouan Gaming Board, links KYC y Responsible Gaming en footer.
- **Eventos tematicos**: "$125K Spirit Gate Breach" — retencion via eventos temporales.
- **Debilidad**: No es P2P (casa), 3.5% edge, solo SOL, estetica degen no premium.

### Cambria — Mejores patrones

- **Prueba social masiva**: "360K registered" en hero. Numero concreto genera confianza.
- **"Risk-to-earn"**: Framing inteligente que evita "gambling". Mejor posicion regulatoria.
- **Produccion visual alta**: Pixel art profesional, animaciones en hero. Se siente como juego real.
- **Seasons**: Eventos temporales con leaderboard + premios. Genera urgencia y retencion.
- **Debilidad**: Barrera de entrada alta (RPG), sin USDC, sin juegos instantaneos.

### Mejores practicas que CryptoDuels debe implementar

| Practica | Fuente | Prioridad | Fase |
|----------|--------|-----------|------|
| Feed de actividad en vivo (jugadas recientes) | Rollspace, DCF | Alta | MVP |
| Fairness stats visibles (% Cara/Cruz historico) | DCF | Alta | MVP |
| Audio feedback (flip, win, lose) | Rollspace | Alta | MVP |
| Streaks/rachas en lobby | DCF | Media | Post-MVP |
| Eventos temporales/seasons | DCF, Cambria | Media | Post-MVP |
| i18n (espanol + ingles) | Rollspace | Media | Post-MVP |
| Compliance visible (responsible gaming) | DCF | Media | Pre-mainnet |
| Prueba social en hero (duelos jugados, volumen) | Cambria | Baja | Landing page |

## Riesgos de mercado

1. **Cold-start matchmaking**: P2P necesita 2 jugadores simultaneos. Mitiga con bots transparentes + pocos tiers
2. **Cambria se expande**: Si anaden instant games, tienen la distribucion en Ronin
3. **Regulacion**: Endurimiento global de crypto gambling
4. **Smart contract risk**: Un hack destruye reputacion permanentemente
