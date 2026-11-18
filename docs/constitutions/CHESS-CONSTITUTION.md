# CHESS Constitution

> Spec ejecutable de los 4 SUTs anti-cheat + fund-safety del dominio chess —
> `ChessGameManager`, `ChessBot`, `OrphanHandler`, `ChessResolver`.
> Patrón P4.1 (REWRITE-espejo de INFRA-CONSTITUTION): 7 INV-X distribuidos sobre 4 SUTs.
> Currency: partially verified 2026-09-16; corrected 2026-11-18: INV-OrphanBothDisconnectedDraw and the grace-expiry row now state that both-disconnected ends the GAME in draw-agreement and the DUEL then goes to the VRF tiebreak (ADR-0029) — never a tie. ✅ Verified: all 4 SUTs exist at stated paths — game-manager.ts (376 LoC, claimed 402), bot.ts (139 LoC, claimed 140), orphan-handler.ts (159 LoC ✓), resolver.ts (153 LoC ✓), clock-ticker.ts (49 LoC, claimed 50). ❌ Not verified: property test file existence and INV-X mapping not checked against actual test files.
> Fila P4 del TDD-ROADMAP — primer skill game (chess) con dinero real en juego.

## §1 Invariantes formales — 7 INV-X distribuidos

| ID | SUT | Invariante | Por qué importa |
|----|-----|------------|-----------------|
| INV-MoveLegality | ChessGameManager | `applyMove` rechaza UCI mal formado (length, regex `[a-h][1-8]`, promotion ∈ `{q,r,b,n}`) y movimientos ilegales (chess.js@1.x throws nativo `Invalid move:`). El estado del juego no muta en rechazo | Anti-cheat #1 — el cliente NO decide la legalidad. Un refactor que afloje la validación o silencia el throw permitiría movimientos ilegales en partidas con USDC en juego |
| INV-TurnEnforcement | ChessGameManager | Para cualquier estado activo, `applyMove` con la dirección que NO está en turno lanza `'chess:not_your_turn'` antes de validación de UCI/legalidad y deducción de reloj (el guard de `status === 'active'` se ejecuta antes y es ortogonal). Aplica en ambos turnos (blancas y negras alternando) | Anti-cheat #2 — sin esta cota, una WS comprometida del oponente o un MITM permitiría a un jugador mover por el otro. Es el segundo pilar tras MoveLegality |
| INV-ClockDeductedOnMove | ChessGameManager | `applyMove` deduce del reloj del jugador en turno exactamente `elapsed = Date.now() - lastMoveTimestamp`. Dos branches: under-budget (`elapsed < clock`) → `clock - elapsed` exacto, sin timeout; over-budget (`elapsed >= clock`) → `clock = 0` + `endGameWin(opponent, 'timeout')` exactly once | Anti-cheat #3 — el reloj es server-authoritative. Off-by-one o silenciar la rama timeout permitiría ganar tiempo artificialmente o perder una partida en falso. Con dinero real, cualquier desvío del reloj rompe la fairness del duelo |
| INV-BotLegalMoveOnly | ChessBot | El UCI que el bot pasa a `manager.applyMove(...)` SIEMPRE pertenece al conjunto `chess.moves({verbose:true}).map(m => m.from + m.to + (m.promotion ?? ''))`, independientemente de la posición y del índice random elegido | Anti-cheat por construcción — si el bot saltara la lista de chess.moves() y construyera UCIs ad hoc, podría hacer movimientos ilegales que el manager rechazaría, dejando partidas frozen sin progreso |
| INV-OrphanGraceCancelOnReconnect | OrphanHandler | Si un jugador se reconecta ANTES de `graceMs`, el timer se cancela y `manager.handleResign` NUNCA se invoca. Tampoco `handleDrawOffer/Accept`. Idempotente bajo avance posterior del reloj | Fund safety — un jugador que sufre lag o refresh breve NO debe ser declarado en forfeit. Sin esta cota, jugadores legítimos podrían perder partidas (y dinero) por desconexiones cortas |
| INV-OrphanBothDisconnectedDraw | OrphanHandler | Si AMBOS jugadores de la misma partida están en el mapa `disconnected` cuando expira el grace timer del primero, la partida termina por acuerdo de tablas (`handleDrawOffer + handleDrawAccept` invocados exactamente una vez), NO por forfeit unilateral, y el duelo entra al camino de desempate (ADR-0029: VRF decide el ganador, nunca un empate del duelo). El timer del segundo jugador, ya cancelado en el side-effect del primero, no produce side-effects extra | Fund safety — si ambos jugadores se desconectan, sería injusto declarar ganador a quien estaba "más reciente". Sin esta cota, un jugador podría aprovechar el orden temporal para forzar un win artificial. El ganador final lo decide el VRF, no la cadencia de desconexiones |
| INV-ResolverIdempotentSkipNonActive | ChessResolver | Para CUALQUIER `duel.status ≠ 'ACTIVE'`, `resolver.resolve(result)` es no-op respecto al `duelCreator`: ni `resolveSkillDuel` ni `resolveSkillDuelDraw` se invocan, sin importar si `result.winner` es address (camino win) o null (camino draw) | Fund safety — el listener puede re-emitir eventos durante reconexión o reorg. Si el guard no es absoluto, el operator firma una segunda transacción de payout: en el mejor caso revierte (gas perdido + alarmas falsas); en el peor caso, double-payout |

