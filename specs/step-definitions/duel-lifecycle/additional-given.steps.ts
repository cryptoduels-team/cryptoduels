/**
 * Additional Given steps — duel lifecycle coverage.
 */

import { Given } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { addr, getOrCreate } from './helpers.js';


Given(
  /^un jugador "([^"]*)" con inDuel = true \(duelo activo en vault\)\s*$/,
  function (this: BDDWorld, pid: string) {
    getOrCreate(this, pid);
    this.state.inDuelState.locked = true;
  },
);

Given(
  /^un jugador "([^"]*)" con inDuel = true \(duelo DUEL-ABC activo\)\s*$/,
  function (this: BDDWorld, _pid: string) {
    this.state.inDuelState.locked = true;
  },
);

Given(
  /^un jugador "([^"]*)" con inDuel = true en Redis$/,
  function (this: BDDWorld, _pid: string) {
    this.state.inDuelState.locked = true;
  },
);

Given(
  /^un jugador "([^"]*)" con inDuel = true desde hace (\d+) horas$/,
  function (this: BDDWorld, _pid: string, _hours: number) {
    this.state.inDuelState.locked = true;
  },
);

Given(
  /^el duelo DUEL-ABC fue resuelto on-chain \(DuelResolved event\)$/,
  function (this: BDDWorld) {
  },
);

Given(
  /^el duelo fue cancelado on-chain \(DuelCancelled event\)$/,
  function (this: BDDWorld) {
  },
);

Given(
  /^el worker crash \(proceso muere\)$/,
  function (this: BDDWorld) {
  },
);

Given(
  /^el duelo fue resuelto on-chain pero el worker no procesó el callback \(RPC error\)$/,
  function (this: BDDWorld) {
  },
);

Given(
  /^el duelo DUEL-ABC está en estado ACTIVE \(sin resolver\)$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000020', '0x0000000000000000000000000000000000000021', 4, 1, 2_000_000n, DuelLifecycleStatus.ACTIVE);
    }
  },
);

Given(
  /^un duelo en estado MATCHED \(listo para iniciar\)$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000022', '0x0000000000000000000000000000000000000023', 4, 1, 2_000_000n, DuelLifecycleStatus.MATCHED);
    }
  },
);

Given(
  /^un duelo en estado RESOLVED \(ya resuelto\)$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000024', '0x0000000000000000000000000000000000000025', 4, 1, 2_000_000n, DuelLifecycleStatus.RESOLVED);
    }
  },
);

Given(
  /^un duelo en estado ACTIVE \(juego en progreso\)$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000026', '0x0000000000000000000000000000000000000027', 4, 1, 2_000_000n, DuelLifecycleStatus.ACTIVE);
    }
  },
);

Given(
  /^un duelo en estado WAITING \(creado pero sin opponent\)$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000028', '', 4, 1, 2_000_000n, DuelLifecycleStatus.WAITING);
    }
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
  },
);

Given(
  /^un duelo Pong activo ENTRE P1 Y P2$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000030', '0x0000000000000000000000000000000000000031', 4, 1, 2_000_000n, DuelLifecycleStatus.ACTIVE);
    }
  },
);

Given(
  /^el VRF callback aún NO fue procesado$/,
  function (this: BDDWorld) {
    this.state.vrf.processed = false;
  },
);

Given(
  /^el worker intenta leer evento DuelResolved on-chain$/,
  function (this: BDDWorld) {
  },
);

Given(
  /^el jugador "([^"]*)" tiene (\d+)\+ cancelaciones por timeout$/,
  function (this: BDDWorld, _pid: string, _count: number) {
  },
);

Given(
  /^la saga ejecutó: approve, escrow, notify-match fallido \(WS error\)$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow');
    this.state.saga.errors.push('notify-match: WS error');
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
