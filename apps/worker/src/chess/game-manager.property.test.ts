/**
 * Property-based invariants for ChessGameManager — §1 of `docs/CHESS-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 4 it() blocks (INV-ClockDeductedOnMove split en 2: under + over budget).
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChessGameManager } from './game-manager.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

// ─── Helpers ──────────────────────────────────────────────────────────────

const TIME_LIMIT = 300_000; // 5 minutes
const MAX_CONCURRENT = 100;

/** 20-byte hex from a numeric seed — collision-free address domain (skip 0x000…). */
function addressFromSeed(n: number): `0x${string}` {
  // n+1 ensures we never produce the zero address sentinel (arbitrary bootstrap collision guard).
  return `0x${(n + 1).toString(16).padStart(40, '0')}` as `0x${string}`;
}

const WHITE = addressFromSeed(0);
const BLACK = addressFromSeed(1);

function makeManager(): {
  manager: ChessGameManager;
  onGameEnd: ReturnType<typeof vi.fn>;
} {
  const onGameEnd = vi.fn().mockResolvedValue(undefined);
  const manager = new ChessGameManager(
    { chessTimeLimitMs: TIME_LIMIT, chessMaxConcurrentGames: MAX_CONCURRENT },
    onGameEnd,
  );
  return { manager, onGameEnd };
}

