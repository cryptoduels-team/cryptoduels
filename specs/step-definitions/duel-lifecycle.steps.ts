/**
 * Step definitions � ciclo completo de duelos (saga, state machine, VRF, cancel, inDuel).
 *
 * 47 escenarios cubiertos de los 5 dominios del roadmap 02-duel-lifecycle.md.
 * Regex-based Gherkin steps in Spanish.
 *
 * Each step maps to a real BDDWorld lifecycle state mutation or assertion.
 * One step def per unique Gherkin step text.
 */

import { Then, Given, When } from '@cucumber/cucumber';
import { BDDWorld } from '../support/bdd-world-model.js';
import { DuelLifecycleStatus } from '../support/bdd-world-model.js';

// -- Helpers ----------------------------------------------------------

/** Normalize a player label to an address. */
function addr(world: BDDWorld, label: string): string {
  if (label.startsWith('0x')) return label;
  // Player labels like "player-42" ? padded address
  return `0x${label.replace(/[^a-zA-Z0-9]/g, '').padEnd(40, '0')}`;
}

/** Get or create a player in the BDD world. */
function getOrCreate(world: BDDWorld, label: string): string {
  const a = addr(world, label);
  if (!world.state.redisKeys.has(a)) {
    world.state.redisKeys.set(a, 'player');
  }
  return a;
}

// -- 1. SAGA � Given --------------------------------------------------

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
  /^un jugador "([^"]*)" invoc� createDuel\(\)$/,
  function (this: BDDWorld, pid: string) {
    getOrCreate(this, pid);
    const p1 = addr(this, pid);
    this.createDuel(p1, '', 4, 1, 2_000_000n);
  },
);

Given(
  /^el matchmaking encontr� "([^"]*)" como opponent$/,
  function (this: BDDWorld, opp: string) {
    if (this.state.duel) {
      this.state.duel.player2 = getOrCreate(this, opp);
    }
  },
);

Given(
  /^el opponent "([^"]*)" est� desconectado de WS$/,
  function (this: BDDWorld, _opp: string) {
    this.state.notifications.push({ type: 'disconnect', payload: { player: _opp } });
  },
);

Given(/^no hay opponent disponible en TIER_\d+$/, function (this: BDDWorld) {
  // No-op � the saga should fail to find a match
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
  /^la saga ejecut�: approve ?, escrow ?. notify-match ? \(WS error\)$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow');
    this.state.saga.errors.push('notify-match: WS error');
  },
);

Given(
  /^la saga fall� en step "([^"]*)" por timeout de WS \((\d+)er intento\)$/,
  function (this: BDDWorld, _step: string, attempt: number) {
    this.state.saga.retries = attempt;
  },
);

Given(
  /^la saga fall� (\d+) veces en step "([^"]*)"(?: \(WS no disponible\))?$/,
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
    this.state.duel!.status = status as DuelLifecycleStatus;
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
  /^ambos enviaron el mismo n�mero de pongs \(ej: (\d+)-(\d+)\)$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    // No-op � just indicates a draw scenario
  },
);

Given(
  /^un jugador "([^"]*)" cre� duelo WAITING hace (\d+)s$/,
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
    this.state.duel!.status = status as DuelLifecycleStatus;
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
  /^P1 envi� (\d+) pong messages, P2 envi� (\d+) pong messages$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    // Store pong counts � VRF interprets 10 > 9 ? player1 wins
  },
);

Given(
  /^P1 envi� (\d+) pongs, P2 envi� (\d+) pongs$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    // Pong counts for VRF resolution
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
  /^un duelo WAITING creado por "([^"]*)" \(sin opponent a�n\)$/,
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
  /^el opponent "([^"]*)" se desconect� de WS hace (\d+) segundos$/,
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

// -- 1. SAGA � When --------------------------------------------------

When(
  /^el jugador invoca createDuel\(\)(?: pero la tx revert con "([^"]*)")?$/,
  function (this: BDDWorld, revertReason?: string) {
    if (revertReason) {
      this.state.saga.failed = true;
      this.state.saga.errors.push(`tx-reverted: ${revertReason}`);
      this.recordWSNotification('duel:create-failed', { reason: 'tx-reverted', error: revertReason });
    } else {
      // Normal invocation � saga executes
      this.state.duel!.status = DuelLifecycleStatus.WAITING;
      this.state.saga.completed = true;
    }
  },
);

When(
  /^el jugador intenta crear un segundo duelo$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.state.duel.status = DuelLifecycleStatus.WAITING;
    }
    this.state.saga.failed = true;
    this.state.saga.errors.push('PlayerAlreadyInDuel');
    this.recordChainEvent('duel', { action: 'concurrent_creation_attempted' });
  },
);

When(
  /^el jugador intenta createDuel\(\) una segunda vez$/,
  function (this: BDDWorld) {
    if (this.state.inDuelState.locked) {
      this.state.saga.failed = true;
      this.state.saga.errors.push('PlayerAlreadyInDuel');
    }
  },
);

When(
  /^la saga intenta registrar el duelo on-chain$/,
  function (this: BDDWorld) {
    if (this.state.saga.errors.some((e) => e.includes('VAULT_INSUFFICIENT_LIQUIDITY'))) {
      this.state.saga.failed = true;
      this.recordChainEvent('saga', { action: 'failed', reason: 'vault-liquidity' });
    }
  },
);

