/**
 * Additional Given steps — duel lifecycle coverage.
 *
 * Production-first: uses testCapa1 for setup.
 * NO BDD fallback — throws if testCapa1 not available for production steps.
 * Pure state setup (no business logic) steps remain BDD-compatible.
 */

import { Given } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { addr, getOrCreate } from './helpers.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Ensure a duel exists in both BDD state and TestableDuelState with the given status.
 * Creates one if none exists.
 */
function ensureDuel(
  this: BDDWorld,
  status: DuelLifecycleStatus,
  duelIdOverride?: string,
  p1Override?: string,
  p2Override?: string,
): void {
  const scenario = this.state.scenario;
  const { duelState } = requireCapa1.call(this);
  const duel = this.state.duel;

  // Create BDD duel if missing
  if (!duel) {
    this.createDuel(
      p1Override ?? '0x00000000000000000000000000000000000000ff',
      p2Override ?? '0x0000000000000000000000000000000000000010',
      4,
      1,
      2_000_000n,
      status,
    );
    return;
  }

  // Production: register if missing in TestableDuelState
  const existing = duelState.getDuel(duel.duelId);
  if (!existing) {
    scenario?.addDuel(
      duel.duelId,
      p1Override ? (p1Override as `0x${string}`) : (duel.player1 as `0x${string}`),
      p2Override ? (p2Override as `0x${string}`) : (duel.player2 as `0x${string}`),
      4 as GameType,
      1,
      2_000_000n,
    );
  }

  // Set the production status
  scenario?.setDuelStatus(duel.duelId, status);
}

function requireCapa1(this: BDDWorld) {
  const capa1 = this.state.testCapa1;
  if (!capa1 || !capa1.duelState) {
    throw new Error(
      'testCapa1.duelState not available — '
      + 'did you forget the @capa1 / @bdd tag or was bootBDDWorker() not called?',
    );
  }
  return {
    duelState: capa1.duelState,
  };
}

// ── Production setup steps ────────────────────────────────────────────────

Given(
  /^un jugador "([^"]*)" con inDuel = true \(duelo activo en vault\)\s*$/,
  function (this: BDDWorld, pid: string) {
    getOrCreate(this, pid);
    ensureDuel.call(this, DuelLifecycleStatus.ACTIVE);
  },
);

Given(
  /^un jugador "([^"]*)" con inDuel = true \(duelo DUEL-ABC activo\)\s*$/,
  function (this: BDDWorld, _pid: string) {
    ensureDuel.call(this, DuelLifecycleStatus.ACTIVE);
  },
);

Given(
  /^un jugador "([^"]*)" con inDuel = true en Redis$/,
  function (this: BDDWorld, _pid: string) {
    ensureDuel.call(this, DuelLifecycleStatus.ACTIVE);
  },
);

Given(
  /^un jugador "([^"]*)" con inDuel = true desde hace (\d+) horas$/,
  function (this: BDDWorld, _pid: string, _hours: number) {
    ensureDuel.call(this, DuelLifecycleStatus.ACTIVE);
  },
);

Given(
  /^el duelo DUEL-ABC fue resuelto on-chain \(DuelResolved event\)$/,
  function (this: BDDWorld) {
    ensureDuel.call(this, DuelLifecycleStatus.RESOLVED);
  },
);

Given(
  /^el duelo fue cancelado on-chain \(DuelCancelled event\)$/,
  function (this: BDDWorld) {
    ensureDuel.call(this, DuelLifecycleStatus.CANCELLED);
  },
);

Given(
  /^el duelo DUEL-ABC está en estado ACTIVE \(sin resolver\)$/,
  function (this: BDDWorld) {
    ensureDuel.call(this, DuelLifecycleStatus.ACTIVE);
  },
);

Given(
  /^un duelo en estado MATCHED \(listo para iniciar\)$/,
  function (this: BDDWorld) {
    ensureDuel.call(this, DuelLifecycleStatus.MATCHED);
  },
);

Given(
  /^un duelo en estado RESOLVED \(ya resuelto\)$/,
  function (this: BDDWorld) {
    ensureDuel.call(this, DuelLifecycleStatus.RESOLVED);
  },
);

Given(
  /^un duelo en estado ACTIVE \(juego en progreso\)$/,
  function (this: BDDWorld) {
    const scenario = this.state.scenario;
    const { duelState } = requireCapa1.call(this);
    const duel = this.state.duel;
    if (duel) {
      // Also register in TestableDuelState if missing
      const existing = duelState.getDuel(duel.duelId);
      if (!existing) {
        scenario?.addDuel(
          duel.duelId,
          duel.player1 as `0x${string}`,
          duel.player2 as `0x${string}`,
          4,
          1,
          2_000_000n,
        );
      }
      scenario?.setDuelStatus(duel.duelId, 'ACTIVE');
    }
  },
);

Given(
  /^un duelo en estado WAITING \(creado pero sin opponent\)$/,
  function (this: BDDWorld) {
    ensureDuel.call(this, DuelLifecycleStatus.WAITING);
  },
);

Given(
  /^un jugador "([^"]*)" invocó createDuel\(\) con fee (\d+)$/,
  function (this: BDDWorld, pid: string, _fee: number) {
    getOrCreate(this, pid);
    this.createDuel(addr(this, pid), '', 4, 1, 2_000_000n);
  },
);

Given(
  /^el VRF seed fue consumido on-chain$/,
  function (this: BDDWorld) {
    const scenario = this.state.scenario;
    const { duelState } = requireCapa1.call(this);
    const duel = this.state.duel;
    if (duel) {
      scenario?.setDuelStatus(duel.duelId, 'ACTIVE');
    }
  },
);

Given(
  /^un duelo Pong activo ENTRE P1 Y P2$/,
  function (this: BDDWorld) {
    ensureDuel.call(this, DuelLifecycleStatus.ACTIVE);
  },
);

Given(
  /^el VRF callback aún NO fue procesado$/,
  function (this: BDDWorld) {
    // Already production: status is ACTIVE, VRF not yet resolved
  },
);

Given(
  /^el jugador "([^"]*)" tiene (\d+)\+ cancelaciones por timeout$/,
  function (this: BDDWorld, _pid: string, _count: number) {
    this.state.cancellation.maxRetriesExhausted = true;
  },
);

Given(
  /^el matchmaking encuentra opponent "([^"]*)" en cola TIER_(\d+)$/,
  function (this: BDDWorld, opp: string, _tier: string) {
    if (this.state.duel) {
      this.state.duel.player2 = getOrCreate(this, opp);
    }
  },
);