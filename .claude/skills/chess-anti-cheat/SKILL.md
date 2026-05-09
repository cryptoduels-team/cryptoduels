---
name: chess-anti-cheat
description: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management
triggers: chess, anti-cheat, cheating, engine detection, Stockfish, ACPL, timing analysis, fair play, centipawn loss, engine correlation
scope: backend
auto_invoke:
  - "Use when relevant: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management"
---

> Verificado: 2026-05-02. chess.js 1.4 + react-chessboard 5.10 vigentes. Stockfish 18 (ene 2026, SFNNv10, +46 Elo vs SF17). Patrones anti-cheat evergreen + deltas 2026 (Sᵢ metric, Maia-2, hybrid frameworks).

# Chess Anti-Cheat — CryptoDuels

## Threat Model

### Engine Assistance (Threat #1)
- Stockfish WASM in browser web worker — VERY HIGH feasibility
- Browser extensions analyzing positions — VERY HIGH feasibility
- Second device with engine — HIGH, UNDETECTABLE by tech
- WS interception replacing moves — MEDIUM-HIGH
- Bot automation — MEDIUM

### Timing Manipulation
- Clock tampering — LOW (server authoritative)
- Artificial latency — LOW (RTT baseline detection)

### Collusion
- Two wallets same player (wash trading) — MEDIUM
- Screen sharing with coach — MEDIUM, undetectable

## Detection Metrics

### ACPL (Average Centipawn Loss)
- Measures average loss per move vs Stockfish optimal
- 0.98 correlation with Elo rating
- ACPL < 15 sustained = suspicious
- STDCPL (variance) near zero = engine signature

### Engine Move Correlation (EMC)
- Top-1 match > 90% sustained = almost impossible for human
- Top-3 match > 95% sustained = highly suspicious
- Weight more in complex positions (many legal moves)

### Timing Signatures
- Coefficient of Variation (CV) of move times
- CV < 0.15 with > 15 moves in varied positions = flag
- Humans: CV between 0.3 and 1.5
- Correlation between position complexity and think time

## Implementation Phases

### Phase 1 — MVP (catches ~70% obvious cheaters)
1. Server authoritative (chess.js) — DONE
2. Server-side clock — DONE
3. CSP: worker-src 'self', script-src 'self' with nonce
4. Move timing CV check post-game
5. Replay hash on-chain — DESIGNED
6. WS rate limiting for chess moves

### Phase 2 — Post-launch (catches ~85%)
7. Stockfish post-game analysis (depth 18, ACPL/STDCPL/EMC)
8. Multi-game flagging (Redis score per wallet)
9. Rating system (Elo/Glicko) — performance vs rating check
10. Anti-collusion (repeated wallet pairs)
11. Appeal process

### Phase 3 — Scale (catches ~95%)
12. Client-side telemetry (mouse events, tab visibility)
13. Complexity-weighted timing correlation
14. ML classifier (random forest on features)

## False Positive Management (CRITICAL with real money)

### Principles
- NEVER auto-ban from single game — always multi-game
- High z-score threshold (FIDE uses 4.5 = 1 in 300,000)
- Escalating sanctions: flag → restrict → suspend → ban
- Deposited funds NEVER confiscated. withdraw() always available
- Replay available to sanctioned player. Transparency.
- Appeal process from day 1

### Sanction Levels
| Score | Action | Funds |
|-------|--------|-------|
| 10-15 | Increased monitoring | Intact |
| 15-20 | Low tiers only | Intact, can withdraw |
| >20 | Cannot play chess | Intact, can withdraw |
| Confirmed | Cannot play anything | **Always can withdraw** |

## Anti-patterns
- NEVER confiscate funds based on anti-cheat flags
- NEVER ban based on single game performance
- NEVER trust client-side timestamps for clock
- NEVER trust client-side anti-cheat (CSP is defense-in-depth, not solution)
- NEVER shadowban with real money at stake

## Code Patterns

### Timing Analysis (Worker)
```typescript
interface MoveRecord {
  fen: string;
  move: string;
  serverTimestamp: number;
  legalMoveCount: number;
}

function timingCV(moves: MoveRecord[]): number {
  const times = moves.slice(1).map((m, i) => m.serverTimestamp - moves[i].serverTimestamp);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const std = Math.sqrt(times.reduce((a, t) => a + (t - mean) ** 2, 0) / times.length);
  return std / mean;
}
// CV < 0.15 = suspicious
```

### Multi-game Score (Redis)
```
Key: anticheat:score:{walletAddress}
Suspicious game: +3 points
Normal game: -0.5 points
Score > 10: FLAG
Score > 20: AUTO-RESTRICT
Decay: multiply by 0.95 per day without games
```

