---
name: chess-anti-cheat
description: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management
triggers: chess, anti-cheat, cheating, engine detection, Stockfish, ACPL, timing analysis, fair play, centipawn loss, engine correlation
scope: backend
auto_invoke:
  - "Use when relevant: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management"
---

> Verificado: 2026-05-30. chess.js 1.4.0 vigente. Stockfish 18 sigue siendo el latest estable (2026-01-31; SF19 no lanzado — confirmado contra stockfishchess.org y GitHub releases). Maia4All "20 partidas" confirmado en paper (arxiv 2605.11893). Chess.com "99.99% certainty": no figura en chess.com/cheating — marcado heurístico. "0.98 correlación ACPL/Elo": sin fuente primaria rastreable — marcado heurístico. Código chess en worker existente (apps/worker/src/chess/): solo game logic, sin anti-cheat implementado (esperado: POST-MVP).

# Chess Anti-Cheat — CryptoDuels

> **STATUS: POST-MVP** — Chess no está en el MVP. Esta skill documenta el roadmap de detección para cuando el modo chess sea implementado. No construir nada de esto hasta confirmar la fase.

---

## Dependencias de librería (board representation)

### chess.js 1.4.0 — USAR ESTA
- GitHub: `jhlywa/chess.js` — TypeScript nativo, 189 dependentes npm, mantenido activamente.
- Move generation, validation, FEN/PGN parsing, check/checkmate/stalemate detection.
- Import: `import { Chess } from 'chess.js'`
- **chess.ts (`@lubert/chess.ts`)**: ABANDONADO — última publicación hace 5 años, solo 2 dependentes. No usar.

#### APIs clave en 1.x (relevantes para validación server-side)
- `chess.move(san)` — **lanza excepción** si el movimiento es inválido (ya no devuelve `null`). Usar try/catch en el handler WS.
- `chess.attackers(square, color)` — devuelve squares que atacan una casilla. Útil para detectar tactics injections.
- `chess.isAttacked(square, color)` — booleano; más liviano que `attackers()`.
- `chess.getCastlingRights(color)` → `{ k: boolean, q: boolean }` — para auditar estado de enroque en FEN.
- `Move.before` / `Move.after` — FEN antes y después del movimiento. Facilita el logging estructurado por movimiento.
- `Move.isCapture()` / `Move.isEnPassant()` — reemplazan el campo `flags` (DEPRECATED). **No usar `flags`** en código nuevo.
- Parser permisivo (default) acepta `Nf3`, `g1f3`, `g1-f3`, `Ng1f3`. Parser estricto: solo SAN puro. En el worker, usar **estricto** para forzar formato canónico.

### Stockfish 18 (SFNNv10, ene 2026) — engine de análisis post-game
- +46 Elo vs SF17 en CCRL 40/15. SFNNv10 con `Threat Inputs` → evaluaciones más precisas en tácticas.
- `Correction History` → ajuste dinámico durante search, menos falsos positivos en finales tablistas.
- **Shared Memory**: varios procesos comparten pesos NN — útil para workers de análisis batch.
- **IMPORTANTE**: si migrás de SF17 a SF18, recalibrar thresholds. Un humano de 1800 Elo que sacaba ACPL ~40 contra SF17 sacará ~50-55 contra SF18. **No actualizar versión sin remedir baseline humano.**
- Worker Node.js: correr Stockfish nativo via `child_process` (más rápido que WASM, menor superficie).

---

## Threat Model

### Engine Assistance (Threat #1)
- Stockfish WASM en browser web worker — MUY ALTO, factible
- Browser extensions analizando posiciones — MUY ALTO, factible
- Segundo dispositivo con engine — ALTO, indetectable por software
- WS interception reemplazando jugadas — MEDIO-ALTO
- Bot automation — MEDIO

### Timing Manipulation
- Clock tampering — BAJO (servidor autoritativo)
- Latencia artificial — BAJO (detección por RTT baseline)

### Collusion
- Dos wallets mismo jugador (wash trading) — MEDIO
- Screen sharing con coach — MEDIO, indetectable

---

## Detection Metrics

### ACPL / STDCPL (Average Centipawn Loss)
- Mide pérdida promedio por jugada vs Stockfish óptimo.
- Alta correlación con Elo rating (figura frecuentemente en literatura; el coeficiente exacto ~0.98 citado en otros refreshes no tiene fuente primaria trazada — tratar como estimado heurístico hasta confirmar paper).
- STDCPL (varianza) cerca de cero = firma de engine.

### CPL Thresholds por Rating Bracket