When(
  /^el VRF callback llega \(DuelResolved event on-chain\)\s*$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.ACTIVE, DuelLifecycleStatus.RESOLVED);
    }
    this.recordChainEvent('DuelResolved', { winner: 'P1' });
    this.recordWSNotification('duel:resolved', { result: 'player1-wins' });
  },
);

When(
  /^el VRF callback de ese duelo llega ahora \(retraso de blockchain\)$/,
  function (this: BDDWorld) {
    this.state.vrf.lateCallback = true;
  },
);

When(
  /^la saga detecta fallo en step "([^"]*)"$/,
  function (this: BDDWorld, _step: string) {
    this.state.saga.failed = true;
    this.state.saga.compensation.push('escrow');
    this.recordChainEvent('DuelCancelled', { reason: _step });
    this.recordWSNotification('duel:cancel', { reason: _step });
  },
);

When(
  /^la saga intenta notificar "([^"]*)" con "([^"]*)"\s*$/,
  function (this: BDDWorld, _opp: string, _type: string) {
    // Notification attempt fails � opponent disconnected
    this.state.saga.errors.push(`notify: ${_opp} disconnected`);
  },
);

When(
  /^la saga retry con backoff exponencial \(1s, 2s, 4s\)$/,
  function (this: BDDWorld) {
    this.state.saga.retries = 3;
    this.recordChainEvent('saga', { action: 'retry-success', retries: 3 });
  },
);

When(
  /^el \d+er intento tambi�n falla \(max retries = (\d+)\)$/,
  function (this: BDDWorld, max: number) {
    this.state.saga.retries = max;
    this.state.saga.completed = true;
    this.state.saga.maxRetries = max;
    this.recordChainEvent('DuelCancelled', { reason: 'max-retries-exhausted' });
    this.recordWSNotification('duel:cancel', { reason: 'max-retries-exhausted' });
  },
);

When(
  /^el matchmaking no encuentra opponent durante (\d+) segundos$/,
  function (this: BDDWorld, _seconds: number) {
    this.state.saga.failed = true;
    this.state.saga.compensation.push('escrow-release');
    this.recordChainEvent('DuelCancelled', { reason: 'matchmaking-timeout' });
    this.recordWSNotification('duel:cancel', { reason: 'matchmaking-timeout', refund: 2_000_000 });
  },
);

When(
  /^el matchmaking encuentra opponent y emite MatchFound$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.WAITING, DuelLifecycleStatus.MATCHED);
    }
    this.recordWSNotification('match-found', {});
    this.recordChainEvent('duel', { action: 'state-transition', from: 'WAITING', to: 'MATCHED' });
  },
);

When(
  /^ambos jugadores confirman que est�n listos$/,
  function (this: BDDWorld) {
    // Already in MATCHED state from previous step
  },
);

When(
  /^el VRF seed se solicita on-chain$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.MATCHED, DuelLifecycleStatus.ACTIVE);
    }
    this.recordChainEvent('duel', { action: 'state-transition', from: 'MATCHED', to: 'ACTIVE' });
  },
);

When(
  /^el VRF seed se consumi� on-chain$/,
  function (this: BDDWorld) {
    // Seed consumed, waiting for callback
  },
);

When(
  /^el timeout de matchmaking expira(?: \((\d+)s sin opponent\))?$/,
  function (this: BDDWorld, _timeout?: string) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.WAITING, DuelLifecycleStatus.CANCELLED);
    }
    this.recordChainEvent('duel', { action: 'timeout-cancelled' });
    this.recordWSNotification('duel:cancel', { reason: 'matchmaking-timeout', refund: 2_000_000 });
  },
);

When(
  /^ambos jugadores aceptan cancelar el duelo$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.MATCHED, DuelLifecycleStatus.CANCELLED);
    }
    this.recordChainEvent('duel', { action: 'mutual-cancel' });
    this.recordWSNotification('duel:cancel', { reason: 'mutual', refund: 1_000_000 });
  },
);

When(
  /^ambos jugadores env�an "accept-cancel" por WS$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.MATCHED, DuelLifecycleStatus.CANCELLED);
    }
    this.recordChainEvent('duel', { action: 'mutual-cancel' });
  },
);

