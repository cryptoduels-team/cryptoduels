/**
 * Saga When steps — worker/VRF/state transitions.
 */

import { When } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { toDuelLifecycleStatus } from './helpers.js';

When(
  /^el worker procesa el DuelResolved evento on-chain$/,
  function (this: BDDWorld) {
    // Save previous status so Then can verify what it was BEFORE transition
    if (this.state.duel) {
      this.state.duel.previousStatus = this.state.duel.status;
      const from = this.state.duel.status;
      if (from === DuelLifecycleStatus.CANCELLED) {
        this.transitionDuel(DuelLifecycleStatus.CANCELLED, DuelLifecycleStatus.RESOLVED);
        this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
      } else {
        this.transitionDuel(from, DuelLifecycleStatus.RESOLVED);
        this.recordChainEvent('vrf', { action: 'resolved' });
      }
    }
    this.state.vrf.processed = true;
  },
);

/**
 * "el worker procesa DuelResolved on-chain" (state.feature variant)
 */
When(
  /^el worker procesa DuelResolved on-chain$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.state.duel.previousStatus = this.state.duel.status;
      if (this.state.duel.status === DuelLifecycleStatus.CANCELLED) {
        this.transitionDuel(DuelLifecycleStatus.CANCELLED, DuelLifecycleStatus.RESOLVED);
        this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
      } else {
        this.transitionDuel(this.state.duel.status, DuelLifecycleStatus.RESOLVED);
        this.recordChainEvent('vrf', { action: 'resolved' });
      }
    }
    this.state.vrf.processed = true;
  },
);

When(
  /^el worker recibe el mismo evento DUEL_RESOLVED dos veces \(retries RPC\)$/,
  function (this: BDDWorld) {
    this.state.vrf.processed = true;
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
  /^"([^"]*)" envía "accept-cancel" por WS$/,
  function (this: BDDWorld, _pid: string) {
  },
);

/**
 * "ambos jugadores envían "accept-cancel" por WS"
 * Sets state for both players accepting.
 */
When(
  /^ambos jugadores envían "([^"]*)" por WS$/,
  function (this: BDDWorld, _msg: string) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.MATCHED, DuelLifecycleStatus.CANCELLED);
    }
    this.recordChainEvent('duel', { action: 'mutual-cancel' });
    this.recordWSNotification('duel:cancel', { reason: 'mutual' });
  },
);

When(
  /^"([^"]*)" envía "cancel-duel" por WS$/,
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
    if (this.state.duel) {
      try {
        this.transitionDuel(this.state.duel.status, toDuelLifecycleStatus(_to));
      } catch (e) {
        this.state.saga.errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  },
);

When(
  /^se intenta transicionar a (\w+)$/,
  function (this: BDDWorld, _to: string) {
    if (this.state.duel) {
      try {
        this.transitionDuel(this.state.duel.status, toDuelLifecycleStatus(_to));
      } catch (e) {
        this.state.saga.errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  },
);

When(
  /^se intenta transicionar de vuelta a (\w+)$/,
  function (this: BDDWorld, _to: string) {
    if (this.state.duel) {
      try {
        this.transitionDuel(this.state.duel.status, toDuelLifecycleStatus(_to));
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
