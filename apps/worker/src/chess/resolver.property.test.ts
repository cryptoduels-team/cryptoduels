/**
 * Property-based invariants for ChessResolver — §1 of `docs/constitutions/CHESS-CONSTITUTION.md`.
 * fast-check 4.7. 1 INV-X / 1 it() block.
 *
 * Nota: el feature crítico del resolver (retry exponencial + winner-index lookup) ya está
 * cubierto por example tests en `resolver.test.ts`. La invariante profunda que aporta
 * property es la idempotencia del skip: una vez la duel NO está en estado ACTIVE, ningún
 * camino interno puede llamar al duelCreator (prevención de double-payout en event replay).
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import type { DuelCreator } from '../duels/creator.js';
import type { DuelStateManager } from '../duels/state.js';
import type { DrawSeedService } from './resolver.js';
import { ChessResolver } from './resolver.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

// ─── Helpers ──────────────────────────────────────────────────────────────

const DUEL_ID = 1n;

interface MockCreator {
  resolveSkillDuel: ReturnType<typeof vi.fn>;
  requestDrawSeed: ReturnType<typeof vi.fn>;
  resolveDrawSeed: ReturnType<typeof vi.fn>;
}

interface MockState {
  getDuel: ReturnType<typeof vi.fn>;
  setPendingDrawSeed: ReturnType<typeof vi.fn>;
  getPendingDrawSeed: ReturnType<typeof vi.fn>;
  clearPendingDrawSeed: ReturnType<typeof vi.fn>;
  getAllPendingDrawSeeds: ReturnType<typeof vi.fn>;
  getActiveDuels: ReturnType<typeof vi.fn>;
  pendingDrawSeedCount: number;
}

function makeMockCreator(): MockCreator {
  return {
    resolveSkillDuel: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
    requestDrawSeed: vi.fn().mockResolvedValue(undefined),
    resolveDrawSeed: vi.fn().mockResolvedValue(undefined),
  };
}

function makeMockState(status: string): MockState {
  return {
    getDuel: vi.fn().mockReturnValue({
      duelId: DUEL_ID.toString(),
      player1: PLAYER_A,
      player2: PLAYER_B,
      status,
    }),
    setPendingDrawSeed: vi.fn(),
    getPendingDrawSeed: vi.fn().mockResolvedValue(undefined),
    clearPendingDrawSeed: vi.fn(),
    getAllPendingDrawSeeds: vi.fn().mockReturnValue([]),
    getActiveDuels: vi.fn().mockReturnValue([]),
    pendingDrawSeedCount: 0,
  };
}

/** Cast helpers — el SUT consume sólo las funciones declaradas en cada interface. */
function asCreator(c: MockCreator): DuelCreator {
  return c as unknown as DuelCreator;
}
function asState(s: MockState): DuelStateManager {
  return s as unknown as DuelStateManager;
}

function mockDrawSeedService(): DrawSeedService {
  return {
    requestDrawSeed: vi.fn().mockResolvedValue(undefined),
    resolveDrawSeed: vi.fn().mockResolvedValue(undefined),
    resumePendingDraw: vi.fn().mockResolvedValue(undefined),
  };
}

describe('ChessResolver · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-ResolverIdempotentSkipNonActive ──────────────────────────────
  //
  // Para CUALQUIER duel.status ≠ 'ACTIVE', `resolver.resolve(result)` es no-op respecto
  // al duelCreator: ni `resolveSkillDuel` ni `requestDrawSeed` se invocan, sin
  // importar si `result.winner` es address (camino win) o null (camino draw).
  //
  // Why it matters: fund safety — el listener puede re-emitir eventos durante reconexión
  // o reorg, lo que dispara `resolve()` para una duel ya resuelta on-chain. Si el guard
  // no es absoluto, el operator firma una segunda transacción de payout: en el mejor
  // caso revierte (gas perdido + alarmas falsas); en el peor caso, si el contrato no
  // tuviera idempotencia perfecta, se duplicaría el premio.

  it('INV-ResolverIdempotentSkipNonActive — duel.status ≠ ACTIVE → no-op (sin llamadas a creator)', async () => {
    const svc = mockDrawSeedService();

    await fc.assert(
      fc.asyncProperty(
        // Pool exhaustivo de estados non-ACTIVE que el DuelStateManager puede reportar.
        fc.constantFrom('RESOLVED', 'CREATED', 'ESCROWED', 'CANCELLED', 'EXPIRED', 'PENDING'),
        async (nonActiveStatus) => {
          const creator = makeMockCreator();
          const state = makeMockState(nonActiveStatus);
          const resolver = new ChessResolver(asCreator(creator), asState(state), svc);

          // Probar AMBOS caminos en el mismo property body — ningún camino debe llamar
          // al creator cuando el guard skip-non-active está activo.

          // Camino win.
          await resolver.resolve({
            duelId: DUEL_ID,
            winner: PLAYER_A,
            reason: 'checkmate',
            replayLog: [],
          });

          // Camino draw.
          await resolver.resolve({
            duelId: DUEL_ID,
            winner: null,
            reason: 'stalemate',
            replayLog: [],
          });

          // Sanity: el state SE consultó dos veces (rules out vacuous pass donde el SUT
          // no llegó a llamar getDuel — e.g., si fallara en una validación previa).
          expect(state.getDuel).toHaveBeenCalledTimes(2);

          // Invariant 1: ningún camino on-chain disparado por el resolver.
          expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
          expect(svc.requestDrawSeed).not.toHaveBeenCalled();
        },
      ),
      { numRuns: 25 },
    );
  });
});
