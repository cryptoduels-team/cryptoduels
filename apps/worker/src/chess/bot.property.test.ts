/**
 * Property-based invariants for ChessBot — §1 of `docs/CHESS-CONSTITUTION.md`.
 * fast-check 4.7. 1 INV-X / 1 it() block.
 *
 * Nota: el bot usa `crypto.getRandomValues` para selección uniforme — no determinista.
 * La invariante profunda no depende del índice elegido, solo de que el UCI resultante
 * pertenezca al conjunto de movimientos legales. Eso vale para CUALQUIER índice random.
 */

import { Chess } from 'chess.js';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChessBot } from './bot.js';
import type { ChessGameManager } from './game-manager.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

// ─── Helpers ──────────────────────────────────────────────────────────────

const BOT_ADDRESS = '0xb070000000000000000000000000000000000bad' as `0x${string}`;
const HUMAN_ADDRESS = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const DUEL_ID = 1n;
const BOT_DELAY_MIN = 1;
const BOT_DELAY_MAX = 10;

interface MockManager {
  getGame: ReturnType<typeof vi.fn>;
  applyMove: ReturnType<typeof vi.fn>;
  handleDrawAccept: ReturnType<typeof vi.fn>;
}

/**
 * Construye un manager mock con un Chess real en una posición arbitraria. El SUT consume
 * solo `getGame`, `applyMove` y `handleDrawAccept` del manager.
 */
function makeMockManager(chess: Chess): MockManager {
  const game = {
    duelId: DUEL_ID,
    chess,
    whiteAddress: HUMAN_ADDRESS,
    blackAddress: BOT_ADDRESS,
    whiteTimeMs: 300_000,
    blackTimeMs: 300_000,
    lastMoveTimestamp: Date.now(),
    replayLog: [],
    drawOfferedBy: null,
    startedAt: Date.now(),
    isBot: true,
    status: 'active' as const,
  };
  return {
    getGame: vi.fn().mockReturnValue(game),
    applyMove: vi.fn().mockReturnValue(game),
    handleDrawAccept: vi.fn(),
  };
}

/** Cast helper — el SUT sólo consume las 3 funciones de MockManager. */
function asManager(m: MockManager): ChessGameManager {
  return m as unknown as ChessGameManager;
}

describe('ChessBot · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-BotLegalMoveOnly ──────────────────────────────────────────────
  //
  // El UCI que el bot pasa a `manager.applyMove(...)` SIEMPRE pertenece al conjunto
  // de UCIs legales `chess.moves({verbose:true}).map(m => m.from + m.to + (m.promotion ?? ''))`,
  // independientemente de la posición y del índice random elegido.
  //
  // Why it matters: anti-cheat por construcción — el bot del servidor NO debe poder
  // hacer movimientos ilegales (ni ganaría, ni perdería justamente). Si un refactor del
  // bot saltara la lista de chess.moves() y construyera UCIs por su cuenta (e.g., random
  // square pairs), el bot podría hacer movimientos ilegales que el manager rechazaría —
  // resultando en partidas frozen sin progreso.

  it('INV-BotLegalMoveOnly — bot.executeMove SOLO ejecuta UCIs presentes en chess.moves({verbose:true})', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Número de aperturas a jugar antes del bot move (varía la posición).
        fc.integer({ min: 0, max: 10 }),
        // Seeds para escoger qué movimiento legal jugar en cada apertura.
        fc.array(fc.nat({ max: 10_000 }), { minLength: 0, maxLength: 10 }),
        async (numOpenings, seedArr) => {
          // Posición arbitraria: jugar N movimientos legales desde la posición inicial.
          const chess = new Chess();
          for (let i = 0; i < numOpenings; i++) {
            const legalMoves = chess.moves();
            if (legalMoves.length === 0) break;
            const idx = (seedArr[i] ?? 0) % legalMoves.length;
            // biome-ignore lint/style/noNonNullAssertion: idx mod len is in-bounds
            chess.move(legalMoves[idx]!);
          }

          // Si ya no hay movimientos legales (mate/stalemate), el bot retorna early
          // sin invocar applyMove — saltar este run (no aplica la invariante).
          if (chess.moves().length === 0) return;

          const manager = makeMockManager(chess);
          const bot = new ChessBot(asManager(manager), {
            chessBotDelayMinMs: BOT_DELAY_MIN,
            chessBotDelayMaxMs: BOT_DELAY_MAX,
          });

          // Schedule + flush timers para disparar executeMove.
          bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
          await vi.advanceTimersByTimeAsync(BOT_DELAY_MAX + 1);

          // Sanity: applyMove se invocó exactamente UNA vez (rules out vacuous pass donde
          // el bot ni siquiera llegó a ejecutar — e.g., timer no avanzó suficiente).
          expect(manager.applyMove).toHaveBeenCalledTimes(1);

          // Capturar el UCI que el bot decidió.
          const [callDuelId, callAddress, uci] = manager.applyMove.mock.calls[0] as readonly [
            bigint,
            `0x${string}`,
            string,
          ];

          // Sanity: argumentos básicos correctos.
          expect(callDuelId).toBe(DUEL_ID);
          expect(callAddress).toBe(BOT_ADDRESS);

          // Invariant: el UCI elegido por el bot está en la lista de UCIs legales.
          // Construimos la lista IGUAL que lo hace el SUT (`from + to + (promotion ?? '')`)
          // para que el match sea exacto y robusto contra refactors que cambien el formato.
          const legalUcis = chess
            .moves({ verbose: true })
            .map((m) => m.from + m.to + (m.promotion ?? ''));
          expect(legalUcis).toContain(uci);
        },
      ),
      { numRuns: 25 },
    );
  });
});
