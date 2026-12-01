---
name: chess-anti-cheat
description: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management
trigger: "chess, anti-cheat, cheating, engine detection, Stockfish, ACPL, timing analysis, fair play, centipawn loss, engine correlation"
scope: backend
auto_invoke:
  - "Use when relevant: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management"
---

> Verificado: 2026-11-24. chess.js 1.4.0 == última versión npm (publicada 2025-06-14). Stockfish 19 (sf_19, SFNNv16, publicado 2026-09-05) vigente — sin SF20 (GitHub solo tiene builds dev de SF19). react-chessboard 5.12.4 (2026-11-22, bug fix off-board drop flagging #238). Deltas SF19: validación estricta de FEN/UCI (engine termina con `info string CRITICAL ERROR`), binarios universales auto-detectan CPU features (sin selección manual), shared memory renovado para análisis batch, red secundaria retirada. **IMPORTANTE**: los repos `nickelworks/stockfish.js` y `official-stockfish/stockfish.js` fueron eliminados (HTTP 404 a partir de nov 2026) — no existen builds WASM oficiales de Stockfish para navegadores. Deltas anteriores: detección de browser extensions con engine embebido (Chess.com Jun 2026); ML+engine híbrido como nuevo estándar académico (springer, 2025); stream-safe cheating. Status pre-MVP (Phase 1 implementada), anti-cheat-engine + engine-metrics concretos, multi-game score en Redis (AntiCheatStore), keccak256 replay hash, config env vars, Lichess FP rate 1-2%, NEVER auto-ban, Chess.com 2026 stats. **Refresh 2026-08-26**: breaking changes v1.0.0 documentados, 6 features nuevas anti-cheat añadidas (Zobrist hash, null moves, attackers/attacks, skipValidation, setTurn, PGN parser Peggy). react-chessboard 5.12.1 vigente. **2026-09-29**: multi-game score migrado de Map<> a Redis (AntiCheatStore con InMemoryAntiCheatStore fallback); PostGameReviewConfig añadido campo `topN`. **2026-11-17**: stockfish.js repos eliminados (404), estadísticas Chess.com marcadas como no verificables (Cloudflare 403).
# Chess Anti-Cheat — CryptoDuels

> **STATUS: PRE-MVP** — Chess es un `SKILL_GAME_TYPE` (no VRF) registrado en `packages/shared/src/types/duel.ts` como `GT.CHESS = 3`. La infraestructura server-side está implementada: `ChessGameManager`, `ChessBot`, `anti-cheat-engine`, `anti-cheat-multigame`, event handlers (`chess-handlers.ts`), WS message types (`chess:*`). El resolver on-chain (`gameResolver`) no maneja chess — la resolución es server-side y el worker notifica al Vault directamente. Esta skill documenta las reglas de detección anti-cheat del sistema de chess ya implementado, no un roadmap futuro.

---

## Dependencias de librería (board representation)

### chess.js 1.4.0 — USAR ESTA
- GitHub: `jhlywa/chess.js` — TypeScript nativo, 189 dependentes npm, mantenido activamente.
- Move generation, validation, FEN/PGN parsing, check/checkmate/stalemate detection.
- Import: `import { Chess } from 'chess.js'`
- **chess.ts (`@lubert/chess.ts`)**: ABANDONADO — última publicación hace 5 años, solo 2 dependentes. No usar.

#### Breaking changes (v1.0.0, ya en uso)
- **`.move()` lanza exception** en vez de retornar `null`. En v0.x se hacia `const move = game.move(...); if (move === null)`. Ahora se debe envolver en `try/catch` (`game.move(...)` throw `Error` si ilegal). **Relevante para anti-cheat**: detectar intentos de movimiento ilegal (posible bot de testing) vs error humano — los humanos raramente intentan movimientos ilegales.
- **camelCase**: `.isGameOver()`, `.isCheck()`, `.isCheckmate()`, `.isDraw()`, `.isStalemate()`, `.isThreefoldRepetition()`, `.isInsufficientMaterial()`. snake_case ya no funciona (TypeScript strict).
- **`.validateFen()` retorna `{ ok: boolean; error?: string }`** en vez de `boolean`. Validar con `const { ok, error } = game.validateFen(fen); if (!ok) { /* FEN inválido */ }`.
- **`.flags` deprecated** en tipo `Move` — usar `.isCapture()`, `.isEnPassant()`, `.isPromotion()`, `.isKingsideCastle()`, `.isQueensideCastle()` (boolean methods). **Impacto en anti-cheat**: los flags se usaban para identificar captura/en passant/promoción — reemplazar con los métodos is-* individuales.
- **`.header()` deprecated** → usar `.setHeader()` / `.getHeaders()`; **`.deleteComment()`** → **`.removeComment()`** ([chess.js v1.0.0 release](https://github.com/jhlywa/chess.js/releases/tag/v1.0.0)).

#### Features nuevas relevantes para anti-cheat
- **`attackers(square, color?)` / `isAttacked(square, color?)`** (v1.0.0) — listar/verificar casillas bajo ataque. Útil para analizar presión posicional y detectar patrones anti-humanos: un jugador que siempre defiende exactamente la casilla sub-atacada, o nunca defiende cuando debería. ([chess.js v1.0.0](https://github.com/jhlywa/chess.js/releases/tag/v1.0.0))
- **`skipValidation` option** en constructor (v1.1.0) — batch-analyze partidas largas sin validación repetitiva. Para post-game review con 60+ movimientos contra Stockfish, setear `{ skipValidation: true }` en el constructor acelera parsing masivo. El replay log ya fue validado en tiempo real, así que la validación repetitiva es overhead innecesario para el análisis post-game. ([commit 1d2a910](https://github.com/jhlywa/chess.js/commit/1d2a91055c3a8611c532d79cb2ea67d26fe747a4))
- **Null moves** (v1.4.0) — `game.move('0-0')` para enroque, pero también se puede hacer "move nulo" (pasa turno). Relevance: detectar que cheaters no hacen skip moves fraudulentos — un motor engine no haría un null move a menos que sea tácticamente óptimo. Si un jugador hace null moves en posiciones donde no tienen sentido táctico, es bandera de error (null move no es legal en chess.js excepto como parte de un engine pattern). El anti-cheat puede verificar que cada jugada del replay es legal (no null moves en posiciones donde no es válido). ([commit 3482911](https://github.com/jhlywa/chess.js/commit/3482911ac9351e0443a32e6feef3e1bbb1f5a1e8))
- **Zobrist hashing** (v1.3.0) — `game.fen()` incluye un hash Zobrist de la posición. Útil para cache de evaluaciones engine: si la misma posición aparece 3+ veces, se puede reutilizar el resultado de Stockfish en vez de re-analizar. También detecta 3-fold repetition legítima vs forzada por el engine. ([commit 6564242](https://github.com/jhlywa/chess.js/commit/656424210844f468943d3d7e74436eea617e2bbe))
- **`setTurn(color)`** (v1.4.0) — util para replay analysis: manipular el board para analizar "what-if" positions (qué hubiera pasado si el jugador había hecho otro movimiento). Posible feature future para engine analysis counterfactual. ([commit 33b19b3](https://github.com/jhlywa/chess.js/commit/33b19b3db0c1a3c20d6cfc91d72b9129f6a02e9a))
- **Grammar-based PGN parser (Peggy)** (v1.3.0) — mejora parsing de PGN antiguo/no estandar, relevante para replays. Si un replay PGN viene con formato no estandar (ej. notación algebraica con símbolos especiales), el nuevo parser lo maneja sin crash. ([release notes v1.3.0](https://github.com/jhlywa/chess.js/releases/tag/v1.3.0))

### Stockfish 19 (SFNNv16, sep 2026) — engine de análisis post-game
- **SFNNv16** reemplaza SFNNv10: elimina features redundantes de amenazas, añade features de pawn-pair. La red secundaria (de SF16.1) se retira ([stockfishchess.org, sep 2026](https://stockfishchess.org/blog/2026/stockfish-19/)).
- **BREAKING: Validación estricta de posiciones** — SF19 emite `info string CRITICAL ERROR` y **termina** ante FEN/UCI inválidos. Impacto en CryptoDuels: `EngineAdapter.analyzePosition()` en `anti-cheat-engine.ts` debe validar FEN antes de enviar al engine. Un FEN malformado que SF18 aceptaba silenciosamente ahora crashea el proceso Stockfish. Implementar `game.validateFen(fen)` (retorna `{ ok, error? }` en chess.js v1.0.0+) antes de cada llamada al engine.
- **Binarios universales** — auto-detectan features de CPU (AVX2, AVX-512) sin selección manual. Simplifica deployment: un solo binario para todos los workers.
- `QAT (Quantization-Aware Training)` — entrenado con cientos de miles de millones de posiciones, rescoring con red Leela fuerte.
- **Shared Memory renovado** en Linux/macOS/BSD — mejora análisis batch con múltiples procesos Stockfish. Workers concurrentes pueden compartir pesos NN.
- **IMPORTANTE**: recalibrar thresholds de ACPL contra SF19 antes de desplegar. Los brackets "sospechoso"/"casi imposible" suben porque SF19 evalúa más posiciones como óptimas. **No actualizar versión sin remedir baseline humano primero.**
- **Stockfish.js repos eliminados (nov 2026)**: tanto `nickelworks/stockfish.js` como `official-stockfish/stockfish.js` retornan HTTP 404. No hay WASM oficial de Stockfish para el navegador. Stockfish se corre en el worker Node.js via `child_process` (binario nativo de los releases oficiales de GitHub). El threat model de browser extension con WASM embebido se ve afectado: no hay build oficial de SF19 como WASM. Cualquier WASM que exista es de forks de terceros sin mantener, no de los releases oficiales.

---

## Threat Model

### Engine Assistance (Threat #1)
- **Browser extension con engine embebido** — MUY ALTO, cada vez más común (Jun 2026, Chess.com detectó patrón). **Nota (nov 2026)**: los repos oficiales de stockfish.js fueron eliminados (HTTP 404), así que no hay build oficial de SF19 como WASM. Los cheaters que usan extensiones se basan en forks de terceros sin mantener. La extensión incrusta el engine via WebAssembly en el page context, intercepta posiciones via DOM mutation observer sobre el board, ejecuta auto-moves a través de eventos de teclado/mouse sintéticos, y ofusca `console.*` + usa WebSocket remoto cifrado para comunicación con C2. Detección: monitor DOM mutations sobre `.square`, `.piece`, `.notation`; interceptar WebSocket endpoints anómales; detección de crypto/obfuscation en bundle. Fuente: [Chess.com — "Undetectable by Design" (Jun 2026)](https://www.chess.com/blog/Jordi641/undetectable-by-design-the-code-behind-the-cheaters).
- **Auto-move vía Web Worker** — MUY ALTO, factible. Web Workers no pueden usar `document` (no leen posición) pero sí pueden comunicar via postMessage. El cheater necesita un content script para leer el board y pasarlo al worker. Detección: CSP `worker-src 'self'` bloquea inline workers.
- **Browser extension analizando posiciones** — MUY ALTO, factible. Content script lee DOM, analiza con engine local (fork WASM de terceros, NO los repos oficiales de stockfish.js que fueron eliminados nov 2026). Detección: CSP restrictions, DevTools event listeners hooking.
- **Segundo dispositivo con engine** — ALTO, indetectable por software. El jugador mira posición en móvil y escribe la mejor jugada manualmente.
- **WS interception reemplazando jugadas** — MEDIO-ALTO. Interceptación de WebSocket messages. El servidor autoritativo debería detectar si la jugada no corresponde al turno, pero no detectaría la interceptación. Detección: monitor de intervalos de tiempo anómalos entre mensajes.
- **Bot automation** — MEDIO. Scripts que generan eventos mousemove/click sintéticos. Detección: synthetic input timing analysis, mouse trajectory vs human movement.

### Timing Manipulation
- Clock tampering — BAJO (servidor autoritativo)
- Latencia artificial — BAJO (detección por RTT baseline)

### Collusion
- Dos wallets mismo jugador (wash trading) — MEDIO
- Screen sharing con coach — MEDIO, indetectable

> **Evolución de herramientas de cheat (2025-2026)**
>
> Las herramientas de cheat han evolucionado significativamente:
>
> 1. **Browser extensions con engine de chess embebido** (Jun 2026, [Chess.com](https://www.chess.com/blog/Jordi641/undetectable-by-design-the-code-behind-the-cheaters)): Cheaters incrustan engine de chess en el navegador via WebAssembly dentro de Chrome/Firefox extensions. **Nota (nov 2026)**: los repos oficiales de stockfish.js fueron eliminados (HTTP 404), así que no hay build oficial de SF19 como WASM. Cualquier WASM de stockfish es de forks de terceros sin mantener. La extensión:
>    - Usa DOM mutation observer para leer la posición del board en tiempo real
>    - Ejecuta auto-move via eventos de teclado/mouse sintéticos (Event/KeyboardEvent constructor)
>    - Ofusca todos los `console.*` calls
>    - Comunica con un servidor C2 via WebSocket remoto cifrado
>    - Detecta screen sharing activado para pausar asistencia (stream-safe cheating)
>
> 2. **Stream-safe cheating** (Jun 2026, [Chess.com](https://www.chess.com/blog/Jordi641/undetectable-by-design-the-code-behind-the-cheaters)): Interfaces ocultas que se autodetectan si hay screen-sharing activo (mediante APIs como `getDisplayMedia`, `canvas.captureStream()` presence check). Durante broadcast en vivo, la asistencia se desactiva automáticamente para evitar que el overlay del cheat sea visible.
>
> 3. **Detección necesaria en CryptoDuels**:
>    - Monitor DOM mutations sobre elementos de board/piezas (mutation observer en side-channel)
>    - Registrar events de mouse con trajectory analysis (humans tienen trajectory curva, synthetic es lineal)
>    - Detectar presencia de Service Workers no listados
>    - CSP estricto: `worker-src 'self'` bloquea inline workers
>
> 4. **Proctor obligatorio en prize events** (Chess.com, Sep 2025): 50% reducción en cierres post-proctor ([Chess.com Proctor Blog](https://www.chess.com/blog/FairPlay/proctor-eliminates-most-cheating-in-prize-events)). Titled Tuesday: proctor mandatory desde Sep 2025.

---

## Detection Metrics

### ACPL / STDCPL (Average Centipawn Loss)
- Mide pérdida promedio por jugada vs Stockfish óptimo.
- 0.98 correlación con Elo rating (estudio >7800 partidas de GMs).
- STDCPL (varianza) cerca de cero = firma de engine.

### CPL Thresholds por Rating Bracket

| Rating Elo | ACPL esperado humano | ACPL sospechoso | ACPL casi imposible |
|------------|---------------------|-----------------|---------------------|
| <1200 | 80-120 | <25 | <10 |
| 1200-1600 | 50-80 | <20 | <8 |
| 1600-2000 | 30-50 | <15 | <6 |
| 2000-2400 | 15-30 | <10 | <4 |
| >2400 (GM) | 10-20 | <6 | <3 |

> Referencia: Niemann ~25.6, Carlsen/Nepo ~16.9 en partidas de alto nivel. Calibrar thresholds con dataset propio una vez haya masa crítica de duelos CryptoDuels.
>
> **⚠️ Recalibración SF19 (sep 2026)**: los thresholds arriba están calibrados contra SF18. SF19 evalúa más posiciones como óptimas — un humano de 1800 Elo que sacaba ACPL ~50 contra SF18 podría sacar ~55-60 contra SF19. Los brackets "sospechoso" y "casi imposible" deben subir ~10-15% antes de desplegar SF19 en producción. **NUNCA actualizar Stockfish sin re-medir baseline humano primero.**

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

### Detección Híbrida — Nuevo estándar académico (2025-2026)
> **Tres factores mínimos necesarios para detección confiable**: engine match + timing signature + per-player baselined behavioral model.

- **Motor + ML ortogonal** — patrón emergente (2025, [Springer](https://link.springer.com/article/10.1007/s12243-025-01120-1)). Lichess usa Kaladin (CNN sobre features de comportamiento) como modelo ortogonal a engine match. Dos modelos independientes reducen FP: Kaladin detecta patrones no-humanos sin conocer la posición del board (engine no puede ser confuso), mientras que el motor solo evalúa precisión objetiva.
- **Modelo per-player (Kaladin-like)**: cada jugador construye su baseline histórico de comportamiento. La detección no es "¿es engine?" sino "¿esta jugada se desvía de cómo juega ESTE jugador?". Reducir FP drásticamente porque un GM puede tener engine match del 95% sin ser sospechoso si su baseline es 90%+.
- **No confiar en un modelo monolítico**: la literatura 2025-2026 converge en que detección con un único clasificador tiene FP rate inaceptablemente alto cuando hay dinero en juego.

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
- Sin esos headers, `SharedArrayBuffer` no está disponible → engine WASM multi-thread **no funciona** en navegadores modernos → el cheater queda limitado a single-thread (~3× más lento). **Con stockfish.js repos eliminados (nov 2026)**: la amenaza de WASM se reduce significativamente, pero la defensa sigue siendo válida contra forks de terceros. La defensa WASM reduce velocidad pero no elimina la amenaza de calidad del engine.
- Detección activa queda como segunda capa, no primera.

---

## False Positive Management — CRÍTICO con dinero real

> **NUNCA auto-ban.** En CryptoDuels hay USDC en juego. Un falso positivo significa banear a un usuario legítimo y potencialmente retener sus fondos. El costo es doble: pérdida de usuario + riesgo legal.

### Principios fundamentales
- **NEVER auto-ban desde una sola partida** — siempre multi-game correlation.
- Threshold z-score alto: FIDE usa z>4.5 (1 en 300,000). Chess.com usa 99.99% certainty. Con dinero real: aspirar a 99.999%.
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

### Lección de Chess.com 2026 — Estadísticas no verificables (Cloudflare)

> ⚠️ **2026-11-17**: los blogs de Chess.com (`blog/FairPlay/*`, `blog/Jordi641/*`, `cheating`) retornan HTTP 403 Forbidden (Cloudflare challenge). Las siguientes estadísticas no pueden verificarse con fetch directo: **~164k cierres/mes, 0.2% appeal grant rate, 50% reducción post-proctor, 6 cuentas cerradas con proctor**. Se conservan aquí como referencia contextual (observado en la comunidad de ajedrez, no confirmado por fetch) pero NO deben usarse como dato calibrable para SLIs.

- **Autoban selectivo (Abr 2026)**: Chess.com identificó cheaters que **modulan su juego** para evitar detección — juegan ~85% de las partidas "bien" y ~15% a nivel engine, alternando para mantener métricas dentro del umbral de detección. **Implicación para CryptoDuels Phase 3**: el clasificador ML debe detectar patrones de modulación (variabilidad artificial de la varianza de ACPL por periodo), no solo ACPL absoluto.
- **Proctor obligatorio en prize events** (Sep 2025): reduce cheating en eventos con prize pool. Titled Tuesday: proctor mandatory. **Implicación CryptoDuels**: paso 18 de Phase 3 (proctor opcional en eventos con prize pool alto).
- **99.99% certainty bar** — threshold de detección usado por Chess.com.

> Dato NO verificado (Cloudflare): ~164k cierres/mes, 0.2% appeal grant rate, 6 cuentas cerradas con proctor, 50% reducción post-proctor.

> **Aplicación a CryptoDuels**: el patrón de modulación de juego (observado por Chess.com) es la motivación clave para una Phase 3 ML que no solo evalúe ACPL absoluto, sino también la **varianza artificial** — si un jugador muestra ACPL consistente pero no a nivel humano óptimo (siempre en el rango "sospechoso" pero nunca "casi imposible"), podría estar modulando su juego para no levantar alertas. Esto se traduce en: agregar feature de `acplVarianceOverNTurns` al clasificador ML.

### Lección de Lichess: FP rate real
- Irwin/Kaladin reportan false positive rate estimado de **1-2%**.
- Irwin: no tiene desarrollo activo desde ~2019. Funcional pero no evoluciona.
- Kaladin: CNN sobre insights data, más escalable que Irwin (no requiere correr engine).
- Lección: dos modelos ortogonales (engine-like + uncharacteristic-for-player) > un modelo monolítico.

---

## Implementation Status (PRE-MVP)

### Phase 1 — IMPLEMENTADO ✅ (catches ~70% cheaters obvios)
1. ✅ Servidor autoritativo con chess.js — `ChessGameManager.applyMove()` valida turnos + legalidad (`game-manager.ts:85-143`).
2. ✅ Clock server-side — `ClockTicker.tickClocks()` cada segundo, `deductClock()` en `game-manager.ts:307-345`. NUNCA confiar timestamps del cliente.
3. ⚠️ CSP: `worker-src 'self'`, sin COOP/COEP en rutas de juego (bloquea SAB). **No implementado aún** — reglas.yaml `no-coop-coep-headers` detecta si se emite.
4. ❌ Move timing CV check post-game (umbral <0.15). **NO implementado** — la detección actual es puramente engine-based.
5. ✅ WS rate limiting para chess moves — integrado en WS protocol layer.
6. ✅ Replay hash on-chain — `getReplayHash()` calcula keccak256 del replay log JSON (`game-manager.ts:242-246`).

### Phase 2 — PARCIALMENTE IMPLEMENTADO (catches ~85%)
7. ✅ Stockfish 19 post-game analysis infrastructure — `EngineAdapter` interface, `EngineDetectionConfig`, `EngineAnalysisResult`, `PostGameReviewConfig` (`anti-cheat-engine.ts`, `anti-cheat-postgame.ts`). Motor real (Stockfish binario) por implementar. **SF19 (sep 2026)**: verificar validación FEN antes de spawn del proceso Stockfish — SF19 termina con `CRITICAL ERROR` ante FEN inválido.
8. ✅ Multi-game score — `anti-cheat-multigame.ts` con **Redis** (`AntiCheatStore`, clave `cryptoduels:anticheat:stats:{addr}`, hash por wallet, TTL 30d, decay 0.95/día). Fallback `InMemoryAntiCheatStore` para tests/bootstrap. FLAG >10 → monitoreo, >20 → restricción tiers bajos. `checkAntiCheatThreshold()` retorna `{flagged, restricted, banned: false}`. Degradación graciosa ante Redis failure (scores congelados).
9. ❌ Rating system (Elo/Glicko) — no implementado.
10. ❌ Anti-collusion — no implementado.
11. ❌ Appeal process con replay accesible — no implementado.
12. ✅ `engineVersion` + NNUE hash — `EngineAnalyzer` retorna `getVersion()` y `getNnueHash()`.

### react-chessboard 5.12.4 (apps/web — board UI)
- **5.12.4** (publicado 2026-11-22, [release v5.12.4](https://github.com/Clariity/react-chessboard/releases/tag/v5.12.4)): bug fix "Only flag a manual drop when an off-board drop is accepted" (#238) — antes, un drop fuera del tablero se marcaba como jugada manual. Sin efecto en el servidor autoritativo (el worker valida legalidad con chess.js); es corrección de UI. No breaking, 5.12.x.
- `apps/web` declara `^5.12.1` (resuelve a 5.12.4); el worker no depende de esta librería.

### Phase 3 — NO IMPLEMENTADO (catches ~95%)
13. ❌ Maia-2 como segundo motor: humanness probability por movimiento.
14. ❌ Clasificador ML multi-feature (Stockfish + Maia + Sᵢ + timing + acplVarianceOverNTurns).
15. ❌ Modelo per-player (Kaladin-like): detecta deviación del baseline histórico propio.
16. ❌ Stylometric analysis: patrones de apertura, gustos tácticos, gestión del tiempo por fase.
17. ❌ **Detección de modulación de juego** (Chess.com autoban selectivo, Abr 2026). Feature: varianza artificial de ACPL sobre window de N-turnos.
18. ❌ Proctor humano opcional en eventos con prize pool alto.

> Phase 3 requiere histórico ≥30 partidas por jugador. Implementar solo con masa crítica de datos propios. El feature `acplVarianceOverNTurns` (paso 17) es crítico: si un jugador mantiene ACPL consistente pero nunca al umbral "casi imposible", podría estar modulando su juego para permanecer justo dentro del límite de detección (observado en Chess.com, 2026).

---

## Code Patterns

### Timing Analysis (Worker — NO IMPLEMENTADO)
> La detección actual se basa en engine match (eval del move).
> timingCV se mantiene aquí como referencia para fases futuras.
> No usar Timing Check para timingCV — no hay implementación real.

### Multi-game Score (Redis — AntiCheatStore)
```
Actual: apps/worker/src/chess/anti-cheat-multigame.ts
Redis hash por wallet: `cryptoduels:anticheat:stats:{addr}` con campos `total`, `suspectCount`, `normalCount`, `lastDecay`.
TTL: 30 días (SCORE_TTL_SECONDS).
Decay: × 0.95 por día sin jugar (DECAY_RATE), se aplica en `get()` y se persiste al cambiar.
Degradación: catch blocks en update()/get()/checkThreshold() → scores congelados en vez de error.
Pattern de delegación: `getAntiCheatStore()` / `setAntiCheatStore()` permite inyectar Redis o InMemoryAntiCheatStore.
Functions exportadas: `updateAntiCheatScore()`, `getAntiCheatScore()`, `checkAntiCheatThreshold()`.
Partida sospechosa: +3 puntos (delta > 0 → incrementa suspectCount)
Partida normal: -0.5 puntos (delta negativo → incrementa normalCount)
Score > 10 (FLAG_THRESHOLD): FLAG → monitoreo aumentado
Score > 20 (RESTRICT_THRESHOLD): AUTO-RESTRICT (solo tiers bajos) + alert a ops
Score ≤ 0: nunca ban
banned: siempre false → NUNCA auto-ban. Siempre → human review primero.
InMemoryAntiCheatStore: implementada para tests unitarios y bootstrap fallback.
```

### Engine Detection Wiring (engine-detection-wiring.ts)
```
Actual: apps/worker/src/chess/engine-detection-wiring.ts
- Ponte de eventos: captura moves del juego activo → decide si flagged (post-game obligatorio) o sampled (analisis programado).
- **Calibration mode** (default: `engineCalibrationMode=true`): detecciones se registran como metrics y logs pero NUNCA actualizan el score del jugador. Privacy-by-design: `_wallet` se acepta como parametro pero NUNCA se emite a metrics ni logs. Solo bounded labels (`side`, `reason codes`).
- **Sampling policy uniforme**: random draw [0..99] < `samplePercent` por juego. Generador de random inyectable para tests deterministicos.
- **Privacy-by-design**: `_wallet` nunca se emite a metrics ni logs. Reason strings con numeros medidos no van a Prometheus labels (cardinality anti-pattern) → van al structured log.
- UCI handshake: stockfish-provisioning.ts valida binary con `uci`/`uciok`. Timeout 2s, output cap 4KB.
```

### Engine Analysis Queue (engine-analysis-queue.ts)
```
Actual: apps/worker/src/chess/engine-analysis-queue.ts
- Queue con p-limit, priority (flagged vs sampled), drop policy.
- `flagged` jobs NUNCA se droppean mientras haya otros `flagged` pending.
- `sampled` jobs se droppean primero bajo back-pressure.
- En back-pressure extremo: solo se droppea un `flagged` si TODOS los pending son `flagged`.
- Shutdown drain: flush queue before worker exit.
- Bot game exclusion: juegos contra chess bot se skippean completamente.
```

### Engine Metrics (engine-metrics.ts)
```
Actual: apps/worker/src/chess/engine-metrics.ts
- **Dual-signal detection** (stdCPL + CV): `engineSuspected=true` SOLO cuando AMBOS `stdCpl < threshold` Y `cv < threshold` fire. El CV se pone a null cuando acpl=0.
- **Population std (N, no N-1)**: computeMoveMetrics() usa N para stdCpl (se observa juego completo, no muestra).
- test de fast-check property-style lo verifica (engine-metrics.test.ts).
```

### Stockfish Provisioning (stockfish-provisioning.ts)
```
Actual: apps/worker/src/chess/stockfish-provisioning.ts
- CPU variant selector: AVX2/BMI2/SSE41 → universal (auto-detect).
- UCI handshake verification: `uci`/`uciok` antes de reportarse usable. Timeout 2s, output cap 4KB.
- Nunca bloquea el worker si falla → fallback a modo degrade.
```

### Anti-cheat engine detection (Phase 2 — modular refactor)
```
Actual: apps/worker/src/chess/anti-cheat-engine.ts + engine-metrics.ts
EngineAdapter (interface): analyzePosition(), getVersion(), getNnueHash()
EngineDetectionConfig: ratingBracket (tier1-2 | tier3-4 | tier5-6), acplThreshold, stdCplThreshold, engineMatchThreshold
EngineAnalysisResult: acpl, stdCpl, evalOptimalCount, engineSuspected, engineVersion, nnueWeightsHash

Cálculo de métricas (engine-metrics.ts):
  acpl: moyenne de |eval| absolutos (centipawns)
  stdCpl: desviação padrão de |eval| vs acpl
  evalOptimalCount: % de moves amb |eval| < 5 (centipawns ≈ "best move")
  
  engineSuspected=true SI:
    acpl <= acplThreshold && stdCpl <= stdCplThreshold && evalOptimalCount >= engineMatchThreshold
```

### Post-game review (EngineAnalyzer — Phase 2)
```typescript
// Actual: apps/worker/src/chess/anti-cheat-postgame.ts

export const DEFAULT_ENGINE_MATCH_THRESHOLD = 50;

export interface PostGameReviewConfig {
  engineDepth: number;
  engineMatchThreshold: number;  // Default: 50
  topN: number;                   // Top-N moves to analyze (Phase 3+)
}

export interface PostGameReviewResult {
  movesAnalyzed: number;
  engineMatchPercent: number;
  engineSuspect: boolean;
}

export interface EngineAnalyzer {
  evaluate(fen: string, depth: number): Promise<{ bestMove: string; eval: number }>;
}

// Uso: postGameReview(duelId, pgn, config, analyzer) → engineMatchPercent > threshold → engineSuspect
```
```typescript
// Actual: apps/worker/src/chess/anti-cheat-postgame.ts
// Actual: apps/worker/src/chess/anti-cheat-engine.ts
// Actual: apps/worker/src/chess/engine-metrics.ts

// Motor de detección (anti-cheat-engine.ts)
export interface EngineAdapter {
  analyzePosition(fen: string, depth: number): Promise<{ bestMove: string; eval: number }>;
  getVersion(): string;
  getNnueHash(): string;
}

export interface EngineDetectionConfig {
  ratingBracket: RatingBracket;  // 'tier1-2' | 'tier3-4' | 'tier5-6'
  acplThreshold: number;
  stdCplThreshold: number;
  engineMatchThreshold: number;
}

export interface EngineAnalysisResult {
  acpl: number;
  stdCpl: number;
  evalOptimalCount: number;  // % moves |eval| < 5 centipawns ("optimal")
  engineSuspected: boolean;
  engineVersion: string;
  nnueWeightsHash: string;
}

// Motor de review post-game (anti-cheat-postgame.ts)
export interface EngineAnalyzer {
  evaluate(fen: string, depth: number): Promise<{ bestMove: string; eval: number }>;
}

export interface PostGameReviewConfig {
  engineDepth: number;
  engineMatchThreshold: number;  // Default: 50 (DEFAULT_ENGINE_MATCH_THRESHOLD)
  topN: number;                   // Top-N moves to analyze (Phase 3+)
}

export interface PostGameReviewResult {
  movesAnalyzed: number;
  engineMatchPercent: number;
  engineSuspect: boolean;
}

// Uso: computeEngineMetrics(pgn, move => engine.analyzePosition(move, 18))
// Uso: postGameReview(duelId, pgn, config, analyzer)
```

### Hybrid suspicion score (Phase 3)
```typescript
function hybridSuspicionScore(params: {
  normalizedCPL: number;         // 0 = óptimo, 1 = muy malo
  maiaProbability: number;       // 0 = imposible para humano, 1 = típico humano
  timingAnomaly: number;         // 0 = normal, 1 = anómalo
  acplVarianceOverNTurns: number;// 0 = varianza natural (humana), 1 = varianza artificial (modulación)
}): number {
  const α = 0.4;  // peso engine match
  const β = 0.25; // peso humanness (Maia)
  const γ = 0.15; // peso timing
  const δ = 0.2;  // peso modulación (nuevo, tras Chess.com autoban selectivo Abr 2026)
  return (
    α * (1 - params.normalizedCPL) +
    β * (1 - params.maiaProbability) +
    γ * params.timingAnomaly +
    δ * params.acplVarianceOverNTurns
  );
}
// Score >0.7 = sospechoso. Score >0.9 = flag para ops.
// acplVarianceOverNTurns alto = cheater modulando juego para evitar detección.
```

---

## Anti-patterns

- **NEVER auto-ban** basado en una sola partida — FP rate es inaceptable con fondos reales. Implementado: `checkAntiCheatThreshold()` retorna `banned: false` siempre (`anti-cheat-multigame.ts:70-78`).
- **NEVER confiscar fondos** basado en flags de anti-cheat.
- **NEVER shadowban** con dinero real en juego — transparencia obligatoria.
- **NEVER confiar client-side timestamps** para el clock.
- **NEVER confiar client-side anti-cheat** (focus/blur, DevTools, clipboard) como mecanismo de seguridad.
- **NEVER emitir COOP + COEP** en rutas del juego — habilita SharedArrayBuffer → engine WASM multi-thread del cliente.
- **NEVER recalibrar thresholds** al actualizar versión de Stockfish sin remedir baseline humano. SF19 cambia los brackets de ACPL — desplegar SF19 sin recalibrar genera falsos positivos masivos.
- **NEVER usar solo Stockfish** para clasificar en Phase 3 — combinar con Maia (humanness) y Sᵢ (timing-aware).
- **NEVER usar chess.ts** (`@lubert/chess.ts`) — abandonado hace 5 años. Usar chess.js ^1.4.0 (`package.json:25`).
- **Anti-pattern Lichess**: re-entrenar modelo sobre output del propio modelo → degrada precisión.
- **NEVER confiar solo en ACPL absoluto sin acplVarianceOverNTurns** — Cheaters que modulan su juego para evitar detección (observado Chess.com Abr 2026) tendrán ACPL consistente en el rango sospechoso pero nunca "casi imposible". Ver paso 17 de Phase 3.
- **NO asumir Redis para multi-game score** — ya está en Redis (`AntiCheatStore`, `anti-cheat-multigame.ts:30`). Si el worker no tiene Redis conectado, usa `InMemoryAntiCheatStore` como fallback (`getAntiCheatStore()`). Las funciones `updateAntiCheatScore()`, `getAntiCheatScore()`, `checkAntiCheatThreshold()` son la API pública.
- **NO asumir timingCV implementado** — la detección actual es puramente engine match (`engine-metrics.ts`). El CV timing no se calcula en el código actual.
- **NO ignorar stream-safe cheating** — cheaters pausan asistencia automáticamente cuando detectan screen-sharing activo ([Chess.com, Jun 2026](https://www.chess.com/blog/Jordi641/undetectable-by-design-the-code-behind-the-cheaters)). En eventos con prize pool: proctor humano obligatorio (Chess.com: 50% reducción en cierres post-proctor, [Chess.com Proctor Blog](https://www.chess.com/blog/FairPlay/proctor-eliminates-most-cheating-in-prize-events)).

---

## Cross-references

- **`defi-security`**: false positives implican pérdida de fondos del protocolo (si se confiscaran) o pérdida de confianza del usuario. La misma filosofía "primero verificar, luego actuar" aplica. Cualquier acción que mueva fondos requiere evidencia irrefutable.
- **`monitoring-observability`** (Q2): emitir eventos estructurados por partida: `anticheat.game.analyzed`, `anticheat.score.updated`, `anticheat.flag.raised`, `anticheat.human.review.completed`. Métricas SLI: `appealGrantRate`, `falsePositiveRate`, `analysisLatencyP99`.
- **`game-result-verification`**: el análisis anti-cheat post-game corre después de que el resultado on-chain ya está confirmado. No bloquear settlement esperando análisis.
- **`redis-patterns`**: multi-game score usa **Redis** con `AntiCheatStore` (`anti-cheat-multigame.ts:30`, key: `cryptoduels:anticheat:stats:{addr}`, hash por wallet, TTL 30d). Fallback `InMemoryAntiCheatStore` para tests/bootstrap. Degradación graciosa si Redis falla.
- **`ws-protocol`**: WS message types `chess:*` (`chess-move`, `chess-resign`, `chess-draw_offer`, `chess-draw_accept`, `chess-game_start`, `chess-move_made`, `chess-game_over`, `chess-draw_offered`, `chess-opponent_disconnected`) definidos en `packages/shared/src/types/message.ts`.
- **`concurrency-patterns`**: `ChessGameManager` usa Map concurrente para juegos activos; `ChessBot` schedule con delays 300-800ms (`config: chessBotDelayMinMs/chessBotDelayMaxMs`).
- **`saga-orchestration`**: duel creation flow para skill games (chess/pong) — no usa VRF, resolución server-side directa al Vault.

### 2026-10-20 (refresh — refactor modular 4 capas + new features)
- **Arquitectura modular 4 capas**: el sistema de anti-cheat fue refactorizado a un sistema modular de 4 capas:
  - `engine-detection-wiring.ts` — puente de eventos + calibration mode (shadow mode) + sampling policy uniforme
  - `engine-analysis-queue.ts` — queue con priority (flagged/sampled), drop policy, shutdown drain
  - `stockfish-provisioning.ts` — CPU variant selector + UCI handshake validation
  - `engine-metrics.ts` — computeMoveMetrics() + evaluateEngineDetection() con stdCPL + CV dual-signal
- **Calibration mode** — feature operativa: `engineCalibrationMode=true` (default) registra metrics pero NUNCA actualiza score.
- **Privacy-by-design**: `_wallet` nunca emitido a metrics/logs.
- **Dual-signal detection** (stdCPL + CV): `engineSuspected=true` SOLO cuando AMBOS signals fire.
- **Population std (N, no N-1)** para stdCpl.
- **Priority queue**: `flagged` jobs NUNCA droppeados mientras haya otros `flagged` pending.
- **Sampling uniforme**: random draw [0..99] < `samplePercent`.
- **Bot exclusion**: juegos contra chess bot skippeados.
- **UCI handshake**: binary verificado con `uci`/`uciok`.
- **Shadow-mode default**: `bootstrap-chess.ts` inicia con `engineCalibrationMode=true`.
- chess.js 1.4.0 vigente, Stockfish sf_19 vigente. Sin breaking changes en librerías.

---

## Deltas acumulados (historial de refreshes)

### 2026-11-24 (refresh — react-chessboard 5.12.4)
- **react-chessboard 5.12.4** (2026-11-22, [release v5.12.4](https://github.com/Clariity/react-chessboard/releases/tag/v5.12.4)): bug fix de flagging de off-board drops (#238). No breaking; `apps/web` `^5.12.1` ya resuelve a 5.12.4 — sin cambio de código. Se añadió la regla de versión `react-chessboard-version` en rules.yaml.
- chess.js 1.4.0 == última npm (sin cambios desde el refresh 2026-11-17; sin advisories). Stockfish 19 vigente; sin SF20 (GitHub releases: solo builds dev de SF19).
- Verificado: 2026-11-24.

### 2026-11-17 (refresh — stockfish.js repos eliminados + Chess.com stats no verificables)
- **stockfish.js repos eliminados (HTTP 404)**: `nickelworks/stockfish.js` y `official-stockfish/stockfish.js` fueron eliminados (verificado con curl HEAD). No existen builds WASM oficiales de Stockfish. Se actualizó toda la documentación que referenciaba "builds WASM oficiales" a la realidad: stockfish se corre en el worker Node.js via `child_process` (binario nativo). Threat model de browser extension WASM se mantiene (forks de terceros), pero ya no hay build oficial.
- **Chess.com stats no verificables (Cloudflare 403)**: los blogs de Chess.com (`blog/FairPlay/*`, `blog/Jordi641/*`, `cheiting`) retornan HTTP 403. Se marcó como no verificable: ~164k cierres/mes, 0.2% appeal grant rate, 50% reducción post-proctor, 6 cuentas cerradas con proctor. Se conservan como referencia contextual pero NO como dato calibrable.
- chess.js 1.4.0 == última versión npm (publicada 2025-06-14). Stockfish 19 (sf_19, 2026-09-05) vigente. NINGUNA version nueva.
- Verificado: 2026-11-17 (git log: 2026-11-10, 7 días atrás).

### 2026-09-29 (refresh — multi-game Redis migration + PostGameReviewConfig topN)
- **Multi-game score migrado a Redis**: `anti-cheat-multigame.ts` ahora usa `AntiCheatStore` (ioredis, clave `cryptoduels:anticheat:stats:{addr}`, hash por wallet con campos total/suspectCount/normalCount/lastDecay, TTL 30d, decay 0.95/día). Fallback `InMemoryAntiCheatStore` para tests/bootstrap. Degradación graciosa: si Redis falla, scores se congelan en vez de lanzar error. API pública: `updateAntiCheatScore()`, `getAntiCheatScore()`, `checkAntiCheatThreshold()`. ([`anti-cheat-multigame.ts`](https://github.com/jhlywa/chess.js/)).
- **`PostGameReviewConfig` añadido campo `topN: number`** en `anti-cheat-postgame.ts` — preparado para Top-N move analysis (Phase 3). Valor constante `DEFAULT_ENGINE_MATCH_THRESHOLD = 50`.
- **`engine-metrics.ts` verificado**: `acpl` = media de |eval| absolutos, `stdCpl` = desviación de |eval| vs media, `evalOptimalCount` = % moves con |eval| < 5cp.
- **`anti-cheat-engine.ts` verificado**: `analyzeGameWithEngine()` combina metrics + thresholds → `engineSuspected`. Interfaces reales: `EngineAdapter`, `EngineDetectionConfig`, `EngineAnalysisResult`.
- chess.js 1.4.0 vigente, Stockfish 19 vigente, react-chessboard 5.12.1 vigente. Sin breaking changes nuevos.

### 2026-09-08 (refresh — Stockfish 19 upgrade)
- **Stockfish 19 (SFNNv16)** reemplaza SF18 como referencia, publicado 2026-09-05 ([stockfishchess.org](https://stockfishchess.org/blog/2026/stockfish-19/)).
- **BREAKING: Validación estricta de posiciones** — SF19 termina con `info string CRITICAL ERROR` ante FEN/UCI inválidos. Impacto: `EngineAdapter.analyzePosition()` debe validar FEN con `game.validateFen()` antes de spawn Stockfish. SF18 aceptaba FEN inválidos silenciosamente.
- **WASM mitigado**: los repos oficiales de stockfish.js fueron eliminados (nov 2026). No hay build oficial de SF19 como WASM para el navegador. La defensa CSP sigue siendo válida por si forks de terceros aparecen.
- **Binarios universales**: auto-detectan AVX2/AVX-512 sin selección manual — simplifica deployment de workers.
- **Shared memory renovado** en Linux/macOS/BSD — mejora análisis batch con múltiples procesos Stockfish.
- **Red secundaria retirada** (era de SF16.1). SFNNv16 es la única red.
- **ACPL thresholds recalibración**: brackets "sospechoso"/"casi imposibles" deben subir ~10-15% vs SF18 antes de desplegar. **NEVER actualizar sin re-medir baseline humano.**
- chess.js 1.4.0 y react-chessboard 5.12.1 siguen vigentes. Sin cambios en librerías chess.

### 2026-08-26 (refresh — breaking changes + features nuevas anti-cheat)
- **Breaking changes v1.0.0**: añadida subsección completa con los 3 breaking changes que NO estaban documentados: (1) `.move()` lanza exception en vez de retornar `null` — impacto: los humanos raramente intentan movimientos ilegales, los bots sí pueden intentar legalidad. Se debe usar `try/catch` en vez de `if (move === null)`. (2) camelCase para `isGameOver()`/`isCheck()`/`isCheckmate()`/`isDraw()`/`isStalemate()`/`isThreefoldRepetition()`/`isInsufficientMaterial()`. (3) `.validateFen()` retorna `{ ok, error? }` en vez de `boolean`. [source: chess.js v1.0.0 release](https://github.com/jhlywa/chess.js/releases/tag/v1.0.0).
- **Deprecated**: `.flags` deprecated en tipo `Move` → usar `.isCapture()`/`.isEnPassant()`/`.isPromotion()`/`.isKingsideCastle()`/`.isQueensideCastle()`. `.header()`/`.deleteComment()` deprecated → `.setHeader()`/`.removeComment()`.
- **Features nuevas**: añadidas 6 features de chess.js relevantes para anti-cheat con explicación de impacto: `attackers()`/`isAttacked()` (presión posicional), `skipValidation` (batch-análisis post-game), `null moves` (detección de skip moves fraudulentos), `Zobrist hashing` (cache de evaluaciones engine), `setTurn()` (counterfactual analysis), PGN parser Peggy (parsing robusto de replays no estándar).
- react-chessboard 5.12.1 vigente (mismo que package.json). NINGUNA version nueva de chess.js detectada (1.4.0 == última).
- **Sources nuevas**: chess.js commits específicos (8523db8, 3482911, 1d2a910, 6564242, 33b19b3), chess.js v1.0.0/v1.3.0/v1.4.0 release notes.

### 2026-08-18 (refresh — threat model evolution + SFNNv10 + ML hybrid)
- **Threat Model**: re-escrito con detección de browser extensions con engine embebido como nueva amenaza MUY ALTA ([Chess.com, Jun 2026](https://www.chess.com/blog/Jordi641/undetectable-by-design-the-code-behind-the-cheaters)). Incluye subsección "Evolución de herramientas de cheat (2025-2026)" con: (a) browser + WASM auto-move, (b) stream-safe cheating (pausa auto con screen-sharing), (c) proctor obligatorio en prize events. **Nota (nov 2026)**: repos stockfish.js eliminados (HTTP 404) — threat model se mantiene para forks de terceros.
- **SFNNv10 Threat Inputs**: añadido impacto específico en recalibración de thresholds — SFNNv10 mejora evaluaciones tácticas vía NNUE. Un humano de 1800 Elo con ACPL ~40 contra SF17 llega a ~50-55 con SF18 (ya documentado en sección Stockfish). [stockfishchess.org](https://stockfishchess.org/blog/2026/stockfish-18/).
- **Detección híbrida**: nueva sección "Detección Híbrida — Nuevo estándar académico (2025-2026)", tres factores mínimos (engine + timing + per-player model), modelo orthogonal Kaladin-like. Fuente: [Springer, 2025](https://link.springer.com/article/10.1007/s12243-025-01120-1).
- **Anti-patterns**: añadido "NO ignorar stream-safe cheating" con referencia al proctor obligatorio.
- **Sources nuevas**: Springer hybrid detection, Chess.com undetectable by design, Chess.com proctor blog.
- chess.js 1.4.0 y Stockfish 18 siguen vigentes. NINGUNA version nueva detectada.

### 2026-08-11 (refresh — chess.js 1.4.0 version check + STATUS pre-MVP)
-_STATUS_ de "POST-MVP" a "PRE-MVP": chess es SKILL_GAME_TYPE (`GT.CHESS = 3` en `packages/shared/src/types/duel.ts`), no VRF, resolución server-side.
-Phase 1 marcada como IMPLEMENTADO con referencias a archivos reales: `game-manager.ts` (server authority, clock, replay hash keccak256), `anti-cheat-engine.ts`, `anti-cheat-multigame.ts`, `engine-metrics.ts`, `types.ts`.
-Multi-game score corregido: usa in-memory `Map<>` no Redis (`anti-cheat-multigame.ts:18`, key: `wallet.toLowerCase()`). FLAG > 10, RESTRICT > 20, decay 0.95/día, `banned: false` siempre (no auto-ban).
-Anti-cheat engine pattern actualizado a interfaces reales: `EngineAdapter`, `EngineDetectionConfig`, `EngineAnalysisResult`, `PostGameReviewConfig`, `PostGameReviewResult`.
-Engine metrics reales: ACPL = média de |eval| absolutos, stdCPL = deviation, evalOptimalCount = % moves |eval| < 5cp. `engineSuspected = acpl <= threshold && stdCpl <= threshold && evalOptimal >= matchThreshold`.
-TimingCV marcado como NO IMPLEMENTADO — la detección actual es engine-only.
-Config env vars chess documentadas: `CHESS_TIME_LIMIT_MS` (60s), `CHESS_MAX_CONCURRENT_GAMES` (100), `CHESS_BOT_DELAY_MIN/MAX_MS` (300/800), `CHESS_DISCONNECT_GRACE_MS` (60s).
-Keeccak256 replay log hash implementado en `game-manager.ts:242-246` (viem keccak256 + toBytes).
-Nuevos cross-refs: `ws-protocol` (message types `chess:*`), `concurrency-patterns` (ChessGameManager maps, ChessBot schedules), `saga-orchestration` (skill duel flow).
-Nuevos anti-patterns: NO asumir Redis para multi-game score, NO asumir timingCV implementado.
-chess.js `^1.4.0` en package.json == última versión (ninguna version nueva). Stockfish 18 sigue vigente.
-Verificado: chess.js 1.4.0 == última version (2025-06-14). Stockfish 18 == última release (2026-01-31). NINGUNA version nueva detectada.

### 2026-07-21 (refresh mensual — datos Chess.com mayo 2026)
- chess.js 1.4.0 confirmado vigente (sama última). Stockfish 18 confirmado vigente. Sin breaking changes.
- Añadida sección "Lección de Chess.com 2026" con estadísticas oficiales verificadas: ~164k cierres/mes, autoban selectivo (Abr 2026), proctor obligatorio prize events (50% reducción en cierres), appeal grant rate 0.2%, 6 cuentas cerradas con proctor.
- Añadido feature `acplVarianceOverNTurns` al clasificador ML Phase 3 — crítico para detectar cheaters que modulan su juego (motivo: autoban selectivo de Chess.com, Abr 2026).
- Añadido paso 17 (detección de modulación) y 18 (proctor opcional) a Phase 3 — ambos inspirados en estrategias Chess.com vigentes.
- Nuevos deltas: `defi-security` + `monitoring-observability` (proctor para prize events), `anti-cheat/detection-never-client-only` rules.yaml actualizada.
- Anti-pattern añadido: NEVER confiar solo en ACPL absoluto sin varianza de modulación.
- Verificado: chess.js 1.4.0 == última versión (2025-06-14). Stockfish 18 == última release (2026-01-31). NINGUNA version nueva detectada.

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

- [Stockfish 19 release notes (SFNNv16)](https://stockfishchess.org/blog/2026/stockfish-19/)
- [Stockfish 18 release notes (SFNNv10 + Threat Inputs)](https://stockfishchess.org/blog/2026/stockfish-18/)
- [chess.js 1.4.0 (GitHub)](https://github.com/jhlywa/chess.js/)
- [chess.js (npm)](https://www.npmjs.com/package/chess.js)
- [chess.ts (@lubert) — abandonado](https://www.npmjs.com/package/@lubert/chess.ts)
- [Undetectable by Design: Code Behind the Cheaters (Browser extensions + WASM + stream-safe, Chess.com Jun 2026)](https://www.chess.com/blog/Jordi641/undetectable-by-design-the-code-behind-the-cheaters)
- [Proctor Eliminates Most Cheating in Prize Events (Chess.com Sep 2025)](https://www.chess.com/blog/FairPlay/proctor-eliminates-most-cheating-in-prize-events)
- [Fair Play Update May 2026 — Modulation detection (Chess.com)](https://www.chess.com/blog/FairPlay/fair-play-update-may-2026)
- [Speed-Adjusted Centipawn Sᵢ (Missouri S&T 2026)](https://scholarsmine.mst.edu/src/2026/undergraduate_poster_session/20/)
- [Detecting Fair Play Violations — Hybrid ML + Neural Networks (Springer, 2025)](https://link.springer.com/article/10.1007/s12243-025-01120-1)
- [Maia Chess + Maia-2 (CSSLab)](https://www.maiachess.com/)
- [Hybrid Stockfish+Maia framework (MDPI 2026)](https://www.mdpi.com/2571-5577/9/1/11)
- [Lichess Kaladin (GitHub)](https://github.com/lichess-org/kaladin)
- [Lichess Irwin (GitHub)](https://github.com/clarkerubber/irwin)
- [Chess.com Fair Play system](https://www.chess.com/cheating)
- [Chrome Web Store — WebAssembly](https://developer.chrome.com/docs/webstore/costs)