---

## Deltas 2026 (refresh mensual — verificado 2026-05-02)

### Stockfish 18 — engine de referencia para post-game analysis

Stockfish 18 (release 31-ene-2026) reemplaza a 17.1 como referencia. Cambios relevantes para anti-cheat:

- **SFNNv10 architecture** con `Threat Inputs` — la red ahora "ve" qué piezas están amenazadas como input nativo. Evaluaciones más precisas en posiciones tácticas → ACPL menos ruidoso en complicaciones.
- **Correction History** — la búsqueda ajusta evaluaciones dinámicamente con patrones aprendidos durante el search. Detecta mejor stalemates y fortalezas → menos falsos positivos en finales tablistas.
- **+46 Elo vs SF17** en CCRL 40/15. Si tu baseline ACPL fue calibrado contra SF17, recalibrar thresholds (un humano de 1800 que sacaba ACPL ~40 contra SF17 sacará ~50–55 contra SF18).
- **Shared Memory** en builds nativos: varios procesos comparten pesos NN — útil si corres N workers de análisis batch.

**Implicación para CryptoDuels**: cuando implementes Phase 2 (Stockfish post-game), congela versión + nnue weights con hash en config. Documenta `engineVersion` en `anticheat:report:{duelId}` para auditabilidad. Recalibrar thresholds si actualizas mayor.

### Stockfish.js / WASM 18 — pinning del cliente NO confiable

`stockfish.js` (chess.com fork) ya está en SF18 con 5 flavors:

| Flavor | Tamaño | Threads | Uso recomendado |
|--------|--------|---------|-----------------|
| Multi-thread full | ~100MB | sí | Solo backend (worker Node) o análisis profundo |
| Multi-thread lite | ~7MB | sí | NUNCA en cliente CryptoDuels (facilita cheat) |
| Single-thread full | grande | no | Backend si no quieres lidiar con COOP/COEP |
| Single-thread lite | ~7MB | no | NUNCA en cliente |

**Reglas para CryptoDuels (CRÍTICO)**:
- El servidor (`apps/worker/`) corre Stockfish nativo (no WASM) — más rápido, menor superficie.
- El cliente (`apps/web/`) NUNCA debe cargar Stockfish — si está disponible, asume que el adversario lo usa.
- **CSP debe BLOQUEAR `SharedArrayBuffer`** vía cabeceras: NO emitir `Cross-Origin-Opener-Policy: same-origin` ni `Cross-Origin-Embedder-Policy: require-corp` salvo en rutas que no sean del juego. Sin esos headers, multi-thread WASM no funciona en navegadores modernos → cheating con SF WASM full queda crippled (single-thread es ~3× más lento).
- Detección activa: `worker-src 'self'`, `script-src 'self' 'nonce-{nonce}'` ya cubierto en Phase 1; añadir `wasm-unsafe-eval` solo si tu propio bundle lo necesita.

### Speed-Adjusted Centipawn (Sᵢ) — métrica 2026

Investigación 2026 (Missouri S&T) propone una métrica que **integra centipawn loss + latencia + densidad de buenas alternativas**:

```
Sᵢ = f(CPL_i, latency_i, alternatives_quality_i)
```

Idea: una jugada con CPL=0 NO es sospechosa si hay 3 movimientos casi equivalentes (engine elige por desempate). Pero CPL=0 con 1 solo "best move" no obvio + latencia consistente = banderón. Calibrar por `(rating bin, time control)` separado — los Sᵢ esperados varían entre blitz y rapid.

**Implicación para CryptoDuels**: cuando se construya el clasificador (Phase 3), Sᵢ debe ser feature de primer nivel — más robusta que ACPL crudo, especialmente para tiers altos (USDC alto = adversario sofisticado).

### Maia / Maia-2 — modelar lo "humano", no lo óptimo

Maia (CSSLab Toronto, KDD 2020) y **Maia-2** (NeurIPS 2024) son redes neuronales entrenadas para predecir el movimiento humano por rating bin (600–2600 Lichess). NO buscan el mejor movimiento — buscan el movimiento que jugaría un humano de rating X.

Aplicación a anti-cheat: **una jugada baja en CPL y baja en humanness probability = doblemente sospechosa**.

```
suspicion = α · (1 - normalized(CPL))
         + β · (1 - maia_probability)
         + γ · timing_anomaly(Sᵢ)
```

Hybrid framework 2026 (MDPI Proof-of-Concept) usa Stockfish + Maia + un indicador de "Curvature-Based Stability (ΔS)" en CNN classifier — 1000 games dataset, alta accuracy.