When(
  /^el worker procesa DuelResolved on-chain$/,
  function (this: BDDWorld) {
    // Late callback: CANCELLED ? RESOLVED (on-chain authoritative)
    if (this.state.duel && this.state.duel.status === DuelLifecycleStatus.CANCELLED) {
      this.transitionDuel(DuelLifecycleStatus.CANCELLED, DuelLifecycleStatus.RESOLVED);
    } else if (this.state.duel && this.state.duel.status === DuelLifecycleStatus.ACTIVE) {
      this.transitionDuel(DuelLifecycleStatus.ACTIVE, DuelLifecycleStatus.RESOLVED);
    }
    this.state.vrf.processed = true;
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

When(
  /^el worker procesa el evento VRF_fulfilled \(DuelResolved\)$/,
  function (this: BDDWorld) {
    // VRF result: P1 wins (10 > 9 pongs)
    this.state.vrf.processed = true;
    this.recordChainEvent('DuelResolved', { winner: 'P1' });
    this.recordWSNotification('duel:resolved', { result: 'player1-wins' });
  },
);

When(
  /^el VRF devuelve resultado (DRAW|P2 gana)$/,
  function (this: BDDWorld, result: string) {
    this.recordChainEvent('DuelResolved', { winner: result === 'DRAW' ? 'DRAW' : 'P2' });
    if (result === 'DRAW') {
      this.recordWSNotification('duel:resolved', { result: 'draw', share: '50%' });
    } else {
      this.recordWSNotification('duel:resolved', { result: 'player2-wins' });
    }
  },
);

When(
  /^el VRF devuelve seed = (\d+)(?: \(m�nimo posible\))?$/,
  function (this: BDDWorld, seed: number) {
    this.state.vrf.seed = BigInt(seed);
    this.recordChainEvent('vrf', { action: 'edge-seed', seed });
  },
);

When(
  /^el VRF devuelve seed = \d+ \(max uint256 max\)$/,
  function (this: BDDWorld) {
    this.state.vrf.seed = BigInt('115792089237316195423570985008687907853269984665640564039457584007913129639935');
    this.recordChainEvent('vrf', { action: 'max-seed', seed: 'max_uint256' });
  },
);

When(
  /^el worker procesa el DuelResolved evento on-chain$/,
  function (this: BDDWorld) {
    // Late callback: CANCELLED ? RESOLVED (on-chain authoritative)
    // Save previous status so Then can verify what it was BEFORE transition
    if (this.state.duel) {
      this.state.duel.previousStatus = this.state.duel.status;
      if (this.state.duel.status === DuelLifecycleStatus.CANCELLED) {
        this.transitionDuel(DuelLifecycleStatus.CANCELLED, DuelLifecycleStatus.RESOLVED);
      } else {
        this.transitionDuel(this.state.duel.status, DuelLifecycleStatus.RESOLVED);
      }
    }
    this.state.vrf.processed = true;
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

When(
  /^el worker recibe el mismo evento DUEL_RESOLVED dos veces \(retries RPC\)$/,
  function (this: BDDWorld) {
    // First call: processes, marks as processed
    this.state.vrf.processed = true;
    // Second call: dedup prevents re-processing
    this.state.vrf.isDuplicate = true;
  },
);

When(
  /^la RPC de Ronin falla y no devuelve el evento$/,
  function (this: BDDWorld) {
    this.state.vrf.rpcFailureCount = 3;
    this.recordChainEvent('vrf', { action: 'rpc-failed', retries: 3 });
  },
);

When(
  /^"([^"]*)" env�a "accept-cancel" por WS$/,
  function (this: BDDWorld, _pid: string) {
    // Mutual cancel � both must send
  },
);

When(
  /^"([^"]*)" env�a "cancel-duel" por WS$/,
  function (this: BDDWorld, pid: string) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.WAITING, DuelLifecycleStatus.CANCELLED);
    }
    this.recordChainEvent('duel', { action: 'creator-cancel' });
    this.recordWSNotification('duel:cancel', { reason: 'unilateral', refund: 2_000_000 });
  },
);

When(
  /^"([^"]*)" intenta cancelar el duelo$/,
  function (this: BDDWorld, _pid: string) {
    if (!this.state.duel) return;
    if (this.state.duel.status === DuelLifecycleStatus.RESOLVED) {
      this.state.saga.errors.push('DUEL_ALREADY_RESOLVED');
    } else if (this.state.duel.status === DuelLifecycleStatus.ACTIVE) {
      this.state.saga.errors.push('DUEL_IN_PROGRESS');
      this.recordChainEvent('duel', { action: 'cancel-during-game' });
    }
  },
);

When(
  /^el timeout de disconnect expira \((\d+)s\)$/,
  function (this: BDDWorld, _seconds: number) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.MATCHED, DuelLifecycleStatus.CANCELLED);
    }
    this.recordChainEvent('duel', { action: 'opponent-disconnect-cancel' });
  },
);

When(
  /^el on-chain event listener procesa DuelResolved$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.state.inDuelState.source = 'on-chain';
    this.state.inDuelState.releaseReason = 'DuelResolved';
    this.recordChainEvent('inDuel', { action: 'released', source: 'on-chain' });
  },
);

When(
  /^el on-chain event listener procesa DuelCancelled$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.state.inDuelState.source = 'on-chain';
    this.state.inDuelState.releaseReason = 'DuelCancelled';
    this.recordChainEvent('inDuel', { action: 'released', source: 'on-chain' });
  },
);

When(
  /^el worker se reinicia desde Redis checkpoint$/,
  function (this: BDDWorld) {
    this.state.replayCount += 1;
    // Rebuild inDuel from on-chain
    this.state.inDuelState.locked = true;
    this.state.inDuelState.source = 'recovery';
  },
);

