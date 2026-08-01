/**
 * Saga Given steps — duel lifecycle setup.
 */

import { Given } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { addr, getOrCreate, toDuelLifecycleStatus } from './helpers.js';


Given(
  /^un jugador "([^"]*)" con saldo = (\d+)$/,
  function (this: BDDWorld, pid: string, balance: number) {
    const a = getOrCreate(this, pid);
    this.state.redisKeys.set(a, `balance:${balance}`);
  },
);

Given(
  /^el jugador selecciona gameType = (\d+) y tier = (\d+)$/,
  function (this: BDDWorld, gameType: number, tierId: number) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000042', '', gameType, tierId, 2_000_000n);
    } else {
      this.state.duel.gameType = gameType;
      this.state.duel.tierId = tierId;
    }
  },
);

Given(
  /^un jugador "([^"]*)" invocó createDuel\(\)$/,
  function (this: BDDWorld, pid: string) {
    getOrCreate(this, pid);
    const p1 = addr(this, pid);
    this.createDuel(p1, '', 4, 1, 2_000_000n);
  },
);

Given(
  /^el matchmaking encontró "([^"]*)" como opponent$/,
  function (this: BDDWorld, opp: string) {
    if (this.state.duel) {
      this.state.duel.player2 = getOrCreate(this, opp);
    }
  },
);

Given(
  /^el opponent "([^"]*)" está desconectado de WS$/,
  function (this: BDDWorld, _opp: string) {
    this.state.notifications.push({ type: 'disconnect', payload: { player: _opp } });
  },
);

Given(/^no hay opponent disponible en TIER_\d+$/, function (this: BDDWorld) {
});

Given(
  /^el vault tiene saldo insuficiente para payout$/,
  function (this: BDDWorld) {
    this.state.saga.errors.push('VAULT_INSUFFICIENT_LIQUIDITY');
  },
);

Given(
  /^un jugador "([^"]*)" con inDuel = true$/,
  function (this: BDDWorld, pid: string) {
    getOrCreate(this, pid);
    this.state.inDuelState.locked = true;
  },
);

Given(
  /^la saga ejecutó: approve ?, escrow ?. notify-match ? \(WS error\)$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow');
    this.state.saga.errors.push('notify-match: WS error');
  },
);

Given(
  /^la saga falló en step "([^"]*)" por timeout de WS \((\d+)er intento\)$/,
  function (this: BDDWorld, _step: string, attempt: number) {
    this.state.saga.retries = attempt;
  },
);

Given(
  /^la saga falló (\d+) veces en step "([^"]*)"(?: \(WS no disponible\))?$/,
  function (this: BDDWorld, count: number, _step: string) {
    this.state.saga.retries = count;
  },
);

Given(
  /^un duelo en estado (\w+)(?:\(.*?\))?$/,
  function (this: BDDWorld, status: string) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', 4, 1, 2_000_000n);
    }
    this.state.duel!.status = toDuelLifecycleStatus(status);
  },
);

Given(
  /^el duelo \{ duelId: "([^"]*)", player1: "([^"]*)", player2: "([^"]*)", gameType: (\d+), tierId: (\d+), entryAmount: (\d+) \}$/,
  function (
    this: BDDWorld,
    _id: string,
    p1: string,
    p2: string,
    gameType: number,
    tierId: number,
    entryAmount: number,
  ) {
    this.createDuel(getOrCreate(this, p1), getOrCreate(this, p2), gameType, tierId, BigInt(entryAmount));
  },
);

Given(
  /^ambos enviaron el mismo número de pongs \(ej: (\d+)-(\d+)\)$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
  },
);

Given(
  /^un jugador "([^"]*)" creó duelo WAITING hace (\d+)s$/,
  function (this: BDDWorld, pid: string, _seconds: number) {
    getOrCreate(this, pid);
    this.createDuel(addr(this, pid), '', 4, 1, 2_000_000n, DuelLifecycleStatus.WAITING);
  },
);