## §2 SUT 1 — ChessGameManager

`apps/worker/src/chess/game-manager.ts` (402 LoC). Autoridad central del juego.

**Responsabilidades**:
- Crear, mantener y terminar partidas con un `Map<duelId, ChessGameState>` autoritativo.
- Validar movimientos UCI (length + regex + promotion) y legalidad (vía chess.js).
- Imponer turnos: solo el jugador activo puede mover.
- Deducir tiempo del reloj del jugador en turno; disparar timeout cuando cae a ≤ 0.
- Gestionar resign + draw offer/accept con auto-acepta cruzado.
- Gestionar fin del juego (checkmate, stalemate, threefold repetition, fifty-moves, insufficient material) y disparar `onGameEnd` exactamente una vez.
- Mantener `replayLog` append-only con timestamps server-side y exponer su `keccak256` para verificación on-chain.

**Dependencias**:
- `chess.js` 1.4.0 — single source of truth de las reglas. Throws nativo `Invalid move:` en UCIs ilegales.
- `viem.keccak256 + toBytes` — hash del replay log (pin on-chain).
- `logger` (`info` + `error`).

**No-responsabilidades**:
- Persistencia entre restarts (in-memory Map; estado se reconstruye desde eventos on-chain).
- Anti-cheat estadístico (ACPL, EMC, timing CV) — vive en `chess-anti-cheat` skill, post-launch.
- Settlement on-chain — delegado a `ChessResolver`.

## §3 SUT 2 — ChessBot

`apps/worker/src/chess/bot.ts` (140 LoC). Bot del servidor para partidas con bot vs humano.

**Responsabilidades**:
- Programar movimientos del bot tras delay random ∈ `[chessBotDelayMinMs, chessBotDelayMaxMs]`.
- Elegir movimiento con `crypto.getRandomValues` entre los retornados por `chess.moves({verbose:true})` — distribución uniforme con sesgo modular `< 1e-8` a recuento de movimientos típico de ajedrez (~30 legales), aceptable para fairness del bot.
- Pasar el UCI por `manager.applyMove` — mismo path que el humano, sin shortcuts.
- Cancelar timers pendientes en game-end o shutdown.
- Auto-aceptar draw offer del oponente tras 1s.

**Dependencias**:
- `node:crypto.getRandomValues` — randomness crypto-safe.
- `ChessGameManager` (sólo `getGame`, `applyMove`, `handleDrawAccept`).
- `logger` (`debug` + `error`).