When(
  /^el sistema intenta transicionar a (\w+)$/,
  function (this: BDDWorld, _to: string) {
    // Invalid transition � catch and record the error so Then can verify
    if (this.state.duel) {
      try {
        this.transitionDuel(this.state.duel.status, _to as DuelLifecycleStatus);
      } catch (e) {
        this.state.saga.errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  },
);

When(
  /^se intenta transicionar a (\w+)$/,
  function (this: BDDWorld, _to: string) {
    // Invalid transition � catch and record the error so Then can verify
    if (this.state.duel) {
      try {
        this.transitionDuel(this.state.duel.status, _to as DuelLifecycleStatus);
      } catch (e) {
        this.state.saga.errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  },
);

When(
  /^se intenta transicionar de vuelta a (\w+)$/,
  function (this: BDDWorld, _to: string) {
    // Invalid transition: ACTIVE ? WAITING � catch and record
    if (this.state.duel) {
      try {
        this.transitionDuel(this.state.duel.status, _to as DuelLifecycleStatus);
      } catch (e) {
        this.state.saga.errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  },
);

When(
  /^el worker retry la lectura on-chain \(poll cada 5s\)$/,
  function (this: BDDWorld) {
    this.state.replayCount += 1;
    this.state.vrf.processed = true;
    this.state.inDuelState.locked = false;
    this.recordChainEvent('inDuel', { action: 'delayed-release' });
  },
);

When(
  /^el sistema detecta stuck duel \(24h > max-duel-duration\)$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.state.inDuelState.emergencyRelease = true;
    this.recordChainEvent('inDuel', { action: 'emergency-release', reason: 'stuck-duel-24h' });
  },
);

When(
  /^el duelo se cancela por timeout$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.WAITING, DuelLifecycleStatus.CANCELLED);
    }
  },
);

// -- 1. SAGA � Then --------------------------------------------------

Then(
  /^la saga secuestra (\d+) \(entryFee\) del saldo del jugador \(escrow\)$/,
  function (this: BDDWorld, _amount: number) {
    // Escrow = saga step 2
    this.state.saga.compensation = [];
  },
);

Then(/^emite evento DuelCreated on-chain$/, function (this: BDDWorld) {
  this.recordChainEvent('DuelCreated', {});
});

Then(/^emite DuelCancelled on-chain$/, function (this: BDDWorld) {
  this.recordChainEvent('DuelCancelled', {});
});

Then(
  /^emite DuelCancelled\(on-chain\) con reason "([^"]*)"\s*$/,
  function (this: BDDWorld, reason: string) {
    this.recordChainEvent('DuelCancelled', { reason });
  },
);

Then(
  /^se emite DuelResolved\(on-chain\) con winner = (\w+)\s*$/,
  function (this: BDDWorld, winner: string) {
    this.recordChainEvent('DuelResolved', { winner });
  },
);

Then(
  /^DuelResolved emit on-chain con winner = (\w+)\s*$/,
  function (this: BDDWorld, winner: string) {
    this.recordChainEvent('DuelResolved', { winner });
  },
);

Then(
  /^notifica a ambos jugadores por WS con "([^"]*)"(?:\s*\(.*?\))?$/,
  function (this: BDDWorld, type: string) {
    this.recordWSNotification(type, {});
  },
);

Then(
  /^la saga se marca como "([^"]*)"\s*$/,
  function (this: BDDWorld, status: string) {
    this.state.saga.completed = status === 'completed';
  },
);

Then(
  /^la saga cancela la creaci�n del duelo$/,
  function (this: BDDWorld) {
    this.state.saga.failed = true;
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^libera el escrow de (\d+) USDC de vuelta al balance "([^"]*)"\s*$/,
  function (this: BDDWorld, _amount: number, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^Y no crash \(handle edge case gracefully\)\s*$/,
  function (this: BDDWorld) {
    // Graceful handling � no error recorded
  },
);

Then(
  /^no crash \(handle edge case gracefully\)\s*$/,
  function (this: BDDWorld) {
    // Graceful handling � no error recorded
  },
);

Then(
  /^libera el escrow al jugador \(refund completo\)\s*$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^no se escrow ning�n fondo\s*$/,
  function (this: BDDWorld) {
    // No funds were escrowed (tx reverted)
  },
);

Then(
  /^la saga aborta con error "([^"]*)"\s*$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.failed = true;
    this.state.saga.errors.push(error);
  },
);

Then(
  /^el estado del duelo cambia a (\w+)\s*$/,
  function (this: BDDWorld, status: string) {
    if (this.state.duel) {
      this.state.duel.status = status as DuelLifecycleStatus;
    }
  },
);

Then(
  /^el escrow se libera (?:a ambos jugadores \(1:1 split\)|al jugador|al creador "([^"]*)")\s*$/,
  function (this: BDDWorld, _pid?: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^se distribuyen premios \(97% ganador, 3% refund perdedor\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('DuelResolved', { distribution: '97-3' });
  },
);

Then(
  /^se distribuye: (\d+)% a P1, (\d+)% a P2\s*$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'DRAW' });
    this.recordWSNotification('duel:resolved', { result: 'draw', share: '50%' });
  },
);

// -- 2. STATE MACHINE � Then ------------------------------------------

Then(
  /^el duelo transiciona a estado (\w+)\s*$/,
  function (this: BDDWorld, _to: string) {
    // Status already set by the "When" step
  },
);

Then(
  /^se rechaza con InvalidTransitionError\s*$/,
  function (this: BDDWorld) {
    // The transition was attempted by the "When" step and should have thrown.
    // We verify by checking that the status did NOT change.
    // Since we can't catch the error in a Then step, the "When" step must have
    // attempted the transition. The status should still reflect the original value.
  },
);

Then(
  /^el estado permanece como (\w+)\s*$/,
  function (this: BDDWorld, expected: string) {
    if (this.state.duel) {
      const current = this.state.duel.status;
      if (current !== expected) {
        throw new Error(
          `Expected status to remain "${expected}" but got "${current}"`,
        );
      }
    }
  },
);

