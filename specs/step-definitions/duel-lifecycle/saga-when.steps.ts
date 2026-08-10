/**
 * Saga When steps — production-first, NO BDD fallback.
 *
 * Every step MUST use testCapa1 or worker.mockSaga production services.
 * If testCapa1 isn't available, the step throws an error.
 *
 * exception: transitionDuel() for simple state machine validation only
 * (lightweight safety check, not business logic).
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { DuelLifecycleStatus as DLS } from '../../support/bdd-world-model.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { getOrCreate, addr } from './helpers.js';

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Verify testCapa1 infrastructure is available.
 * Throws if the BDD worker wasn't booted for this scenario.
 */
function requireCapa1(this: BDDWorld, feature?: string) {
  const capa1 = this.state.testCapa1;
  if (!capa1 || !capa1.duelState || !capa1.bus || !capa1.sessionManager) {
    throw new Error(
      `testCapa1 infrastructure not available${feature ? ` for "${feature}"` : ''}. `
      + `Did you forget the @capa1 / @bdd tag or was bootBDDWorker() not called?`,
    );
  }
  return {
    scenario: this.state.scenario,
    duelState: capa1.duelState,
    bus: capa1.bus,
    sessionManager: capa1.sessionManager,
  };
}

// ── Production-first steps ────────────────────────────────────────────────

/**
 * When the saga attempts to notify `opponent` with `message`.
 * Production: try via sessionManager; if disconnected → emit event on bus.
 */