**No-responsabilidades**:
- Bot inteligente / engine — el bot es deliberadamente débil (random) para mantener fairness baseline.
- Persistencia de timers — tras crash, las partidas con bot se reconstruyen y reschedulean.

## §4 SUT 3 — OrphanHandler

`apps/worker/src/chess/orphan-handler.ts` (159 LoC). Gestión de desconexiones durante partida.

**Responsabilidades**:
- Trackear desconexiones por dirección con `Map<address, DisconnectEntry>`.
- Iniciar grace timer (`graceMs`) en cada disconnect; cancelar en reconnect.
- Al expirar grace: si AMBOS jugadores siguen desconectados → la partida termina en tablas (`handleDrawOffer + handleDrawAccept` cruzado) y el duelo entra al desempate por VRF (ADR-0029); si solo uno → forfeit (`handleResign`).

**Dependencias**:
- `ChessGameManager` (lookups y mutaciones de state).
- `logger`.

**No-responsabilidades**:
- Discriminar la razón del disconnect (lag, crash, refresh, malicia) — todas reciben el mismo grace.
- Persistencia de timers entre restarts — política documentada: tras crash, todos los jugadores empiezan "conectados" y el handshake decide.

## §5 SUT 4 — ChessResolver

`apps/worker/src/chess/resolver.ts` (153 LoC). Bridge entre eventos del dominio chess y el settlement on-chain.

**Responsabilidades**:
- Suscribirse al `TypedEventBus` para `ChessGameEnded`.
- Llamar a `DuelCreator.resolveSkillDuel` (winner) o `resolveSkillDuelDraw` (draw) con el `replayHash`.
- Skip si la duel no está en estado ACTIVE (idempotencia frente a event replay).
- Retry exponencial 3× con backoff `1s → 2s → 4s` antes de declarar fatal.
- Mapear address ganadora a player index 1 ó 2 vía `DuelStateManager`.

**Dependencias**:
- `DuelCreator` — única vía de envío on-chain.
- `DuelStateManager` — lookup de player1/player2 + status.
- `TypedEventBus` — inscripción.
- `viem.keccak256 + toBytes` — hash del replay log.
- `logger`.

**No-responsabilidades**:
- Persistencia entre retries — si los 3 reintentos fallan, el operator revisa logs `severity: FATAL`.
- VRF para skill games — saltado por contrato (gameType=3 chess es skill, no random).

## §6 SUT 5 — ClockTicker (sin property test propio)

`apps/worker/src/chess/clock-ticker.ts` (50 LoC). Wrapper trivial: setInterval(1s) → manager.tickClocks().

**Razón de no-property-test**: el tick es una invocación periódica indirecta a `tickClocks()`. La invariante observable está cubierta por:
1. Example tests de `clock-ticker.test.ts` (idempotencia start/stop, propagación de errores a logger).
2. `tickClocks()` de `ChessGameManager` cubierto por example tests + indirectamente por INV-ClockDeductedOnMove (el camino timeout share lógica con applyMove timeout branch).

Crear un property test redundante violaría el principio "1 INV-X = 1 garantía no cubierta por example tests".

## §7 Cross-cutting concerns

- **Aislamiento entre SUTs**: los 4 SUTs colaboran a través de interfaces estables (`ChessGameManager`, `DuelCreator`, `DuelStateManager`, `TypedEventBus`). Ningún property test depende del estado de otro SUT.
- **Composición esperada**: bot + orphan + resolver todos consumen `ChessGameManager` como hub central; el ticker es el único callback pull-mode periódico.
- **Log structured (AGENTS.md `worker.md`)**: todo log JSON estructurado con `action` corto (`chess:game_created`, `chess:resolving_winner`, `chess:player_disconnected`).

## §8 Test architecture