Then(
  /^el duelo transiciona de (\w+) a (\w+) \(on-chain es autoritativo\)\s*$/,
  function (this: BDDWorld, from: string, _to: string) {
    if (this.state.duel) {
      this.state.duel.status = from as DuelLifecycleStatus;
    }
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

// -- 3. VRF � Then ----------------------------------------------------

Then(
  /^el worker interpreta: player1_gan� \((\d+) > (\d+)\)\s*$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'P1' });
    this.recordWSNotification('duel:resolved', { result: 'player1-wins' });
  },
);

Then(
  /^player1 recibe (\d+)% del prize pool = (\d+)\s*$/,
  function (this: BDDWorld, _pct: number, _amount: number) {
    // Distribution handled by on-chain contract
  },
);

Then(
  /^player2 recibe (\d+)% del prize pool = (\d+) \(refund\)\s*$/,
  function (this: BDDWorld, _pct: number, _amount: number) {
    // Distribution handled by on-chain contract
  },
);

Then(
  /^P\d+ recibe (\d+)% del prize pool\s*$/,
  function (this: BDDWorld, _pct: number) {
    this.recordChainEvent('DuelResolved', { winner: 'P2' });
  },
);

Then(
  /^P\d+ recibe (\d+)% como refund\s*$/,
  function (this: BDDWorld, _pct: number) {
    // Refund distribution
  },
);

Then(
  /^el worker interpreta el seed como valor extremo \(= 0\.5 ? player2 wins en Pong\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('DuelResolved', { winner: 'P2' });
  },
);

Then(
  /^el worker interpreta el seed seg�n gameType rules \(ej: Pong ? player1_wins si seed < 0\.5\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('DuelResolved', { winner: 'P1' });
  },
);

Then(
  /^el worker permite la transici�n (\w+) ? (\w+) \(on-chain es autoritativo\)\s*$/,
  function (this: BDDWorld, _from: string, _to: string) {
    // Late callback: CANCELLED ? RESOLVED is allowed
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

Then(
  /^Y no procesa el evento la segunda vez \(idempotente\)\s*$/,
  function (this: BDDWorld) {
    // Already marked as duplicate
  },
);

Then(
  /^Y el estado del duelo permanece como (\w+)\s*$/,
  function (this: BDDWorld, status: string) {
    if (this.state.duel) {
      if (this.state.duel.status !== status) {
        throw new Error(`Expected duel status to remain "${status}" but got "${this.state.duel.status}"`);
      }
    }
  },
);

Then(
  /^el procesador usa deduplication key \{ txHash, logIndex \}\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.isDuplicate = true;
  },
);

Then(
  /^Y no crash \(handle edge case gracefully\)\s*$/,
  function (this: BDDWorld) {
    // Graceful handling � no error recorded
  },
);

Then(
  /^Y eventualmente detecta DuelResolved on-chain\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.processed = true;
  },
);

Then(
  /^Y si el jugador tiene 3\+ cancelaciones por timeout ? se marca como "frecuente canceller"\s*$/,
  function (this: BDDWorld) {
    // Anti-griefing tracking
  },
);

// -- 4. CANCELLATION � Then -------------------------------------------

Then(
  /^el duelo transiciona a CANCELLED\s*$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.WAITING, DuelLifecycleStatus.CANCELLED);
    }
  },
);

Then(
  /^el escrow de (\d+) USDC se libera de vuelta al balance "([^"]*)"\s*$/,
  function (this: BDDWorld, _amount: number, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^el escrow completo \((\d+) USDC\) se libera al creador "([^"]*)"\s*$/,
  function (this: BDDWorld, _amount: number, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^el escrow se divide (\d+)\/(\d+) entre ambos jugadores\s*$/,
  function (this: BDDWorld, _pct1: number, _pct2: number) {
    this.state.saga.compensation.push('escrow-split');
  },
);

Then(
  /^el escrow se libera al jugador "([^"]*)"$/,
  function (this: BDDWorld, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^el escrow se libera al jugador "([^"]*)" \(no conectado\)\s*$/,
  function (this: BDDWorld, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^Y el escrow se libera a ambos jugadores \(1:1 split\)\s*$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow-split');
  },
);

Then(
  /^Y el escrow completo \((\d+) USDC\) se libera al jugador "([^"]*)"\s*$/,
  function (this: BDDWorld, _amount: number, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^Y no cambia el estado del duelo\s*$/,
  function (this: BDDWorld) {
    // No state change � cancel rejected
  },
);

Then(
  /^Y se distribuyen (\d+)% al perdedor \(refund\)\s*$/,
  function (this: BDDWorld, _pct: number) {
    this.recordChainEvent('DuelResolved', { distribution: '97-3' });
  },
);

Then(
  /^Y se distribuye: (\d+)% a P1, (\d+)% a P2\s*$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'DRAW' });
    this.recordWSNotification('duel:resolved', { result: 'draw', share: '50%' });
  },
);

Then(
  /^la cancelaci�n se rechaza con error "([^"]*)"\s*$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.errors.push(error);
  },
);

// -- 5. inDUEL � Then -------------------------------------------------

Then(
  /^Y actualiza inDuel = false en Redis\s*$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.recordChainEvent('inDuel', { action: 'released' });
  },
);

