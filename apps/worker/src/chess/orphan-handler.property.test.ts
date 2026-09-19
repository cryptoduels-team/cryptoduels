/**
 * Property-based invariants for OrphanHandler — §1 of `docs/constitutions/CHESS-CONSTITUTION.md`.
 * fast-check 4.7. 2 INV-X / 2 it() blocks.
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import type { ChessGameManager } from './game-manager.js';
import { OrphanHandler } from './orphan-handler.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

// ─── Helpers ──────────────────────────────────────────────────────────────

const DUEL_ID = 1n;
const GRACE_MS = 30_000;

interface MockManager {
  activeGameIds: ReturnType<typeof vi.fn>;
  getGame: ReturnType<typeof vi.fn>;
  handleResign: ReturnType<typeof vi.fn>;
  handleDrawOffer: ReturnType<typeof vi.fn>;
  handleDrawAccept: ReturnType<typeof vi.fn>;
}

function makeMockManager(): MockManager {
  const game = {
    duelId: DUEL_ID,
    whiteAddress: PLAYER_A,
    blackAddress: PLAYER_B,
    status: 'active' as const,
  };
  return {
    activeGameIds: vi.fn().mockReturnValue([DUEL_ID]),
    getGame: vi.fn().mockReturnValue(game),
    handleResign: vi.fn(),
    handleDrawOffer: vi.fn(),
    handleDrawAccept: vi.fn(),
  };
}

/** Cast helper — el SUT sólo consume las 5 funciones de MockManager. */
function asManager(m: MockManager): ChessGameManager {
  return m as unknown as ChessGameManager;
}

describe('OrphanHandler · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-OrphanGraceCancelOnReconnect ──────────────────────────────────
  //
  // Si un jugador se reconecta ANTES de que expire el grace timer, el timer se cancela
  // y NO se dispara `manager.handleResign`. Aún tras avanzar el reloj más allá del grace,
  // ningún side-effect se produce.
  //
  // Why it matters: fund safety — un jugador que pierde la conexión brevemente (lag,
  // refresh) NO debe ser declarado en forfeit. Si este invariante falla, jugadores
  // legítimos podrían perder partidas (y dinero) por desconexiones cortas.

  it('INV-OrphanGraceCancelOnReconnect — reconnect ANTES de graceMs cancela timer (no forfeit ni draw)', async () => {
    await fc.assert(
      fc.asyncProperty(
        // reconnectAfterMs ∈ [0, graceMs - 1] — strictly antes del grace expiry.
        fc.integer({ min: 0, max: GRACE_MS - 1 }),
        async (reconnectAfterMs) => {
          const manager = makeMockManager();
          const handler = new OrphanHandler(asManager(manager), GRACE_MS);

          handler.handleDisconnect(PLAYER_A);

          // Sanity: el SUT realmente registró el disconnect — handleDisconnect llama
          // a activeGameIds() para resolver el duelId del jugador. Sin esta assertion,
          // un mock que retornara `[]` haría el test pass vacuously.
          expect(manager.activeGameIds).toHaveBeenCalled();

          // Avanzar el reloj reconnectAfterMs (todavía dentro del grace).
          await vi.advanceTimersByTimeAsync(reconnectAfterMs);

          // Sanity: aún dentro del grace, no se ha disparado nada.
          expect(manager.handleResign).not.toHaveBeenCalled();
          expect(manager.handleDrawOffer).not.toHaveBeenCalled();

          // Reconectar — debe cancelar el timer.
          handler.handleReconnect(PLAYER_A);

          // Avanzar BIEN más allá del grace (2× para ser exhaustivos).
          await vi.advanceTimersByTimeAsync(GRACE_MS * 2);

          // Invariant 1: handleResign NUNCA se invocó (timer cancelado).
          expect(manager.handleResign).not.toHaveBeenCalled();

          // Invariant 2: tampoco se disparó el flujo de draw (no era both-disconnected).
          expect(manager.handleDrawOffer).not.toHaveBeenCalled();
          expect(manager.handleDrawAccept).not.toHaveBeenCalled();
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-OrphanBothDisconnectedDraw ────────────────────────────────────
  //
  // Si AMBOS jugadores de la misma partida están en el mapa `disconnected` cuando expira
  // el grace timer del primero, la partida resuelve como DRAW (handleDrawOffer +
  // handleDrawAccept invocados), NO como forfeit unilateral.
  //
  // Why it matters: fund safety — si ambos jugadores se desconectan, sería injusto
  // declarar ganador a quien estaba "más reciente" en su última conexión. La política
  // documentada es resolver como empate. Sin esta cota, un jugador podría aprovechar
  // el orden temporal para forzar un win artificial.

  it('INV-OrphanBothDisconnectedDraw — ambos desconectados al expirar grace → draw, no forfeit', async () => {
    await fc.assert(
      fc.asyncProperty(
        // staggerMs ∈ [0, graceMs - 1] — el segundo disconnect ocurre dentro del grace
        // del primero (caso "ambos están desconectados al expirar grace de A").
        fc.integer({ min: 0, max: GRACE_MS - 1 }),
        async (staggerMs) => {
          const manager = makeMockManager();
          const handler = new OrphanHandler(asManager(manager), GRACE_MS);

          // Player A se desconecta primero.
          handler.handleDisconnect(PLAYER_A);
          await vi.advanceTimersByTimeAsync(staggerMs);

          // Player B se desconecta dentro del grace de A.
          handler.handleDisconnect(PLAYER_B);

          // Sanity: aún dentro del grace de A, nada disparado.
          expect(manager.handleResign).not.toHaveBeenCalled();
          expect(manager.handleDrawOffer).not.toHaveBeenCalled();

          // Avanzar al grace expiry de A (relativo: aún quedaban GRACE_MS - staggerMs).
          await vi.advanceTimersByTimeAsync(GRACE_MS - staggerMs);

          // Invariant 1: NO se disparó forfeit (handleResign nunca invocado).
          expect(manager.handleResign).not.toHaveBeenCalled();

          // Invariant 2: el flujo de draw se disparó exactamente una vez.
          expect(manager.handleDrawOffer).toHaveBeenCalledTimes(1);
          expect(manager.handleDrawAccept).toHaveBeenCalledTimes(1);

          // Avanzar más tiempo para verificar que el timer de B (cancelado por la rama
          // "ambos disconnected") NO produce side-effects extra.
          await vi.advanceTimersByTimeAsync(GRACE_MS * 2);

          // Invariant 3: handleResign sigue sin invocarse después del timer de B.
          expect(manager.handleResign).not.toHaveBeenCalled();
          // Invariant 4: handleDrawOffer/Accept siguen exactamente una vez (no duplicados).
          expect(manager.handleDrawOffer).toHaveBeenCalledTimes(1);
          expect(manager.handleDrawAccept).toHaveBeenCalledTimes(1);
        },
      ),
      { numRuns: 25 },
    );
  });
});
