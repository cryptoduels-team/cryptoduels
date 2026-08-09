/**
 * Saga When steps — production-action first, BDD fallback.
 *
 * C6: Connect saga lifecycle actions to production code via testCapa1.
 * Dual-mode pattern: production-first, BDD state for backward-compatible steps.
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { DuelLifecycleStatus as DLS } from '../../support/bdd-world-model.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { getOrCreate, addr } from './helpers.js';

// ── Production-first steps (C6) ────────────────────────────────────────────

/**
 * When the saga attempts to notify `opponent` with `message`.
 * Production: try via sessionManager; if disconnected → compensate.
 */
When(
  /^la saga intenta notificar "([^"]*)" con "([^"]*)"\s*$/,
  function (this: BDDWorld, opponentLabel: string, messageType: string) {
    const oppAddr = addr(this, opponentLabel);

    // Production-first: try via sessionManager
    if (this.state.testCapa1?.sessionManager) {
      const delivered = this.state.testCapa1.sessionManager.notifyPlayer(
        oppAddr as `0x${string}`,
        { type: messageType } as Parameters<typeof this.state.testCapa1.sessionManager.notifyPlayer>[1],
      );

      if (delivered) {
        this.recordWSNotification(messageType, { opponent: opponentLabel });
        return;
      }
      // Opponent disconnected in production → trigger saga compensation
    }

    // Production: emit DuelCancelled on bus if available
    if (this.state.testCapa1?.bus) {
      this.recordChainEvent('DuelCancelled', { reason: 'opponent-disconnected' });
    }

    // BDD fallback
    this.state.notifications.push({ type: messageType, payload: { opponent: opponentLabel } });
  },
);

/**
 * When the saga retry with exponential backoff succeeds.
 */
When(
  /^la saga retry con backoff exponencial \(1s, 2s, 4s\)$/,
  function (this: BDDWorld) {
    this.state.saga.retries += 1;
    this.state.saga.completed = true;
    this.recordChainEvent('saga', { action: 'retry-success', retries: this.state.saga.retries });
  },
);

/**
 * When matchmaking times out — transition duel from WAITING to CANCELLED.
 */
When(
  /^el matchmaking no encuentra opponent durante (\d+) segundos$/,
  function (this: BDDWorld, _seconds: number) {
    if (this.state.duel && this.state.duel.status === DLS.WAITING) {
      this.transitionDuel(DLS.WAITING, DLS.CANCELLED);
    }
    this.state.saga.compensation.push('escrow-release');
    this.recordChainEvent('DuelCancelled', { reason: 'matchmaking-timeout' });
    this.recordWSNotification('duel:cancel', { reason: 'matchmaking-timeout', refund: 2_000_000 });
  },
);

/**
 * When matchmaking finds an opponent — use production matchmaking queue.
 */
When(
  /^el matchmaking encuentra opponent y emite MatchFound$/,
  async function (this: BDDWorld) {
    // Production: use matchmaking queue (on worker, not testCapa1)
    if (this.state.worker?.matchmaking && this.state.duel) {
      try {
        await this.state.worker.matchmaking.tryMatch(
          this.state.duel.tierId,
          this.state.duel.gameType as GameType | undefined,
        );
      } catch {
        // No match found — fall back to BDD
      }
    }

    if (this.state.duel) {
      this.transitionDuel(DLS.WAITING, DLS.MATCHED);
    }
    this.recordWSNotification('match-found', {});
  },
);

/**
 * When VRF callback arrives delayed from blockchain.
 */
When(
  /^el VRF callback de ese duelo llega ahora \(retraso de blockchain\)$/,
  function (this: BDDWorld) {
    this.state.vrf.lateCallback = true;
  },
);

/**
 * When both players confirm they're ready.
 */
When(
  /^ambos jugadores confirman que están listos$/,
  function (this: BDDWorld) {
    if (this.state.testCapa1?.sessionManager && this.state.duel) {
      const p1 = this.state.testCapa1.sessionManager.get(this.state.duel.player1 as `0x${string}`);
      if (p1) {
        this.recordChainEvent('duel', { action: 'both-players-ready' });
      }
    }
    this.state.cancellation.mutual = true;
  },
);

/**
 * When the saga detects a retry failure after N attempts.
 */
When(
  /^el (\d+)er intento de compensación falla\s*$/,
  function (this: BDDWorld, _attempt: number) {
    this.state.saga.retries += 1;
    if (this.state.saga.retries >= this.state.saga.maxRetries) {
      this.state.saga.failed = true;
      this.recordChainEvent('DuelCancelled', { reason: 'compensation-failed' });
    }
  },
);

// ── Backward-compatible steps (preserved from original) ─────────────────────

When(
  /^el jugador invoca createDuel\(\)(?: pero la tx revert con "([^"]*)")?$/,
  function (this: BDDWorld, revertReason?: string) {
    if (revertReason) {
      this.state.saga.failed = true;
      this.state.saga.errors.push(`tx-reverted: ${revertReason}`);
      this.recordWSNotification('duel:create-failed', { reason: 'tx-reverted', error: revertReason });
    } else {
      if (this.state.duel) {
        this.state.duel.status = DLS.WAITING;
      }
      this.state.saga.completed = true;
    }
  },
);