**Implicación para CryptoDuels**: Phase 3 ML classifier debe ser **multi-engine** — no solo Stockfish. Maia añade dimensión ortogonal (anti-humanness) que centipawn loss no captura.

### Lichess Irwin/Kaladin — estado real 2026

- **Irwin** (Python) → "looks for play characteristic of engines". Sin desarrollo activo en 6 años, sigue en producción.
- **Kaladin** (Keras/TF, CNN) → "looks for play uncharacteristic of the player". NO requiere correr engine, escala mejor. Procesa insights data del jugador.
- Apelaciones en Lichess → siempre revisadas por humanos, nunca auto.

**Lección**: dos clasificadores ortogonales (engine-like + uncharacteristic-for-player) > un solo modelo grande. Para CryptoDuels: cuando llegue Phase 3, separar en dos modelos especializados.

### Chess.com — números de referencia para calibrar políticas

- **2,500 cuentas/día** baneadas, **136k+/mes**, analiza **10M+ games/día**.
- **99.99% certainty bar** antes de ban automático. Basado en >100 features.
- **0.2% appeal grant rate** (28k revisadas / 314k closures por trimestre).
- Algoritmos vetted por estadístico de Harvard. Sin transparency report público.
- **Proctor** — próximo lockdown browser para torneos con prize money.

**Implicación para CryptoDuels (USDC en juego)**:
- 99.99% es referencia mínima — con dinero real, aspirar a 99.999% (FIDE z>4.5 = 1/300k).
- Mantener `appealGrantRate` como SLI — si <1%, posiblemente bar de detección está mal calibrado y se está baneando humanos legítimos.
- Estudiar Proctor cuando salga (chess es post-MVP, hay tiempo): para tiers altos podría ser opt-in (jugador acepta proctoring a cambio de prize pool mayor o verificación).

### Stylometric analysis — fingerprints de jugador

Adaptación de stylometry de NLP a chess: cada jugador tiene "estilo" (preferencias de apertura, gusto por sacrificios, manejo del tiempo en tipos de posición). Anti-cheat per-player compara la game actual contra el baseline histórico del jugador → detecta `playerXProbability(this_game | history)`.

**Implicación para CryptoDuels**: requiere histórico (≥30 games por jugador). Útil cuando un cuenta legítima de pronto "mejora" sospechosamente. Phase 3 después de tener masa crítica de games.

### Resumen de upgrades por phase (additive)

| Phase | Upgrade 2026 | Esfuerzo |
|-------|--------------|----------|
| 1 (MVP) | CSP sin COOP/COEP en rutas de juego (block SAB) | Bajo — 2h |
| 2 (Post-launch) | Stockfish 18 + recalibrar thresholds vs SF17 | Medio — recalibración con dataset propio |
| 2 (Post-launch) | Sᵢ metric en lugar de ACPL crudo | Medio — implementar fórmula + calibrar por tier |
| 3 (Scale) | Maia-2 como segundo motor (multi-engine) | Alto — infra de inference + dataset |
| 3 (Scale) | Modelo Kaladin-like per-player | Alto — requiere baseline histórico |
| Política | Track `appealGrantRate` como SLI | Bajo — métrica en dashboard |
| Política | Engine version pinning + hash en `anticheat:report` | Bajo — campo en Redis |

### Anti-patterns nuevos (2026)

- NEVER habilitar `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp` en rutas del juego — habilita SharedArrayBuffer → habilita Stockfish WASM multi-thread del lado cliente.
- NEVER usar solo Stockfish para clasificar en Phase 3 — combinar con Maia (humanness) y Sᵢ (timing-aware).
- NEVER recalibrar thresholds al actualizar versión de Stockfish sin re-medir baseline humano (un nuevo SF más fuerte hace que TODOS los humanos parezcan más "lossy").
- NEVER asumir que el clasificador genérico funciona para tu población — Lichess/Chess.com calibran por rating bin, tú debes calibrar por tier USDC.

### Fuentes 2026

- Stockfish 18 release notes: https://stockfishchess.org/blog/2026/stockfish-18/
- stockfish.js (SF18 WASM, chess.com): https://github.com/nmrugg/stockfish.js
- Lichess stockfish.wasm + COOP/COEP: https://github.com/lichess-org/stockfish.wasm
- Speed-Adjusted Centipawn (Missouri S&T 2026): https://scholarsmine.mst.edu/src/2026/undergraduate_poster_session/20/
- Maia Chess + Maia-2 (CSSLab): https://www.maiachess.com/
- Hybrid Stockfish+Maia framework (MDPI 2026): https://www.mdpi.com/2571-5577/9/1/11
- Lichess Kaladin: https://github.com/lichess-org/kaladin
- Chess.com Fair Play system: https://www.chess.com/cheating