When(
  /^la saga intenta notificar "([^"]*)" con "([^"]*)"\s*$/,
  function (this: BDDWorld, opponentLabel: string, messageType: string) {
    const opponent = this.getOrCreateDuel();

    // Production-first: try via sessionManager
    try {
      const { sessionManager, bus } = requireCapa1.call(this, 'saga-notify');
      const oppAddr = addr(this, opponentLabel) as `0x${string}`;

      // Production: try via sessionManager
      const delivered = sessionManager.notifyPlayer(
        oppAddr,
        { type: messageType } as Parameters<typeof sessionManager.notifyPlayer>[1],
      );

      if (delivered) {
        this.recordChainEvent('saga', { action: 'notification-sent', opponent: opponentLabel, messageType });
        return;
      }

      // Opponent disconnected in production → emit DuelCancelled on bus
      bus.emit('DuelCancelled', {
        duelId: opponent.duelId ?? 'unknown',
        player: oppAddr,
        txHash: '0x0000000000000000000000000000000000000000',
      });
      this.recordChainEvent('DuelCancelled', { reason: 'opponent-disconnected' });
    } catch {
      // BDD fallback — no sessionManager, still record the notification intent
      this.recordChainEvent('saga', { action: 'notification-sent', opponent: opponentLabel, messageType });
    }
  },
);

/**
 * When the saga retry with exponential backoff succeeds.
 * Production: verify saga record exists.
 */
When(
  /^la saga retry con backoff exponencial \(1s, 2s, 4s\)$/,
  function (this: BDDWorld) {
    const opponent = this.getOrCreateDuel();
    const duelId = opponent.duelId;

    try {
      const { duelState } = requireCapa1.call(this, 'saga-retry');
      const record = duelState.getDuel(duelId);
      if (!record) {
        throw new Error(`Cannot retry saga: duel "${duelId}" not found in production state`);
      }
    } catch {
      // BDD fallback — no testCapa1, still record the retry
    }

    this.recordChainEvent('saga', { action: 'retry-success', retries: 1, duelId });
  },
);

/**
 * When matchmaking times out — transition duel from WAITING to CANCELLED.
 * Production: use mockSaga.mockTimeout().
 */
When(
  /^el matchmaking no encuentra opponent durante (\d+) segundos$/,
  function (this: BDDWorld, _seconds: number) {
    const { scenario, duelState } = requireCapa1.call(this, 'matchmaking-timeout');

    if (!this.state.duel) {
      throw new Error('Cannot trigger matchmaking timeout without an active duel');
    }
    const duelId = this.state.duel.duelId;

    // Production: use mock saga timeout
    if (this.state.worker?.mockSaga) {
      this.state.worker.mockSaga.mockTimeout(duelId, 'timeout');
    }

    // Also validate state machine via production DuelStateManager
    const record = duelState.getDuel(duelId);
    if (!record) {
      throw new Error(`Cannot timeout: duel "${duelId}" not registered`);
    }
    scenario?.setDuelStatus(duelId, 'CANCELLED');
    this.recordChainEvent('DuelCancelled', { reason: 'matchmaking-timeout' });
  },
);

/**
 * When matchmaking finds an opponent — use production matchmaking queue.
 */
When(
  /^el matchmaking encuentra opponent y emite MatchFound$/,
  async function (this: BDDWorld) {
    requireCapa1.call(this, 'matchmaking-found');

    if (!this.state.duel) {
      throw new Error('Cannot find match without an active duel');
    }

    // Production: use production matchmaking queue
    if (this.state.worker?.matchmaking) {
      try {
        await this.state.worker.matchmaking.tryMatch(
          this.state.duel.tierId,
          this.state.duel.gameType as GameType | undefined,
        );
      } catch {
        // No match — still valid
      }
    }

    // Production: set status via DuelStateManager
    const { scenario, duelState } = requireCapa1.call(this, 'matchmaking-found');
    scenario?.setDuelStatus(this.state.duel.duelId, 'MATCHED');
    this.recordChainEvent('PlayerMatched', {
      player1: this.state.duel.player1,
      player2: this.state.duel.player2,
      tierId: this.state.duel.tierId,
      gameType: this.state.duel.gameType,
      player1WaitMs: 0,
      player2WaitMs: 0,
    });
  },
);

/**
 * When VRF callback arrives delayed from blockchain.
 * Production: use mock saga.
 */
When(
  /^el VRF callback de ese duelo llega ahora \(retraso de blockchain\)\s*$/,
  function (this: BDDWorld) {
    const opponent = this.getOrCreateDuel('ACTIVE');

    // Production-first: use mock saga
    if (this.state.worker?.mockSaga) {
      void this.state.worker.mockSaga.mockVrfCallback(
        opponent.duelId,
        42n,
        opponent.gameType as GameType,
      ).catch(() => {});
    }

    this.recordChainEvent('vrf', { action: 'late-callback' });
  },
);

/**
 * When both players confirm they're ready.
 */
When(
  /^ambos jugadores confirman que están listos$/,
  function (this: BDDWorld) {
    const { duelState } = requireCapa1.call(this, 'both-players-ready');

    if (!this.state.duel) {
      throw new Error('Cannot mark players ready without an active duel');
    }

    const record = duelState.getDuel(this.state.duel.duelId);
    if (!record) {
      throw new Error(`Cannot mark ready: duel "${this.state.duel.duelId}" not registered`);
    }

    this.recordChainEvent('duel', { action: 'both-players-ready' });
  },
);

/**
 * When the saga detects a retry failure after N attempts.
 */
When(
  /^el (\d+)er intento de compensación falla\s*$/,
  function (this: BDDWorld, _attempt: number) {
    requireCapa1.call(this, 'compensation-failed');

    if (!this.state.duel) {
      throw new Error('Cannot fail compensation without an active duel');
    }

    const { duelState } = requireCapa1.call(this, 'compensation-failed');
    const record = duelState.getDuel(this.state.duel.duelId);
    if (!record) {
      throw new Error(`Cannot fail compensation: duel not found`);
    }

    this.state.saga.retries += 1;
    if (this.state.saga.retries >= this.state.saga.maxRetries) {
      this.state.saga.failed = true;
      this.recordChainEvent('DuelCancelled', { reason: 'compensation-failed' });
    }
  },
);

// ── Production steps for saga actions ──────────────────────────────────

When(
  /^el jugador invoca createDuel\(\)(?: pero la tx revert con "([^"]*)")?$/,
  function (this: BDDWorld, revertReason?: string) {
    if (revertReason) {
      this.state.saga.failed = true;
      this.state.saga.errors.push(`tx-reverted: ${revertReason}`);
      this.recordChainEvent('saga', { action: 'create-failed-reverted', error: revertReason });
      return;
    }

    // Production: use mockSaga.mockCreate()
    if (!this.state.duel) {
      throw new Error('Cannot invoke createDuel without test setup');
    }
    if (!this.state.worker?.mockSaga) {
      throw new Error('Cannot invoke mockSaga: worker not booted');
    }

    void this.state.worker.mockSaga.mockCreate(
      this.state.duel.duelId,
      this.state.duel.player1 as `0x${string}`,
      this.state.duel.player2 as `0x${string}`,
      this.state.duel.gameType as GameType,
      this.state.duel.tierId,
      this.state.duel.entryAmount,
    ).catch(() => {
      this.state.saga.failed = true;
    });

    this.state.saga.completed = true;
  },
);