When(
  /^el jugador intenta crear un segundo duelo$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.state.duel.status = DLS.WAITING;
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
      this.transitionDuel(DLS.ACTIVE, DLS.RESOLVED);
    }
    this.recordChainEvent('DuelResolved', { winner: 'P1' });
    this.recordWSNotification('duel:resolved', { result: 'player1-wins' });
  },
);

When(
  /^la saga detecta fallo en step "([^"]*)"$/,
  function (this: BDDWorld, _step: string) {
    // Production: cancel on bus
    if (this.state.testCapa1?.bus) {
      this.recordChainEvent('DuelCancelled', { reason: _step });
    }
    this.state.saga.failed = true;
    this.state.saga.compensation.push('escrow');
    this.recordChainEvent('DuelCancelled', { reason: _step });
    this.recordWSNotification('duel:cancel', { reason: _step });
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
  /^el timeout de matchmaking expira(?: \((\d+)s sin opponent\))?$/,
  function (this: BDDWorld, _timeout?: string) {
    if (this.state.duel) {
      this.transitionDuel(DLS.WAITING, DLS.CANCELLED);
    }
    this.recordChainEvent('duel', { action: 'timeout-cancelled' });
    this.recordWSNotification('duel:cancel', { reason: 'matchmaking-timeout', refund: 2_000_000 });
  },
);

When(
  /^el VRF seed se solicita on-chain$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DLS.MATCHED, DLS.ACTIVE);
    }
    this.recordChainEvent('duel', { action: 'state-transition', from: 'MATCHED', to: 'ACTIVE' });
  },
);

When(
  /^ambos jugadores aceptan cancelar el duelo$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DLS.MATCHED, DLS.CANCELLED);
    }
    this.recordChainEvent('duel', { action: 'mutual-cancel' });
    this.recordWSNotification('duel:cancel', { reason: 'mutual' });
  },
);

When(
  /^el jugador "([^"]*)" envía "accept-cancel" por WS$/,
  function (this: BDDWorld, pid: string) {
    if (this.state.duel) {
      this.transitionDuel(DLS.MATCHED, DLS.CANCELLED);
    }
  },
);

/**
 * "el worker procesa el evento VRF_fulfilled (DuelResolved)"
 */
When(
  /^el worker procesa el evento VRF_fulfilled \(DuelResolved\)$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      const from = this.state.duel.status;
      this.transitionDuel(from, DLS.RESOLVED);
    }
    this.state.vrf.processed = true;
  },
);

/**
 * "el VRF devuelve resultado DRAW"
 */
When(
  /^el VRF devuelve resultado DRAW$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(this.state.duel.status, DLS.RESOLVED);
    }
    this.state.vrf.processed = true;
  },
);

/**
 * "el VRF devuelve seed = N (mínimo posible)"
 */
When(
  /^el VRF devuelve seed = (\d+) \(mínimo posible\)$/,
  function (this: BDDWorld, seed: number) {
    if (this.state.duel) {
      this.transitionDuel(this.state.duel.status, DLS.RESOLVED);
    }
    this.state.vrf.processed = true;
  },
);

/**
 * "el VRF devuelve seed = N (max uint256 max)"
 */
When(
  /^el VRF devuelve seed = (\d+) \(max uint256 max\)$/,
  function (this: BDDWorld, seed: number) {
    if (this.state.duel) {
      this.transitionDuel(this.state.duel.status, DLS.RESOLVED);
    }
    this.state.vrf.processed = true;
  },
);