| Rating Elo | ACPL esperado humano | ACPL sospechoso | ACPL casi imposible |
|------------|---------------------|-----------------|---------------------|
| <1200 | 80-120 | <25 | <10 |
| 1200-1600 | 50-80 | <20 | <8 |
| 1600-2000 | 30-50 | <15 | <6 |
| 2000-2400 | 15-30 | <10 | <4 |
| >2400 (GM) | 10-20 | <6 | <3 |

> Referencia (estimado heurístico, sin fuente primaria verificada en esta skill): Niemann ~25.6, Carlsen/Nepo ~16.9 en partidas de alto nivel. Calibrar thresholds con dataset propio una vez haya masa crítica de duelos CryptoDuels.

### Engine Move Correlation (EMC)
- Top-1 match >90% sostenido = casi imposible para humano.
- Top-3 match >95% sostenido = altamente sospechoso.
- Ponderar más en posiciones complejas (muchos movimientos legales disponibles).
- Ponderar menos en aperturas teóricas (línea de libro no implica engine).

### Timing Signatures (server-side only)
- Coefficient of Variation (CV) de tiempos de movimiento.
- CV <0.15 con >15 movimientos en posiciones variadas = bandera.
- Humanos: CV entre 0.3 y 1.5.
- Correlación entre complejidad de posición y tiempo de pensamiento.

### Speed-Adjusted Centipawn — Sᵢ metric (2026, Missouri S&T)
```
Sᵢ = f(CPL_i, latency_i, alternatives_quality_i)
```
- CPL=0 NO es sospechoso si hay 3 movimientos casi equivalentes (engine elige por desempate).
- CPL=0 con 1 solo "best move" no obvio + latencia consistente = bandera fuerte.
- Calibrar por `(rating bin, time control)` separado — Sᵢ varía entre blitz y rapid.
- Para Phase 3 ML: usar Sᵢ como feature de primer nivel, más robusto que ACPL crudo.

---

## Client-Side Detection — Limitaciones Críticas

> **NUNCA confiar en detección client-side como mecanismo de seguridad.**

### Qué se puede intentar (defensa en profundidad, no solución)
- CSP: `worker-src 'self'`, `script-src 'self' 'nonce-{nonce}'`
- Tab visibility / focus-blur events para detectar cambio de ventana.
- Clipboard events para detectar copy-paste de FEN.
- DevTools detection via `console` timing tricks.

### Por qué NO es confiable
- **Focus/blur events son falsificables**: cualquier extensión puede simular `focus` sin que el usuario cambie de ventana.
- **DevTools detection**: bloqueado por extensiones, unreliable cross-browser.
- **Clipboard**: el jugador puede usar un dispositivo externo, no el portapapeles.
- **Tab visibility**: segundo monitor evita detection trivialmente.
- **Conclusión**: client-side detection agrega fricción al cheater casual, pero no detiene al sofisticado. La detección real es **siempre server-side y post-game**.

### CSP anti-WASM (sí funciona, implementar)
- **NUNCA emitir** `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp` en rutas del juego.
- Sin esos headers, `SharedArrayBuffer` no está disponible → Stockfish WASM multi-thread **no funciona** en navegadores modernos → el cheater queda limitado a single-thread (~3× más lento).
- Detección activa queda como segunda capa, no primera.

---

## False Positive Management — CRÍTICO con dinero real

> **NUNCA auto-ban.** En CryptoDuels hay USDC en juego. Un falso positivo significa banear a un usuario legítimo y potencialmente retener sus fondos. El costo es doble: pérdida de usuario + riesgo legal.

### Principios fundamentales
- **NEVER auto-ban desde una sola partida** — siempre multi-game correlation.
- Threshold z-score alto: FIDE usa z>4.5 (1 en 300,000). Chess.com menciona en reportes informales ~99.99% certainty, pero no figura en su documentación oficial (chess.com/cheating verificado 2026-05-30) — tratar como estimado. Con dinero real: aspirar al mayor threshold posible.
- Escalado de sanciones: monitoreo → restricción → suspensión → ban.
- **Los fondos NUNCA se confiscan por flags de anti-cheat.** `withdraw()` siempre disponible.
- Replay disponible para el jugador sancionado. Transparencia obligatoria.
- Appeal process desde el primer día.
- Track `appealGrantRate` como SLI: si <1%, posiblemente el bar de detección está mal calibrado.

### Niveles de sanción

| Score acumulado | Acción | Estado de fondos |
|----------------|--------|-----------------|
| 10-15 | Monitoreo aumentado | Intactos |
| 15-20 | Solo tiers bajos (duelos pequeños) | Intactos, puede retirar |
| >20 | No puede jugar chess | Intactos, puede retirar |
| Confirmado (revisión humana) | No puede jugar nada | **SIEMPRE puede retirar** |