- **Framework**: Vitest 4.1 con `pool: 'forks'`.
- **Property library**: `fast-check` 4.7 (`fc.assert(fc.asyncProperty(...))`).
- **Timers**: `vi.useFakeTimers()` + `vi.advanceTimersByTimeAsync` y `vi.setSystemTime` (para `Date.now()` determinista en tests de reloj).
- **Mocks**: módulo-level `vi.mock('../logger.js', ...)` para suprimir IO. SUTs reales sin spy. Mocks por SUT colaborador con interface explícita (`MockManager`, `MockCreator`, `MockState`) y cast helper (`asManager(m)`, `asCreator(c)`, `asState(s)`).
- **Anti-patterns aplicados desde commit 1** (cross-grade-up Engram #1019, #1032):
  - property-test-no-op-coverage: cada property assertea side-effect observable (`.mock.calls`, return value, snapshot field), no input.
  - branch-coverage-property-test-gap: INV-ClockDeductedOnMove split en 2 it() (under-budget + over-budget) por shrink que converge a una sola rama.
  - arbitrary-bootstrap-collision: `addressFromSeed(n+1)` para evitar zero-address.
  - sanity-check-rules-out-vacuous-pass: cada property tiene assertions de "el SUT realmente fue ejercitado" antes de la invariante.
  - drift-resistant-traceability-anchor: §11 ancla por nombre de `it()` block (no línea).
- **`numRuns` por property**: 20-25 (consistente con P3.1-P3.4).

## §9 Anti-cheat semantics — deep-dive

Las 3 INV-X de `ChessGameManager` (MoveLegality + TurnEnforcement + ClockDeductedOnMove) constituyen los **3 pilares del anti-cheat Phase 1** (`chess-anti-cheat` skill):

1. **Server authoritative chess.js** → INV-MoveLegality.
2. **Server-side clock** → INV-ClockDeductedOnMove.
3. **Turn check antes de cualquier validación** → INV-TurnEnforcement.

Phase 2 (Stockfish post-game ACPL/EMC, multi-game flagging) y Phase 3 (ML classifier, Maia-2, Sᵢ metric) son ortogonales: viven fuera de la constitución y se calibran post-launch con dataset propio. Las property tests de P4.1 sólo formalizan los pilares Phase 1.

## §10 Fund-safety semantics — deep-dive

Las 3 INV-X restantes (BotLegalMoveOnly + 2 Orphan + Resolver) protegen contra fund-loss:

1. **BotLegalMoveOnly**: garantiza que partidas con bot progresen sin freezes que dejen el dinero atrapado en escrow.
2. **OrphanGraceCancelOnReconnect**: previene falsos forfeits por lag breve.
3. **OrphanBothDisconnectedDraw**: previene win artificial por orden temporal de desconexión.
4. **ResolverIdempotentSkipNonActive**: previene double-payout en event replay.

## §11 Property tests breakdown + traceability

| File | INV-X cubiertas | it() blocks | Razón del split |
|------|-----------------|------------:|------------------|
| `game-manager.property.test.ts` | INV-MoveLegality, INV-TurnEnforcement, INV-ClockDeductedOnMove | 4 | INV-ClockDeductedOnMove SPLIT en 2 (under-budget + over-budget) — branch-coverage-property-test-gap aplicado |
| `bot.property.test.ts` | INV-BotLegalMoveOnly | 1 | Una invariante profunda; el resto del bot (cancelación, draw accept) tiene example tests suficientes |
| `orphan-handler.property.test.ts` | INV-OrphanGraceCancelOnReconnect, INV-OrphanBothDisconnectedDraw | 2 | Dos branches mutuamente excluyentes (reconnect vs both-disconnected); cada una en su propio it() |
| `resolver.property.test.ts` | INV-ResolverIdempotentSkipNonActive | 1 | Una invariante; ambos caminos (winner + draw) cubiertos en el mismo property body |

Total: 7 INV-X / 8 it() blocks distribuidos sobre 4 SUTs. Anchored por **nombre del `it()` block** (drift-resistant — los nombres son estables y matchean 1:1 con `it(...)` titles via grep).

| Propiedad | Archivo | Anchor (`it()` title — match exacto en grep) |
|-----------|---------|----------------------------------------------|
| INV-MoveLegality | `game-manager.property.test.ts` | `INV-MoveLegality — applyMove rechaza UCI inválido + movimientos ilegales sin mutar estado` |
| INV-TurnEnforcement | `game-manager.property.test.ts` | `INV-TurnEnforcement — applyMove con jugador equivocado throws not_your_turn (ambas turnos)` |
| INV-ClockDeductedOnMove (under) | `game-manager.property.test.ts` | `INV-ClockDeductedOnMove — under-budget: clock decrementa exactly, sin timeout` |
| INV-ClockDeductedOnMove (over) | `game-manager.property.test.ts` | `INV-ClockDeductedOnMove — over-budget: clock = 0 + endGameWin(opponent, timeout) exactamente una vez` |
| INV-BotLegalMoveOnly | `bot.property.test.ts` | `INV-BotLegalMoveOnly — bot.executeMove SOLO ejecuta UCIs presentes en chess.moves({verbose:true})` |
| INV-OrphanGraceCancelOnReconnect | `orphan-handler.property.test.ts` | `INV-OrphanGraceCancelOnReconnect — reconnect ANTES de graceMs cancela timer (no forfeit ni draw)` |
| INV-OrphanBothDisconnectedDraw | `orphan-handler.property.test.ts` | `INV-OrphanBothDisconnectedDraw — ambos desconectados al expirar grace → draw, no forfeit` |
| INV-ResolverIdempotentSkipNonActive | `resolver.property.test.ts` | `INV-ResolverIdempotentSkipNonActive — duel.status ≠ ACTIVE → no-op (sin llamadas a creator)` |

## §12 Mock conventions — interfaces explícitas

Todos los SUTs externos al SUT bajo test se mockean con interfaces TypeScript explícitas + cast helper. Razón: forzar al programador a declarar qué subconjunto de la API real consume el SUT — drift detectado en revision.

```typescript
interface MockManager {
  getGame: ReturnType<typeof vi.fn>;
  applyMove: ReturnType<typeof vi.fn>;
  handleDrawAccept: ReturnType<typeof vi.fn>;
}
function asManager(m: MockManager): ChessGameManager {
  return m as unknown as ChessGameManager;
}
```

**Limitación conocida** (cross-grade-up MEDIUM informational): MockManager / MockCreator / MockState NO son strict static subset de las clases reales — el cast `as unknown as` se usa por la complejidad de los métodos internos (Maps privados, herencia). Mismo gap pendiente que P3.3+P3.4. Follow-up worker-wide programado.

## §13 Decision log

1. **Sub-pattern REWRITE-espejo (no ENRICH)** — no había constitución previa para `worker/chess`. Espejo directo de INFRA-CONSTITUTION.
2. **4 SUTs en una constitución** — los SUTs comparten el dominio (chess), aunque las invariantes son ortogonales. Doc separado por clase generaría drift.
3. **7 INV-X distribución 3-1-2-1** — `ChessGameManager` concentra 3 INV-X porque es la autoridad central; los demás SUTs tienen surfaces más estrechas.
4. **`ClockTicker` sin property test** — wrapper de 50 LoC; example tests + invariante indirecta vía `tickClocks` son suficientes.
5. **`numRuns: 20-25`** — consistente con P3.1-P3.4. Balance CI-time vs cobertura.
6. **No mutation testing en P4.1** — diferido (consistente con P3.X cuando los SUTs ya tenían example tests robustos). Mutation se evalúa post-merge si aparece regresión.
7. **Branch-coverage split en INV-ClockDeductedOnMove** — bajo shrink, un property test único podría converger a sólo under-budget o sólo over-budget y dejar la otra branch sin verificar.
8. **INV-ResolverIdempotentSkipNonActive cubre ambos caminos en un solo it()** — el invariante es "ningún branch se ejecuta", no "el branch X hace Y diferente al branch Y". Un solo it() con dos llamadas resuelve sin split.
9. **Gap conocido fuera de scope: chess.js@1.x throws nativo `Invalid move:`** — el SUT (`game-manager.ts:131`) tiene `if (!result) throw chess:illegal_move:...` que es código muerto bajo chess.js@1.x (el código throws antes de retornar null). Property test acepta ambos formatos del contrato actual. Cleanup futuro: wrap `chess.move()` en try/catch y rethrow con `chess:illegal_move:` formato — fuera de scope P4.1 (grade-up formaliza comportamiento existente, no rompe contratos para "arreglar").
10. **`OrphanHandler` global disconnected map** — gap conocido (no en scope): el map es por address, no por duelId. Si un jugador está en partida X y el oponente B está disconnected en partida Y, el branch "ambos disconnected" se evalúa con falso positivo. Mitigación actual: en MVP, un jugador sólo puede estar en una partida activa a la vez (`hasActiveGame` check upstream). Documentar en post-MVP cuando habilitemos multi-game.
11. **No invariante cross-SUT** — el resolver retry + creator behavior tienen example tests; el bot + manager sync tienen example tests. Property tests cross-SUT (e.g., "el bot nunca causa endGame con winner=null por castling refused") añadiría mocks complejos sin ROI claro.
12. **Anti-cheat Phase 2/3 fuera de scope** — Stockfish post-game, multi-game flagging y ML classifier viven en infraestructura aparte (`chess-anti-cheat` skill). P4.1 cubre sólo Phase 1 (server-authoritative + clock + turn check + replay hash on-chain).
13. **Audit trail de fixes** — cualquier fix posterior al merge debe documentarse en Engram con `topic_key: bugfix/chess-{sut}-{descripcion}`.

## §14 Glossary

- **SUT**: System Under Test — el código que el property test verifica.
- **INV-X**: Invariante numerada (X = ID estable) — propiedad universal del SUT.
- **REWRITE-espejo**: sub-pattern P3.X cuando se crea constitución desde cero, copiando estructura de WS-SERVER-CONSTITUTION (#1014) o INFRA-CONSTITUTION (#1032).
- **UCI**: Universal Chess Interface notation — formato de movimiento `{from}{to}{promotion?}` (e.g., `e2e4`, `e7e8q`).
- **FEN**: Forsyth–Edwards Notation — representación textual de la posición del tablero.
- **ACPL**: Average Centipawn Loss — métrica anti-cheat Phase 2 (no en scope P4.1).
- **EMC**: Engine Move Correlation — porcentaje de movimientos top-N de Stockfish (Phase 2).
- **Replay log**: array append-only de `{move, fen, timestamp}` server-side; su `keccak256` se publica on-chain en `resolveSkillDuel` para verificación post-mortem.
- **Replay hash**: `keccak256(JSON.stringify(replayLog))` — garantía de inmutabilidad on-chain.
- **Grace timer**: ventana de reconexión `graceMs` (default 30s) antes de que un disconnect se convierta en forfeit.
- **Forfeit**: derrota por desconexión más allá del grace; equivale a resign.
- **Skill game**: `gameType` en el contrato que NO usa VRF (chess es skill; coin-flip / dice / higher-lower son random). Resolver llama `resolveSkillDuel` (no `resolveDuel`).
- **WinReason**: `'checkmate' | 'timeout' | 'resign'` — discriminated union con `winner: address`.
- **DrawReason**: `'stalemate' | 'draw_agreement' | 'insufficient_material' | 'threefold_repetition' | 'fifty_moves'` — discriminated union con `winner: null`.
- **Idempotent skip**: guard en `resolver.resolve()` que retorna no-op si la duel no está ACTIVE — protege contra event replay.