describe('ChessGameManager · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-MoveLegality ──────────────────────────────────────────────────
  //
  // applyMove SOLO acepta movimientos legales: UCI parseable + chess.js valida la legalidad.
  // Cualquier UCI mal formado o movimiento ilegal lanza error y NO muta el estado del juego.
  //
  // Why it matters: anti-cheat #1 — el cliente NO decide la legalidad, el servidor sí. Un
  // refactor que afloje la validación rompe la garantía fundamental anti-cheat (cliente
  // podría enviar un movimiento ilegal y el servidor lo aplicaría como si fuera válido).

  it('INV-MoveLegality — applyMove rechaza UCI inválido + movimientos ilegales sin mutar estado', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Pool exhaustivo de UCIs no válidas: formato malo + ilegales por reglas del ajedrez.
        fc.oneof(
          fc.constant(''), // empty
          fc.constant('xx'), // length < 4
          fc.constant('e2e3e2'), // length 6 — too long
          fc.constant('z9z9'), // squares fuera de a-h/1-8
          fc.constant('a9a8'), // rank 9 inválido
          fc.constant('h0h1'), // rank 0 inválido
          fc.constant('e2e4z'), // promotion no en {q,r,b,n}
          fc.constant('e7e8'), // pseudo-legal pero ilegal: no hay pieza blanca en e7
          fc.constant('e1e2'), // ilegal: rey blanco bloqueado por su propio peón
          fc.constant('a2a5'), // ilegal: peón no salta 3 casillas
        ),
        async (badMove) => {
          const { manager, onGameEnd } = makeManager();
          manager.createGame(1n, WHITE, BLACK, false);

          // Sanity: el juego está activo antes del intento (rules out vacuous pass).
          expect(manager.getGameSnapshot(1n)?.status).toBe('active');

          // Invariant 1: cualquier badMove lanza error — dos formatos válidos:
          //   - `chess:invalid_move_format:{uci}` cuando UCI parser rechaza (length/regex).
          //   - `Invalid move: {...}` cuando chess.js@1.x lanza nativo en move ilegal.
          // Ambos garantizan que el SUT NO acepta UCIs no legales (anti-cheat #1).
          // Gap conocido (CHESS-CONSTITUTION §13): el guard `if (!result)` con la string
          // `chess:illegal_move:` es código muerto bajo chess.js@1.x — fuera de scope P4.1.
          expect(() => manager.applyMove(1n, WHITE, badMove)).toThrow(
            /chess:invalid_move_format:|Invalid move/,
          );

          // Invariant 2: rechazo NO muta el estado — el juego sigue activo, sin endGame.
          expect(manager.getGameSnapshot(1n)?.status).toBe('active');
          expect(onGameEnd).not.toHaveBeenCalled();
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-TurnEnforcement ────────────────────────────────────────────────
  //
  // En cualquier estado activo del juego, applyMove con la dirección del jugador que NO
  // está en turno lanza 'chess:not_your_turn' antes de validación de UCI/legalidad y
  // deducción de reloj (el guard `status === 'active'` se ejecuta antes y es ortogonal).
  //
  // Why it matters: anti-cheat #2 — sin esta cota, el jugador A podría mover por B (o
  // viceversa) usando el WS de B comprometido o un MITM, alterando la partida en favor
  // del atacante. Es el segundo pilar tras MoveLegality.

  it('INV-TurnEnforcement — applyMove con jugador equivocado throws not_your_turn (ambas turnos)', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Aperturas legales para blancas desde la posición inicial.
        fc.constantFrom('e2e4', 'd2d4', 'g1f3', 'b1c3', 'c2c4', 'a2a3'),
        async (whiteOpening) => {
          const { manager, onGameEnd } = makeManager();
          manager.createGame(2n, WHITE, BLACK, false);

          // Branch 1: turno blanco, BLACK intenta mover → throws.
          expect(() => manager.applyMove(2n, BLACK, whiteOpening)).toThrow('chess:not_your_turn');

          // Sanity: el juego no terminó por el rechazo.
          expect(manager.getGameSnapshot(2n)?.status).toBe('active');
          expect(onGameEnd).not.toHaveBeenCalled();

          // Aplicar el movimiento legal de blancas para invertir el turno.
          manager.applyMove(2n, WHITE, whiteOpening);
          expect(manager.getGameSnapshot(2n)?.turn).toBe('b');

          // Branch 2: turno negro, WHITE intenta mover → throws.
          expect(() => manager.applyMove(2n, WHITE, 'e7e5')).toThrow('chess:not_your_turn');

          // Sanity: el juego sigue activo tras los dos rechazos + un movimiento aplicado.
          expect(manager.getGameSnapshot(2n)?.status).toBe('active');
        },
      ),
      { numRuns: 20 },
    );
  });

  // ─── INV-ClockDeductedOnMove (split en 2 it() — branch-coverage anti-pattern) ───
  //
  // applyMove deduce del reloj del jugador en turno exactamente `elapsed = now -
  // lastMoveTimestamp`. Dos branches mutuamente excluyentes:
  //   (a) under-budget: clock decrementa por elapsed exacto, sin timeout.
  //   (b) over-budget : clock = 0, endGameWin(opponent, 'timeout') exactly once.
  //
  // Why it matters: anti-cheat #3 — el reloj es server-authoritative. Si la deducción
  // falla por off-by-one, un jugador podría ganar tiempo artificialmente o perder en
  // falso. Con dinero en juego, cualquier desvío del reloj rompe la fairness.
  //
  // Why split: bajo shrink que converge a un counterexample mínimo, un solo it() con
  // if/else dejaría una de las dos branches sin ejecutar (branch-coverage-property-test-gap).

  it('INV-ClockDeductedOnMove — under-budget: clock decrementa exactly, sin timeout', async () => {
    await fc.assert(
      fc.asyncProperty(
        // elapsedMs en [1ms, TIME_LIMIT - 1s] — antes del timeout.
        fc.integer({ min: 1, max: TIME_LIMIT - 1_000 }),
        // Aperturas legales para varias salidas (no afectan al cálculo de tiempo).
        fc.constantFrom('e2e4', 'd2d4', 'g1f3', 'b1c3'),
        async (elapsedMs, whiteMove) => {
          // Anclar la wall clock para hacer la matemática del reloj determinista.
          const t0 = 1_700_000_000_000;
          vi.setSystemTime(t0);

          const { manager, onGameEnd } = makeManager();
          manager.createGame(3n, WHITE, BLACK, false);

          // Sanity: el reloj inicial es TIME_LIMIT exacto.
          expect(manager.getGameSnapshot(3n)?.whiteTimeMs).toBe(TIME_LIMIT);

          // Avanzar el wall clock por elapsedMs antes del move.
          vi.setSystemTime(t0 + elapsedMs);

          // Aplicar el movimiento.
          manager.applyMove(3n, WHITE, whiteMove);

          // Invariant 1: el reloj de blancas decrementó por elapsedMs exacto.
          expect(manager.getGameSnapshot(3n)?.whiteTimeMs).toBe(TIME_LIMIT - elapsedMs);

          // Invariant 2: NO se disparó timeout (sin endGameWin).
          expect(onGameEnd).not.toHaveBeenCalled();

          // Invariant 3: el juego sigue activo y ahora es turno de negras.
          expect(manager.getGameSnapshot(3n)?.status).toBe('active');
          expect(manager.getGameSnapshot(3n)?.turn).toBe('b');
        },
      ),
      { numRuns: 25 },
    );
  });

  it('INV-ClockDeductedOnMove — over-budget: clock = 0 + endGameWin(opponent, timeout) exactamente una vez', async () => {
    await fc.assert(
      fc.asyncProperty(
        // elapsedMs >= TIME_LIMIT — timeout esperado.
        fc.integer({ min: TIME_LIMIT, max: TIME_LIMIT * 2 }),
        async (elapsedMs) => {
          const t0 = 1_700_000_000_000;
          vi.setSystemTime(t0);

          const { manager, onGameEnd } = makeManager();
          manager.createGame(4n, WHITE, BLACK, false);

          // Sanity: reloj inicial completo.
          expect(manager.getGameSnapshot(4n)?.whiteTimeMs).toBe(TIME_LIMIT);

          // Pasarse del presupuesto.
          vi.setSystemTime(t0 + elapsedMs);

          // Intentar mover (el move NO se aplica, la lógica de timeout corta antes).
          manager.applyMove(4n, WHITE, 'e2e4');

          // Invariant 1: el reloj de blancas se zerea (clamped to 0).
          expect(manager.getGameSnapshot(4n)?.whiteTimeMs).toBe(0);

          // Invariant 2: endGameWin se invocó exactamente UNA vez con BLACK como ganador
          // y reason='timeout'.
          expect(onGameEnd).toHaveBeenCalledTimes(1);
          const callArg = onGameEnd.mock.calls[0]?.[0] as {
            winner: `0x${string}` | null;
            reason: string;
          };
          expect(callArg.winner).toBe(BLACK);
          expect(callArg.reason).toBe('timeout');
        },
      ),
      { numRuns: 25 },
    );
  });
});