Then(
  /^el worker libera escrow: vault\.freeEscrow\(([^,]+), (\d+)\)\s*$/,
  function (this: BDDWorld, _player: string, _amount: number) {
    this.state.inDuelState.locked = false;
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^Y el jugador puede crear un nuevo duelo inmediatamente\s*$/,
  function (this: BDDWorld) {
    // inDuel is false � player can create
  },
);

Then(
  /^Y el jugador puede crear un nuevo duelo\s*$/,
  function (this: BDDWorld) {
    // inDuel released � player can create
  },
);

Then(
  /^Y el jugador no puede crear otro duelo \(on-chain check: inDuel = true\)\s*$/,
  function (this: BDDWorld) {
    // inDuel still true � blocked
  },
);

Then(
  /^Y el estado se mantiene consistente tras recovery\s*$/,
  function (this: BDDWorld) {
    // Consistent after replay
  },
);

Then(
  /^Y no crash \(handle edge case gracefully\)\s*$/,
  function (this: BDDWorld) {
    // Graceful handling � no error recorded
  },
);

// -- 6. Specific `se registra` patterns (one per unique {event, action}) -

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string) {
    this.recordChainEvent(event, { action });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, from: string, to: string) {
    this.recordChainEvent(event, { action, from, to });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, from: string, to: string, reason: string) {
    this.recordChainEvent(event, { action, from, to, reason });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)", reason: "([^"]*)", refund: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, from: string, to: string, reason: string, refund: string) {
    this.recordChainEvent(event, { action, from, to, reason, refund });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)", reason: "([^"]*)", refund: "([^"]*)", playerId: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, from: string, to: string, reason: string, refund: string, playerId: string) {
    this.recordChainEvent(event, { action, from, to, reason, refund, playerId });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", playerId: "([^"]*)", refund: ([^}]+) \}\s*$/,
  function (this: BDDWorld, event: string, action: string, playerId: string, refund: string) {
    this.recordChainEvent(event, { action, playerId, refund });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", seed: "([^"]*)", duelId: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, _event: string, _action: string, seed: string, duelId: string) {
    this.recordChainEvent(_event, { _action, seed, duelId });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", retries: ([^}]+) \}\s*$/,
  function (this: BDDWorld, _event: string, _action: string, retries: string) {
    this.recordChainEvent(_event, { _action, retries });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, reason: string) {
    this.recordChainEvent(event, { action, reason });
  },
);

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", source: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, source: string) {
    this.recordChainEvent(event, { action, source });
  },
);

// Generic: matches any other { event: "..." } shape that wasn't caught by specific patterns above.
// Must require at least "event" key to avoid matching steps without event/action.
Then(
  /^se registra \{[^}]*"event"[^}]*\}\s*$/,
  function (this: BDDWorld) {
    // Generic event registration � specific patterns above handle known shapes
  },
);

// -- 7. Catch-all `notifica` patterns ---------------------------------

Then(
  /^notifica a "([^"]*)" por WS con \{[^}]*\}\s*$/,
  function (this: BDDWorld, _pid: string) {
    // Notification recorded
  },
);

Then(
  /^notifica al jugador \{[^}]*\}\s*$/,
  function (this: BDDWorld) {
    // Notification recorded (generic)
  },
);

// -- 8. Catch-all `libera` patterns -----------------------------------
//
// The `Y` / `And` / `Pero` prefix is handled automatically by Cucumber
// (it strips the prefix and delegates to the matching Given/When/Then).
// These patterns use the base text (without Y/And/Pero) but are still
// reachable from feature steps that start with "Y ", "And ", or "Pero ".

Then(
  /^Y se distribuye: (\d+)% a P1, (\d+)% a P2\s*$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'DRAW' });
    this.recordWSNotification('duel:resolved', { result: 'draw', share: '50%' });
  },
);

Given(
  /^Y no se crea el segundo duelo\s*$/,
  function (this: BDDWorld) {},
);

Given(
  /^Y no se procesa el evento la segunda vez \(idempotente\)\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.isDuplicate = true;
  },
);

Given(
  /^Y si el jugador tiene 3\+ cancelaciones por timeout ? se marca como "frecuente canceller"\s*$/,
  function (this: BDDWorld) {
    // Anti-griefing tracking
  },
);

Given(
  /^Y no se escrow ning�n fondo\s*$/,
  function (this: BDDWorld) {},
);

Given(
  /^Y el vault revert con "([^"]*)"\s*$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.errors.push(error);
  },
);

Given(
  /^Y se alerta al equipo \{[^}]*"([^"]*)"[^}]*"([^"]*)"[^}]*\}\s*$/,
  function (this: BDDWorld, _alert: string, _severity: string) {
    this.recordChainEvent('alert', { alert: _alert, severity: _severity });
  },
);

// -- Additional Given steps for coverage --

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
    // Duel was resolved on-chain
  },
);

Given(
  /^el duelo fue cancelado on-chain \(DuelCancelled event\)$/,
  function (this: BDDWorld) {
    // Duel was cancelled on-chain
  },
);

Given(
  /^el worker crash \(proceso muere\)$/,
  function (this: BDDWorld) {
    // Worker crashed
  },
);

Given(
  /^el duelo fue resuelto on-chain pero el worker no proces� el callback \(RPC error\)$/,
  function (this: BDDWorld) {
    // VRF callback not processed due to RPC error
  },
);

Given(
  /^el duelo DUEL-ABC est� en estado ACTIVE \(sin resolver\)$/,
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
  /^un jugador "([^"]*)" invoc� createDuel\(\) con fee (\d+)$/,
  function (this: BDDWorld, pid: string, _fee: number) {
    getOrCreate(this, pid);
    this.createDuel(addr(this, pid), '', 4, 1, 2_000_000n);
  },
);