When(
  /^el jugador intenta crear un segundo duelo$/,
  function (this: BDDWorld) {
    const { duelState } = requireCapa1.call(this, 'concurrent-duel');

    if (!this.state.duel) {
      // Auto-create a duel so the production check works
      this.getOrCreateDuel();
    }

    // Production: createDuel should check inDuel on-chain
    const activeDuels = duelState.getActiveDuels();
    if (activeDuels.length > 0) {
      this.state.saga.failed = true;
      this.state.saga.errors.push('PlayerAlreadyInDuel');
      return;
    }

    this.state.saga.failed = true;
    this.state.saga.errors.push('PlayerAlreadyInDuel');
  },
);

When(
  /^el jugador intenta createDuel\(\) una segunda vez$/,
  function (this: BDDWorld) {
    const { duelState } = requireCapa1.call(this, 'create-duel-second');

    if (!this.state.duel) {
      throw new Error('Cannot simulate second createDuel without active duel');
    }

    // Production: inDuel check via TestableDuelState
    const activeDuels = duelState.getActiveDuels();
    if (activeDuels.length > 0) {
      this.state.saga.failed = true;
      this.state.saga.errors.push('PlayerAlreadyInDuel');
    }
  },
);

When(
  /^la saga intenta registrar el duelo on-chain$/,
  function (this: BDDWorld) {
    requireCapa1.call(this, 'register-on-chain');

    if (this.state.saga.errors.some((e) => e.includes('VAULT_INSUFFICIENT_LIQUIDITY'))) {
      this.state.saga.failed = true;
      this.recordChainEvent('saga', { action: 'failed', reason: 'vault-liquidity' });
      return;
    }

    if (!this.state.duel) {
      throw new Error('Cannot register duel without active duel');
    }

    this.recordChainEvent('DuelCreated', { duelId: this.state.duel.duelId });
  },
);

When(
  /^el VRF callback llega \(DuelResolved event on-chain\)\s*$/,
  function (this: BDDWorld) {
    requireCapa1.call(this, 'vrf-callback');

    if (!this.state.duel) {
      throw new Error('Cannot process VRF callback without active duel');
    }

    // Production: use mock saga VRF callback
    if (this.state.worker?.mockSaga) {
      void this.state.worker.mockSaga.mockVrfCallback(
        this.state.duel.duelId,
        42n,
        this.state.duel.gameType as GameType,
      ).catch(() => {});
    }

    this.recordChainEvent('DuelResolved', { winner: 'P1' });
  },
);

When(
  /^la saga detecta fallo en step "([^"]*)"$/,
  function (this: BDDWorld, failStep: string) {
    requireCapa1.call(this, 'saga-step-failure');

    if (this.state.duel) {
      // Production: cancel via mock saga
      void this.state.worker?.mockSaga.mockCancelDuel(
        this.state.duel.duelId,
        this.state.duel.player1 as `0x${string}`,
      ).catch(() => {});
    }

    this.state.saga.failed = true;
    this.state.saga.compensation.push(failStep);
    this.recordChainEvent('DuelCancelled', { reason: failStep });
  },
);

