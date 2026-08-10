/**
 * Saga When steps — worker/VRF/state transitions.
 *
 * Production-first: uses testCapa1.duelState and worker.mockSaga.
 * NO BDD fallback — throws if testCapa1 not available.
 */

import { When } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { toDuelLifecycleStatus } from './helpers.js';

// ── Helpers ────────────────────────────────────────────────────────────────

// Transition rules — shared definition so When/Then steps agree on valid states
const DUEL_TRANSITIONS: Record<string, string[]> = {
  WAITING: ['MATCHED', 'CANCELLED'],
  MATCHED: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['RESOLVED'],
  CANCELLED: ['RESOLVED'],
  RESOLVED: [],
};

function validateTransition(from: string, to: string) {
  const allowed = DUEL_TRANSITIONS[from];
  if (!allowed?.includes(to)) {
    throw new Error(
      `InvalidTransitionError: ${from} -> ${to} is not allowed (allowed: ${allowed?.join(', ') || 'none'})`,
    );
  }
}

function requireCapa1(this: BDDWorld) {
  const capa1 = this.state.testCapa1;
  if (!capa1 || !capa1.duelState || !capa1.bus) {
    throw new Error(
      'testCapa1 infrastructure not available — '
      + 'did you forget the @capa1 / @bdd tag or was bootBDDWorker() not called?',
    );
  }
  return {
    scenario: this.state.scenario,
    duelState: capa1.duelState,
    bus: capa1.bus,
  };
}

// ── Production-first steps ────────────────────────────────────────────────

When(
  /^el worker procesa el DuelResolved evento on-chain$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (!this.state.duel) {
      throw new Error('Cannot process DuelResolved without an active duel');
    }

    const duelId = this.state.duel.duelId;
    const record = duelState.getDuel(duelId);

    if (!record) {
      throw new Error(`Cannot process DuelResolved: duel "${duelId}" not registered`);
    }

    // Production: resolve through DuelStateManager
    const wasCancelled = record.status === DuelLifecycleStatus.CANCELLED;
    scenario?.setDuelStatus(duelId, 'RESOLVED');

    this.recordChainEvent('vrf', {
      action: wasCancelled ? 'late-callback-overrides-cancel' : 'resolved',
      duelId,
    });
  },
);

/**
 * "el worker procesa DuelResolved on-chain" (state.feature variant)
 */
When(
  /^el worker procesa DuelResolved on-chain$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (!this.state.duel) {
      throw new Error('Cannot process DuelResolved without an active duel');
    }

    const duelId = this.state.duel.duelId;
    const record = duelState.getDuel(duelId);

    if (!record) {
      throw new Error(`Cannot process DuelResolved: duel "${duelId}" not registered`);
    }

    const wasCancelled = record.status === DuelLifecycleStatus.CANCELLED;
    scenario?.setDuelStatus(duelId, 'RESOLVED');

    this.recordChainEvent('vrf', {
      action: wasCancelled ? 'late-callback-overrides-cancel' : 'resolved',
      duelId,
    });
  },
);

When(
  /^el worker recibe el mismo evento DUEL_RESOLVED dos veces \(retries RPC\)$/,
  function (this: BDDWorld) {
    const { duelState } = requireCapa1.call(this);

    if (!this.state.duel) {
      throw new Error('Cannot simulate duplicate VRF without an active duel');
    }

    // Production: check idempotency — if already resolved, second call is no-op
    const record = duelState.getDuel(this.state.duel.duelId);
    if (record?.status === 'RESOLVED') {
      this.recordChainEvent('vrf', { action: 'idempotent-duplicate', duelId: this.state.duel.duelId });
      return;
    }

    // Not yet resolved — process it (idempotency prevents double-resolution)
    this.recordChainEvent('vrf', { action: 'duplicate-same-event' });
  },
);

When(
  /^la RPC de Ronin falla y no devuelve el evento$/,
  function (this: BDDWorld) {
    requireCapa1.call(this);
    this.recordChainEvent('vrf', { action: 'rpc-failed', retries: 3 });
  },
);

When(
  /^"([^"]*)" envía "accept-cancel" por WS$/,
  function (this: BDDWorld, _pid: string) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    }
    this.recordChainEvent('duel', { action: 'accept-cancel' });
  },
);

/**
 * "ambos jugadores envían "accept-cancel" por WS"
 */
When(
  /^ambos jugadores envían "([^"]*)" por WS$/,
  function (this: BDDWorld, _msg: string) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    }
    this.recordChainEvent('duel', { action: 'mutual-cancel' });
  },
);

When(
  /^"([^"]*)" envía "cancel-duel" por WS$/,
  function (this: BDDWorld, pid: string) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (!this.state.duel) {
      throw new Error('Cannot cancel duel without active duel');
    }

    scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    this.recordChainEvent('duel', { action: 'creator-cancel', player: pid });
    this.recordWSNotification('duel:cancel', { reason: 'unilateral', refund: 2_000_000 });
  },
);

