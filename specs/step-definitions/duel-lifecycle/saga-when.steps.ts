/**
 * Saga When steps — duel lifecycle actions.
 */

import { When } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';



When(
  /^el jugador invoca createDuel\(\)(?: pero la tx revert con "([^"]*)")?$/,
  function (this: BDDWorld, revertReason?: string) {
    if (revertReason) {
      this.state.saga.failed = true;
      this.state.saga.errors.push(`tx-reverted: ${revertReason}`);
      this.recordWSNotification('duel:create-failed', { reason: 'tx-reverted', error: revertReason });
    } else {
      if (this.state.duel) {
        this.state.duel.status = DuelLifecycleStatus.WAITING;
      }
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
  /^el \d+er intento también falla \(max retries = (\d+)\)$/,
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
  /^ambos jugadores confirman que están listos$/,
  function (this: BDDWorld) {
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
  /^el VRF seed se consumió on-chain$/,
  function (this: BDDWorld) {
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
  /^ambos jugadores envían "accept-cancel" por WS$/,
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
  /^el VRF devuelve seed = (\d+)(?: \(mínimo posible\))?$/,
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