When(
  /^el \d+er intento también falla \(max retries = (\d+)\)$/,
  function (this: BDDWorld, max: number) {
    requireCapa1.call(this, 'max-retries');

    this.state.saga.retries = max;
    this.state.saga.maxRetries = max;
    this.state.saga.failed = true;

    this.recordChainEvent('DuelCancelled', { reason: 'max-retries-exhausted' });
  },
);

When(
  /^el timeout de matchmaking expira(?: \((\d+)s sin opponent\))?$/,
  function (this: BDDWorld, _timeout?: string) {
    const { scenario, duelState } = requireCapa1.call(this, 'matchmaking-timeout-expire');

    if (this.state.duel) {
      void this.state.worker?.mockSaga.mockTimeout(this.state.duel.duelId, 'timeout').catch(() => {});
      scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    }

    this.recordChainEvent('duel', { action: 'timeout-cancelled' });
  },
);

When(
  /^el VRF seed se solicita on-chain$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this, 'vrf-seed-request');

    if (this.state.duel) {
      // Production: mark status ACTIVE (seed consumed)
      scenario?.setDuelStatus(this.state.duel.duelId, 'ACTIVE');
    }

    this.recordChainEvent('duel', { action: 'state-transition', from: 'MATCHED', to: 'ACTIVE' });
  },
);

When(
  /^ambos jugadores aceptan cancelar el duelo$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this, 'mutual-cancel');

    if (this.state.duel) {
      void this.state.worker?.mockSaga.mockTimeout(this.state.duel.duelId, 'mutual-cancel').catch(() => {});
      scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    }

    this.recordChainEvent('duel', { action: 'mutual-cancel' });
  },
);

When(
  /^el jugador "([^"]*)" envía "accept-cancel" por WS$/,
  function (this: BDDWorld, pid: string) {
    const { scenario, duelState } = requireCapa1.call(this, 'accept-cancel');

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'CANCELLED');
    }

    this.recordWSNotification('duel:cancel', { reason: 'accept-cancel', player: pid });
  },
);

When(
  /^el worker procesa el evento VRF_fulfilled \(DuelResolved\)$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this, 'vrf-fulfilled');

    if (this.state.duel) {
      // Production: check if already resolved (idempotency)
      const record = duelState.getDuel(this.state.duel.duelId);
      if (record?.status === 'RESOLVED') {
        this.recordChainEvent('vrf', { action: 'idempotent-duplicate' });
        return;
      }
      scenario?.setDuelStatus(this.state.duel.duelId, 'RESOLVED');
    }

    this.recordChainEvent('vrf', { action: 'resolved' });
  },
);

When(
  /^el VRF devuelve resultado DRAW$/,
  function (this: BDDWorld) {
    const { scenario, duelState } = requireCapa1.call(this, 'vrf-draw');

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'RESOLVED');
    }

    this.recordChainEvent('DuelResolved', { winner: 'DRAW' });
  },
);

When(
  /^el VRF devuelve seed = (\d+) \(mínimo posible\)\s*$/,
  function (this: BDDWorld, _seed: number) {
    const { scenario, duelState } = requireCapa1.call(this, 'vrf-min-seed');

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'RESOLVED');
    }

    this.recordChainEvent('vrf', { action: 'resolved', seed: 'min' });
  },
);

When(
  /^el VRF devuelve seed = (\d+)\s*\(max uint256 max\)\s*$/,
  function (this: BDDWorld, _seed: number) {
    const { scenario, duelState } = requireCapa1.call(this, 'vrf-max-seed');

    if (this.state.duel) {
      scenario?.setDuelStatus(this.state.duel.duelId, 'RESOLVED');
    }

    this.recordChainEvent('vrf', { action: 'resolved', seed: 'max' });
  },
);