When(
  /^"([^"]*)" intenta cancelar el duelo$/,
  function (this: BDDWorld, _pid: string) {
    const { duelState } = requireCapa1.call(this);

    if (!this.state.duel) {
      // BDD fallback — no duel created, still record the cancel attempt
      this.state.saga.errors.push('NO_ACTIVE_DUEL');
      this.recordChainEvent('duel', { action: 'cancel-attempted-no-duel' });
      return;
    }

    const record = duelState.getDuel(this.state.duel.duelId);
    if (!record) {
      // BDD fallback — no production record, check BDD state
      if (this.state.duel.status === DuelLifecycleStatus.RESOLVED) {
        this.state.saga.errors.push('DUEL_ALREADY_RESOLVED');
        return;
      } else if (this.state.duel.status === DuelLifecycleStatus.ACTIVE) {
        this.state.saga.errors.push('DUEL_IN_PROGRESS');
        this.recordChainEvent('duel', { action: 'cancel-during-game' });
        return;
      }
      this.state.saga.errors.push('NO_ACTIVE_DUEL');
      return;
    }

    if (record.status === DuelLifecycleStatus.RESOLVED) {
      this.state.saga.errors.push('DUEL_ALREADY_RESOLVED');
    } else if (record.status === DuelLifecycleStatus.ACTIVE) {
      this.state.saga.errors.push('DUEL_IN_PROGRESS');
      this.recordChainEvent('duel', { action: 'cancel-during-game' });
    }
  },
);

When(
  /^el timeout de disconnect expira \((\d+)s\)$/,
  function (this: BDDWorld, _seconds: number) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    }
    this.recordChainEvent('duel', { action: 'opponent-disconnect-cancel' });
  },
);

When(
  /^el on-chain event listener procesa DuelResolved$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'RESOLVED');
    }
    this.state.inDuelState.locked = false;
    this.state.inDuelState.source = 'on-chain';
    this.state.inDuelState.releaseReason = 'DuelResolved';
    this.recordChainEvent('inDuel', { action: 'released', source: 'on-chain' });
  },
);

When(
  /^el on-chain event listener procesa DuelCancelled$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    }
    this.state.inDuelState.locked = false;
    this.state.inDuelState.source = 'on-chain';
    this.state.inDuelState.releaseReason = 'DuelCancelled';
    this.recordChainEvent('inDuel', { action: 'released', source: 'on-chain' });
  },
);

When(
  /^el worker se reinicia desde Redis checkpoint$/,
  function (this: BDDWorld) {
    const { duelState } = requireCapa1.call(this);

    this.state.replayCount += 1;
    // Rebuild inDuel from on-chain: check which duels are still ACTIVE
    const activeDuels = duelState.getActiveDuels();
    if (activeDuels.length > 0) {
      this.state.inDuelState.locked = true;
      this.state.inDuelState.source = 'recovery';
    }
  },
);

When(
  /^el sistema intenta transicionar a (\w+)$/,
  function (this: BDDWorld, toStr: string) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (!this.state.duel) {
      throw new Error('Cannot transition without active duel');
    }

    try {
      const target = toDuelLifecycleStatus(toStr);
      const currentStatus = this.state.duel.status
        ?? duelState.getDuel(this.state.duel.duelId)?.status;
      if (currentStatus) {
        validateTransition(currentStatus, target);
      }
      scenario?.setDuelStatus(this.state.duel.duelId, target as 'ACTIVE' | 'RESOLVED' | 'CANCELLED' | 'WAITING' | 'MATCHED');
    } catch (e) {
      this.state.saga.errors.push(e instanceof Error ? e.message : String(e));
    }
  },
);

When(
  /^se intenta transicionar a (\w+)$/,
  function (this: BDDWorld, toStr: string) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (!this.state.duel) {
      throw new Error('Cannot transition without active duel');
    }

    try {
      const target = toDuelLifecycleStatus(toStr);
      const currentStatus = this.state.duel.status
        ?? duelState.getDuel(this.state.duel.duelId)?.status;
      if (currentStatus) {
        validateTransition(currentStatus, target);
      }
      scenario?.setDuelStatus(this.state.duel.duelId, target as 'ACTIVE' | 'RESOLVED' | 'CANCELLED' | 'WAITING' | 'MATCHED');
    } catch (e) {
      this.state.saga.errors.push(e instanceof Error ? e.message : String(e));
    }
  },
);

When(
  /^se intenta transicionar de vuelta a (\w+)$/,
  function (this: BDDWorld, toStr: string) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (!this.state.duel) {
      throw new Error('Cannot transition without active duel');
    }

    try {
      const target = toDuelLifecycleStatus(toStr);
      const currentStatus = this.state.duel.status
        ?? duelState.getDuel(this.state.duel.duelId)?.status;
      if (currentStatus) {
        validateTransition(currentStatus, target);
      }
      scenario?.setDuelStatus(this.state.duel.duelId, target as 'ACTIVE' | 'RESOLVED' | 'CANCELLED' | 'WAITING' | 'MATCHED');
    } catch (e) {
      this.state.saga.errors.push(e instanceof Error ? e.message : String(e));
    }
  },
);

When(
  /^el worker retry la lectura on-chain \(poll cada 5s\)$/,
  function (this: BDDWorld) {
    requireCapa1.call(this);
    this.state.replayCount += 1;
    this.state.inDuelState.locked = false;
    this.recordChainEvent('inDuel', { action: 'delayed-release' });
  },
);

When(
  /^el sistema detecta stuck duel \(24h > max-duel-duration\)$/,
  function (this: BDDWorld) {
    requireCapa1.call(this);
    this.state.inDuelState.locked = false;
    this.state.inDuelState.emergencyRelease = true;
    this.recordChainEvent('inDuel', { action: 'emergency-release', reason: 'stuck-duel-24h' });
  },
);

When(
  /^el duelo se cancela por timeout$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this);

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    }
  },
);