Given(
  /^on-chain vault dice que "([^"]*)" inDuel = true$/,
  function (this: BDDWorld, pid: string) {
    getOrCreate(this, pid);
    this.state.inDuelState.locked = true;
    this.state.inDuelState.source = 'on-chain';
  },
);

Given(
  /^un duelo WAITING creado hace (\d+) segundos sin opponent$/,
  function (this: BDDWorld, _seconds: number) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000003', '', 4, 1, 2_000_000n, DuelLifecycleStatus.WAITING);
    }
  },
);

Given(
  /^un duelo CANCELLED \(cancelado hace (\d+) min\)$/,
  function (this: BDDWorld, _minutes: number) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000004', '0x0000000000000000000000000000000000000005', 4, 1, 2_000_000n, DuelLifecycleStatus.CANCELLED);
    }
    this.state.vrf.lateCallback = true;
  },
);

Given(
  /^Redis tiene inDuel\("([^"]*)"\) = false \(desincronizado\)$/,
  function (this: BDDWorld, _pid: string) {
    this.state.inDuelState.syncDiscrepancy = true;
  },
);

Given(
  /^un duelo DUEL-ABC en estado (\w+)$/,
  function (this: BDDWorld, status: string) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000006', '0x0000000000000000000000000000000000000007', 4, 1, 2_000_000n);
    }
    this.state.duel!.status = toDuelLifecycleStatus(status);
  },
);

Given(
  /^un duelo ACTIVE DUEL-XYZ$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000008', '0x0000000000000000000000000000000000000009', 4, 1, 2_000_000n, DuelLifecycleStatus.ACTIVE);
    }
  },
);

Given(
  /^un duelo Pong activo ENTRE "([^"]*)" \(P1\) Y "([^"]*)" \(P2\)$/,
  function (this: BDDWorld, p1: string, p2: string) {
    if (!this.state.duel) {
      this.createDuel(addr(this, p1), addr(this, p2), 4, 1, 2_000_000n, DuelLifecycleStatus.ACTIVE);
    }
  },
);

Given(
  /^P1 envió (\d+) pong messages, P2 envió (\d+) pong messages$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
  },
);

Given(
  /^P1 envió (\d+) pongs, P2 envió (\d+) pongs$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
  },
);

Given(
  /^un duelo DUEL-ABC en estado CANCELLED \(cancelado hace (\d+) min\)$/,
  function (this: BDDWorld, _minutes: number) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000010', '0x0000000000000000000000000000000000000011', 4, 1, 2_000_000n, DuelLifecycleStatus.CANCELLED);
    }
    this.state.vrf.lateCallback = true;
  },
);

Given(
  /^un duelo ACTIVE \(juego en curso\)$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000012', '0x0000000000000000000000000000000000000013', 4, 1, 2_000_000n, DuelLifecycleStatus.ACTIVE);
    }
  },
);

Given(
  /^un duelo WAITING creado por "([^"]*)" \(sin opponent aún\)$/,
  function (this: BDDWorld, pid: string) {
    this.createDuel(addr(this, pid), '', 4, 1, 2_000_000n, DuelLifecycleStatus.WAITING);
  },
);

Given(
  /^un duelo WAITING creado por "([^"]*)" hace (\d+)s \(timeout expirado\)$/,
  function (this: BDDWorld, _pid: string, _seconds: number) {
    if (!this.state.duel) {
      this.createDuel('0x0000000000000000000000000000000000000014', '', 4, 1, 2_000_000n, DuelLifecycleStatus.WAITING);
    }
  },
);

Given(
  /^el opponent "([^"]*)" se desconectó de WS hace (\d+) segundos$/,
  function (this: BDDWorld, _opp: string, _seconds: number) {
    this.state.notifications.push({ type: 'disconnect', payload: { player: _opp } });
  },
);

Given(
  /^el jugador "([^"]*)" tiene (\d+)\+ cancelaciones por timeout$/,
  function (this: BDDWorld, _pid: string, _count: number) {
    this.state.cancellation.maxRetriesExhausted = true;
  },
);