### Proceso de revisión humana (mandatorio antes de ban confirmado)
1. Flag automático por score acumulado.
2. **Ops review**: un humano revisa el historial de partidas.
3. Análisis con Stockfish a depth 18+ de las partidas flaggeadas.
4. Solo después de revisión humana → ban confirmado.
5. Notificación al jugador con replay disponible + instrucciones de appeal.

### Lección de Lichess: FP rate real
- Irwin/Kaladin: FP rate estimado **1-2%**, pero críticas formales indican que puede estar **empeorando** por defectos metodológicos (re-entrena sobre output del propio modelo → degradación de precisión).
- Irwin: sin desarrollo activo desde ~2019. Sigue operando en la infraestructura de Lichess, pero el modelo no evoluciona. Carece de acceso a datos de "blur" (cambio de pantalla), lo que limita la detección de cheaters sofisticados.
- Kaladin: CNN sobre insights data, más escalable que Irwin (no requiere correr engine).
- Lección: dos modelos ortogonales (engine-like + uncharacteristic-for-player) > un modelo monolítico. Evitar el anti-pattern de re-entrenar sobre predicciones propias.

---

## Implementation Phases (roadmap post-MVP)

### Phase 1 — MVP chess (catches estimado ~70% cheaters obvios — heurístico)
1. Servidor autoritativo con chess.js — validar todos los movimientos server-side.
2. Clock server-side — NUNCA confiar timestamps del cliente.
3. CSP: `worker-src 'self'`, sin COOP/COEP en rutas de juego (bloquea SAB).
4. Move timing CV check post-game (umbral <0.15).
5. WS rate limiting para chess moves.
6. Replay hash en cadena — para auditabilidad futura.

### Phase 2 — Post-launch (catches estimado ~85% — heurístico)
7. Stockfish 18 post-game analysis (depth 18): ACPL, STDCPL, EMC por partida.
8. Multi-game score en Redis por wallet (ver código abajo).
9. Rating system (Elo/Glicko) — performance vs rating check.
10. Anti-collusion: pares de wallets que se enfrentan repetidamente con resultados extraños.
11. Appeal process con replay accesible.
12. `engineVersion` + NNUE weights hash en `anticheat:report:{duelId}` — auditabilidad.

### Phase 3 — Scale (catches estimado ~95% — heurístico)
13. Maia-2 como segundo motor: humanness probability por movimiento.
14. Clasificador ML multi-feature (Stockfish + Maia + Sᵢ + timing).
15. Modelo per-player (Kaladin-like / Maia4All): detecta desviación del baseline histórico propio.
    - **Maia4All (2026)**: permite modelar comportamiento individual con solo **20 partidas** (vs. 5000 que requería el approach anterior). Usa embeddings por jugador sobre Maia-2.
    - Métrica de evaluación: Jensen-Shannon Distance (JSD) entre distribución del modelo y del jugador — más robusta que move accuracy sola, que penaliza varianza natural humana.
16. Stylometric analysis: patrones de apertura, gustos tácticos, gestión del tiempo por fase.
17. Curvature-Based Stability (ΔS): indicador de estabilidad de evaluación — complementario a ACPL y EMC en el clasificador CNN.

> Phase 3 requiere histórico ≥20 partidas por jugador (Maia4All baja el umbral previo de 30). Implementar solo con masa crítica de datos propios.

---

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
  const times = moves
    .slice(1)
    .map((m, i) => m.serverTimestamp - moves[i].serverTimestamp);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const std = Math.sqrt(
    times.reduce((a, t) => a + (t - mean) ** 2, 0) / times.length
  );
  return std / mean;
}
// CV < 0.15 con >15 movimientos = sospechoso
// Humanos: CV típico 0.3 - 1.5
```

### Multi-game Score (Redis)
```
Key: anticheat:score:{walletAddress}
Partida sospechosa: +3 puntos
Partida normal: -0.5 puntos
Score > 10: FLAG → monitoreo
Score > 20: AUTO-RESTRICT (solo tiers bajos) + alert a ops
Decay: × 0.95 por día sin jugar
NUNCA: score > umbral → auto-ban. Siempre → human review primero.
```

### Stockfish post-game (Node.js child_process)
```typescript
import { spawn } from 'child_process';

interface AntiCheatReport {
  duelId: string;
  walletAddress: string;
  engineVersion: 'stockfish-18';
  nnueWeightsHash: string; // sha256 del archivo .nnue
  acpl: number;
  stdcpl: number;
  emcTop1: number; // % movimientos que coinciden con top-1 engine
  emcTop3: number;
  timingCV: number;
  flagged: boolean;
  suspicionScore: number;
}