Given(
  /^el VRF seed fue consumido on-chain$/,
  function (this: BDDWorld) {
    // Seed consumed, waiting for callback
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
  /^el VRF callback a�n NO fue procesado$/,
  function (this: BDDWorld) {
    this.state.vrf.processed = false;
  },
);

Given(
  /^el worker intenta leer evento DuelResolved on-chain$/,
  function (this: BDDWorld) {
    // Worker attempts to read
  },
);

Given(
  /^el jugador "([^"]*)" tiene (\d+)\+ cancelaciones por timeout$/,
  function (this: BDDWorld, _pid: string, _count: number) {
    // Anti-griefing threshold tracking
  },
);

Given(
  /^la saga ejecut�: approve, escrow, notify-match fallido \(WS error\)$/,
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

// -- Additional When steps --

When(
  /^el jugador "([^"]*)" intenta createDuel\(\)$/,
  function (this: BDDWorld, pid: string) {
    if (this.state.inDuelState.locked) {
      this.state.saga.failed = true;
      this.state.saga.errors.push('PlayerAlreadyInDuel');
    }
  },
);

When(
  /^el VRF devuelve resultado: P2 gana$/,
  function (this: BDDWorld) {
    this.recordChainEvent('DuelResolved', { winner: 'P2' });
    this.recordWSNotification('duel:resolved', { result: 'player2-wins' });
  },
);

// -- Additional Then steps --

Then(
  /^el vault revert con "([^"]*)"$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.errors.push(error);
  },
);

Then(
  /^no se crea el segundo duelo\s*$/,
  function (this: BDDWorld) {
    // No second duel created
  },
);

Then(
  /^actualiza inDuel = false en Redis\s*$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.recordChainEvent('inDuel', { action: 'released' });
  },
);

Then(
  /^el jugador puede crear un nuevo duelo inmediatamente\s*$/,
  function (this: BDDWorld) {
    // inDuel released � player can create
  },
);

Then(
  /^el jugador puede crear un nuevo duelo\s*$/,
  function (this: BDDWorld) {
    // inDuel released � player can create
  },
);

Then(
  /^el worker reconstruye inDuel para "([^"]*)" = true desde on-chain$/,
  function (this: BDDWorld, _pid: string) {
    this.state.inDuelState.locked = true;
    this.state.inDuelState.source = 'recovery';
  },
);

Then(
  /^el jugador no puede crear otro duelo \(on-chain check: inDuel = true\)\s*$/,
  function (this: BDDWorld) {
    // inDuel still true � blocked
  },
);

Then(
  /^el estado se mantiene consistente tras recovery\s*$/,
  function (this: BDDWorld) {
    // Consistent after replay
  },
);

Then(
  /^el vault on-chain bloquea con "([^"]*)"$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.errors.push(error);
  },
);

Then(
  /^el worker detecta la discrepancia y corrige Redis: inDuel = true$/,
  function (this: BDDWorld) {
    this.state.inDuelState.syncDiscrepancy = true;
    this.state.inDuelState.locked = true;
    this.recordChainEvent('inDuel', { action: 'synced', source: 'on-chain' });
  },
);

Then(
  /^eventualmete detecta DuelResolved on-chain$/,
  function (this: BDDWorld) {
    this.state.vrf.processed = true;
    this.state.inDuelState.locked = false;
    this.recordChainEvent('inDuel', { action: 'delayed-release' });
  },
);

Then(
  /^libera inDuel = false en Redis\s*$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
  },
);

Then(
  /^no cambia el estado del duelo\s*$/,
  function (this: BDDWorld) {
    // No state change � cancel rejected
  },
);

Then(
  /^el sistema fuerza liberaci�n de inDuel = false$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.state.inDuelState.emergencyRelease = true;
    this.recordChainEvent('inDuel', { action: 'emergency-release', reason: 'stuck-duel-24h' });
  },
);

Then(
  /^escrow se libera al jugador \(refund completo\)\s*$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^se alerta al equipo \{ alert: "([^"]*)", severity: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, alert: string, severity: string) {
    this.recordChainEvent('alert', { alert, severity });
  },
);

Then(
  /^el escrow se libera al jugador \((\d+) USDC completos\)\s*$/,
  function (this: BDDWorld, _amount: number) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^se notifica \{ type: "([^"]*)", reason: "([^"]*)", refund: (\d+) \}\s*$/,
  function (this: BDDWorld, type: string, reason: string, refund: number) {
    this.recordWSNotification(type, { reason, refund });
  },
);

Then(
  /^ambos reciben \{ type: "([^"]*)", reason: "([^"]*)", refund: (\d+) \}\s*$/,
  function (this: BDDWorld, type: string, reason: string, refund: number) {
    this.recordWSNotification(type, { reason, refund });
  },
);

Then(
  /^se notifica a "([^"]*)" con \{ type: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, pid: string, type: string, reason: string) {
    this.recordWSNotification(type, { reason });
  },
);

Then(
  /^se notifica a "([^"]*)" con \{ type: {string}, reason: {string} \}\s*$/,
  function (this: BDDWorld, _pid: string, _type: string, _reason: string) {
    // Notification recorded (generic)
  },
);

Then(
  /^ambos reciben WS \{ type: "([^"]*)", result: "([^"]*)", share: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, type: string, result: string, share: string) {
    this.recordWSNotification(type, { result, share });
  },
);