async function analyzeGame(
  pgn: string,
  depth: number = 18
): Promise<AntiCheatReport> {
  // Correr Stockfish nativo via child_process.spawn
  // Enviar FEN de cada posición, obtener top-N moves
  // Calcular ACPL, STDCPL, EMC vs jugadas reales
  // NUNCA correr Stockfish WASM en el server — usar binario nativo
  throw new Error('Not implemented yet — Phase 2');
}
```

### Hybrid suspicion score (Phase 3)
```typescript
function hybridSuspicionScore(params: {
  normalizedCPL: number;    // 0 = óptimo, 1 = muy malo
  maiaProbability: number;  // 0 = imposible para humano, 1 = típico humano
  timingAnomaly: number;    // 0 = normal, 1 = anómalo
}): number {
  const α = 0.5; // peso engine match
  const β = 0.3; // peso humanness (Maia)
  const γ = 0.2; // peso timing
  return (
    α * (1 - params.normalizedCPL) +
    β * (1 - params.maiaProbability) +
    γ * params.timingAnomaly
  );
}
// Score >0.7 = sospechoso. Score >0.9 = flag para ops.
```

---

## Anti-patterns

- **NEVER auto-ban** basado en una sola partida — FP rate es inaceptable con fondos reales.
- **NEVER confiscar fondos** basado en flags de anti-cheat.
- **NEVER shadowban** con dinero real en juego — transparencia obligatoria.
- **NEVER confiar client-side timestamps** para el clock.
- **NEVER confiar client-side anti-cheat** (focus/blur, DevTools, clipboard) como mecanismo de seguridad.
- **NEVER emitir COOP + COEP** en rutas del juego — habilita SharedArrayBuffer → Stockfish WASM multi-thread del cliente.
- **NEVER recalibrar thresholds** al actualizar versión de Stockfish sin remedir baseline humano.
- **NEVER usar solo Stockfish** para clasificar en Phase 3 — combinar con Maia (humanness) y Sᵢ (timing-aware).
- **NEVER usar chess.ts** (`@lubert/chess.ts`) — abandonado hace 5 años. Usar chess.js 1.4.0.
- **NEVER llamar `chess.move()` sin try/catch** en el worker — desde 1.x lanza excepción (ya no devuelve `null`). Un movimiento inválido sin capturar la excepción rompe el handler WS.
- **NEVER usar `Move.flags`** en código nuevo — deprecated. Usar `.isCapture()`, `.isEnPassant()`, etc.
- **Anti-pattern Lichess**: re-entrenar modelo sobre output del propio modelo → degrada precisión (FP rate empeora con el tiempo).

---

## Cross-references

- **`defi-security`**: false positives implican pérdida de fondos del protocolo (si se confiscaran) o pérdida de confianza del usuario. La misma filosofía "primero verificar, luego actuar" aplica. Cualquier acción que mueva fondos requiere evidencia irrefutable.
- **`monitoring-observability`** (Q2): emitir eventos estructurados por partida: `anticheat.game.analyzed`, `anticheat.score.updated`, `anticheat.flag.raised`, `anticheat.human.review.completed`. Métricas SLI: `appealGrantRate`, `falsePositiveRate`, `analysisLatencyP99`.
- **`game-result-verification`**: el análisis anti-cheat post-game corre después de que el resultado on-chain ya está confirmado. No bloquear settlement esperando análisis.
- **`redis-patterns`**: score de multi-game en Redis con TTL + decay — patrón ya establecido en el proyecto.

---

## Deltas acumulados (historial de refreshes)

### 2026-05-30 (refresh grupo games — deep, fence-numbers + methodology-evergreen)
- Stockfish 18: confirmado latest estable contra stockfishchess.org y GitHub releases (SF19 no lanzado). Claims técnicos SF18 (SFNNv10, Threat Inputs, Shared Memory, Correction History, +46 Elo) verificados en release notes oficial.
- Maia4All "20 partidas": confirmado en paper completo (arxiv 2605.11893) — fine-tuning del target player con ≥20 games explícito en texto.
- Chess.com "99.99% certainty": NO figura en chess.com/cheating (verificado 2026-05-30). Marcado como estimado informal, no hecho documentado.
- "0.98 correlación ACPL/Elo (>7800 GMs)": sin fuente primaria trazable en esta skill. Marcado como estimado heurístico.
- "Niemann ~25.6, Carlsen/Nepo ~16.9": números específicos sin fuente citada. Marcados como estimado heurístico.
- Porcentajes de fases (~70%/~85%/~95%): sin fuente. Marcados como heurísticos — consistente con tratamiento de cifras infladas.
- Verificación repo: apps/worker/src/chess/ tiene game logic (game-manager, resolver, clock-ticker, bot). Sin implementación de anti-cheat (timingCV, ACPL, score Redis). Esperado: POST-MVP.
- Metodología evergreen (tabla CPL, CV thresholds, EMC, híbrido suspicion): preservada sin cambios.

### 2026-05-22 (refresh trimestral — deep, sin Context7)
- chess.js 1.4.0 confirmado vigente. Documentadas APIs de 1.x críticas para el worker: `move()` lanza excepción, `attackers()`, `isAttacked()`, `getCastlingRights()`, `Move.before`/`after`, `.isCapture()`/`.isEnPassant()` (deprecan `flags`). Parser estricto recomendado en server.
- Stockfish 19: no lanzado. SF18 sigue siendo el latest.
- Maia4All (2026): baseline individual con solo 20 partidas. Umbral de Phase 3 bajado de ≥30 a ≥20 partidas.
- JSD (Jensen-Shannon Distance): nueva métrica de evaluación per-player — más robusta que move accuracy sola.
- Curvature-Based Stability (ΔS): nuevo indicador en frameworks híbridos CNN 2026. Añadido en Phase 3.
- Irwin: aclarado que sigue activo en infraestructura Lichess pero con degradación metodológica documentada (FP rate puede estar empeorando, no solo "estable en 1-2%"). Anti-pattern de re-entrenamiento sobre output propio reforzado.
- Anti-patterns: añadido `move()` sin try/catch y uso de `Move.flags`.

### 2026-05-15 (refresh trimestral Q2 — deep)
- Confirmado: chess.js 1.4.0 vigente. chess.ts (`@lubert/chess.ts`) ABANDONADO — documentado explícitamente.
- Añadida tabla CPL thresholds por rating bracket.
- Añadida sección client-side detection limitations (focus/blur falsificable).
- Reforzado NEVER auto-ban con contexto CryptoDuels (dinero real, costo doble).
- Añadidos cross-refs: `defi-security`, `monitoring-observability`, `game-result-verification`, `redis-patterns`.
- Lichess: FP rate real ~1-2% documentado. Irwin sin desarrollo activo desde ~2019.
- Stockfish 18: ya cubierto desde 2026-05-02, confirmado vigente.
- STATUS: POST-MVP clarificado en header.

### 2026-05-02 (refresh mensual — verificación inicial)
- Stockfish 18 (SFNNv10, +46 Elo vs SF17) como referencia.
- Sᵢ metric (Missouri S&T 2026) documentada.
- Maia-2 (NeurIPS 2024) para humanness probability.
- CSP anti-WASM (bloquear COOP/COEP en rutas de juego).
- Chess.com: 99.99% certainty bar, 0.2% appeal grant rate.
- Lichess: Irwin + Kaladin, dos modelos ortogonales como patrón.

---

## Fuentes

- [Stockfish 18 release notes](https://stockfishchess.org/blog/2026/stockfish-18/)
- [chess.js 1.4.0 (GitHub)](https://github.com/jhlywa/chess.js/)
- [chess.js releases](https://github.com/jhlywa/chess.js/releases)
- [chess.js (npm)](https://www.npmjs.com/package/chess.js)
- [chess.ts (@lubert) — abandonado](https://www.npmjs.com/package/@lubert/chess.ts)
- [stockfish.js SF18 WASM (chess.com fork)](https://github.com/nmrugg/stockfish.js)
- [Speed-Adjusted Centipawn Sᵢ (Missouri S&T 2026)](https://scholarsmine.mst.edu/src/2026/undergraduate_poster_session/20/)
- [Maia Chess + Maia-2 (CSSLab)](https://www.maiachess.com/)
- [Maia-2: Unified Model for Human-AI Alignment (NeurIPS 2024)](https://arxiv.org/abs/2409.20553)
- [Toward Modeling Player-Specific Chess Behaviors / Maia4All (arXiv 2026)](https://arxiv.org/abs/2605.11893)
- [Hybrid Stockfish+Maia framework (MDPI 2026)](https://www.mdpi.com/2571-5577/9/1/11)
- [Lichess Kaladin (GitHub)](https://github.com/lichess-org/kaladin)
- [Lichess Irwin (GitHub)](https://github.com/clarkerubber/irwin)
- [Chess.com Fair Play system](https://www.chess.com/cheating)
- [Detecting Fair Play Violations — Neural Networks (CEUR-WS)](https://ceur-ws.org/Vol-3885/paper13.pdf)