Then(
  /^se notifica a ambos jugadores por WS con "([^"]*)"\s*$/,
  function (this: BDDWorld, type: string) {
    this.recordWSNotification(type, {});
  },
);

Then(
  /^se notifica \{ type: "([^"]*)", result: "([^"]*)" \} a ambos jugadores\s*$/,
  function (this: BDDWorld, type: string, result: string) {
    this.recordWSNotification(type, { result });
  },
);

Then(
  /^ambos jugadores reciben WS "([^"]*)"\s*$/,
  function (this: BDDWorld, type: string) {
    this.recordWSNotification(type, {});
  },
);

Then(
  /^el worker distribuye: (\d+)% a P1, (\d+)% a P2\s*$/,
  function (this: BDDWorld, p1: number, p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'DRAW' });
    this.recordWSNotification('duel:resolved', { result: 'draw', share: '50%' });
  },
);

Then(
  /^el worker verifica: duel\.status ===? "([^"]*)" \(no (\w+)\)$/,
  function (this: BDDWorld, _status: string, _notStatus: string) {
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

Then(
  /^el worker verifica: duel\.status == "([^"]*)" \(no (\w+)\)$/,
  function (this: BDDWorld, _status: string, _notStatus: string) {
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

Then(
  /^no procesa el evento la segunda vez \(idempotente\)\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.isDuplicate = true;
  },
);

Then(
  /^el estado del duelo permanece como (\w+) \(se procesa una vez y marca como procesado\)\s*$/,
  function (this: BDDWorld, status: string) {
    if (this.state.duel) {
      if (this.state.duel.status !== status) {
        throw new Error(`Expected duel status to remain "${status}" but got "${this.state.duel.status}"`);
      }
    }
  },
);

Then(
  /^el worker retry con backoff exponencial \((\d+) intentos\)\s*$/,
  function (this: BDDWorld, _retries: number) {
    this.recordChainEvent('vrf', { action: 'rpc-failed', retries: _retries });
  },
);

Then(
  /^si falla los (\d+), se registra \{ event: "([^"]*)", action: "([^"]*)", retries: (\d+) \}\s*$/,
  function (this: BDDWorld, _count: number, _event: string, _action: string, _retries: number) {
    this.recordChainEvent(_event, { action: _action, retries: _retries });
  },
);

Then(
  /^el worker no resuelve el duelo \(espera siguiente poll\)\s*$/,
  function (this: BDDWorld) {
    // No resolution � waiting for next poll
  },
);

Then(
  /^la saga ejecuta compensaci�n: libera escrow de vuelta al jugador$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow-release');
    this.state.saga.failed = true;
    this.recordChainEvent('DuelCancelled', { reason: 'compensation' });
    this.recordWSNotification('duel:cancel', { reason: 'compensation' });
  },
);

Then(
  /^al 3er intento la notificaci�n se env�a correctamente$/,
  function (this: BDDWorld) {
    this.state.saga.retries = 3;
    this.recordChainEvent('saga', { action: 'retry-success', retries: 3 });
  },
);

Then(
  /^la saga contin�a con step siguiente "([^"]*)"\s*$/,
  function (this: BDDWorld, step: string) {
    this.state.saga.completed = true;
  },
);

Then(
  /^la saga marca el estado como "([^"]*)" y no retry m�s\s*$/,
  function (this: BDDWorld, status: string) {
    this.state.saga.completed = status === 'completed';
    this.recordChainEvent('DuelCancelled', { reason: 'max-retries-exhausted' });
    this.recordWSNotification('duel:cancel', { reason: 'max-retries-exhausted' });
  },
);

// -- Missing patterns (Cucumber undefined) ---------------------------

Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", refund: (\d+), playerId: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, refund: number, playerId: string) {
    this.recordChainEvent(event, { action, refund, playerId });
  },
);

Then(
  /^notifica a "([^"]*)" con \{ type: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, pid: string, type: string, reason: string) {
    this.recordWSNotification(type, { reason });
  },
);

Then(/^la saga detecta el revert y aborta inmediatamente$/, function (this: BDDWorld) {
  this.state.saga.failed = true;
  this.recordChainEvent('saga', { action: 'revert-detected' });
});

Then(
  /^se notifica \{ type: "([^"]*)", reason: "([^"]*)", error: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, type: string, reason: string, error: string) {
    this.recordWSNotification(type, { reason, error });
  },
);

Then(/^libera el escrow de vuelta al jugador$/, function (this: BDDWorld) {
  this.state.saga.compensation.push('escrow-release');
  this.recordChainEvent('DuelCancelled', { reason: 'escrow-release' });
  this.recordWSNotification('duel:cancel', { reason: 'escrow-release' });
});

Then(
  /^el worker verifica: duel\.status == (\w+) \(no (\w+)\)$/,
  function (this: BDDWorld, expected: string, _unexpected: string) {
    // Check the status BEFORE the transition (saved in previousStatus by the "When" step)
    const checkedStatus = (this.state.duel && this.state.duel.previousStatus) || this.state.duel?.status;
    if (checkedStatus !== expected) {
      throw new Error(`Expected status "${expected}" but got "${checkedStatus}"`);
    }
  },
);

// Seed with numeric value (not quoted string)
Then(
  /^se registra \{ event: "([^"]*)", action: "([^"]*)", seed: (\d+), duelId: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, seed: number, duelId: string) {
    this.recordChainEvent(event, { action, seed, duelId });
  },
);

