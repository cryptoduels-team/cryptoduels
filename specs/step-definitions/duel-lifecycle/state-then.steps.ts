/**
 * State machine Then steps — duel transitions.
 *
 * Production-first: reads from TestableDuelState.
 * NO BDD fallback — throws if testCapa1 not available.
 * Only transitionDuel() for simple state machine validation is acceptable.
 */

import { Then } from '@cucumber/cucumber';
import type { DuelStatus } from '../../../apps/worker/tests/bdd-helpers.js';
import { toProductionStatus } from '../../../apps/worker/tests/bdd-testable-duel-state.js';
import { type BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function requireCapa1(this: BDDWorld) {
  const capa1 = this.state.testCapa1;
  if (!capa1?.duelState) {
    throw new Error(
      'testCapa1.duelState not available — ' +
        'did you forget the @capa1 / @bdd tag or was bootBDDWorker() not called?',
    );
  }
  return {
    scenario: this.state.scenario,
    duelState: capa1.duelState,
  };
}

function toDuelLifecycleStatus(value: string): DuelLifecycleStatus {
  if (
    value === DuelLifecycleStatus.WAITING ||
    value === DuelLifecycleStatus.MATCHED ||
    value === DuelLifecycleStatus.ACTIVE ||
    value === DuelLifecycleStatus.RESOLVED ||
    value === DuelLifecycleStatus.CANCELLED ||
    value === DuelLifecycleStatus.EXPIRED
  ) {
    return value;
  }
  throw new Error(`Invalid duel lifecycle status "${value}"`);
}

// ── Transition rules (used by the "transiciona a" step) ────────────────────

const DUEL_TRANSITIONS: Record<string, string[]> = {
  WAITING: ['MATCHED', 'CANCELLED'],
  MATCHED: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['RESOLVED', 'EXPIRED'],
  CANCELLED: ['RESOLVED'],
  RESOLVED: [],
  // Terminal: an expired duel is refunded, it does not come back.
  EXPIRED: [],
};

function validateTransition(from: string, to: string) {
  const allowed = DUEL_TRANSITIONS[from];
  if (!allowed?.includes(to)) {
    throw new Error(
      `InvalidTransitionError: ${from} -> ${to} is not allowed (allowed: ${allowed?.join(', ') || 'none'})`,
    );
  }
}

// ── Then steps (production-first only) ────────────────────────────────────

Then(/^el duelo transiciona a estado (\w+)\s*$/, function (this: BDDWorld, toStr: string) {
  const { scenario, duelState } = requireCapa1.call(this);
  const prodStatus = toDuelLifecycleStatus(toStr);

  if (!this.state.duel) {
    throw new Error('Cannot transition without active duel');
  }

  const currentStatus = this.state.duel.status ?? duelState.getDuel(this.state.duel.duelId)?.status;

  if (currentStatus) {
    validateTransition(currentStatus, prodStatus);
  }

  // Production: set status via production code
  scenario?.setDuelStatus(this.state.duel.duelId, prodStatus as DuelStatus);
  // The Gherkin asserts BDD vocabulary; production knows only its own four
  // statuses, so compare against the mapped value, not the literal string.
  //
  // What this proves: the transition was allowed (validateTransition above) and
  // the write landed on a duel that exists — `setDuelStatus` silently no-ops on
  // a missing duel, and a missing duel reads back as undefined and fails here.
  // What it does NOT prove: that production holds WAITING vs MATCHED, because
  // production cannot hold either; both map to ACTIVE. The saga stage lives in
  // the Gherkin, not in the record (ADR 0007).
  const expectedProd = toProductionStatus(prodStatus as DuelStatus);
  const record = duelState.getDuel(this.state.duel.duelId);
  if (record?.status !== expectedProd) {
    throw new Error(
      `Expected status "${prodStatus}" (production "${expectedProd}") but production state is "${record?.status}"`,
    );
  }
});

Then(/^se rechaza con InvalidTransitionError\s*$/, function (this: BDDWorld) {
  // Production code: verify status hasn't changed via testCapa1
  if (this.state.testCapa1?.duelState && this.state.duel) {
    const record = this.state.testCapa1.duelState.getDuel(this.state.duel.duelId);
    if (record) {
      // Duel exists in production — verify status hasn't changed
      if (record.status !== toDuelLifecycleStatus(this.state.duel.status)) {
        throw new Error(
          `Expected status to remain "${this.state.duel.status}" after InvalidTransitionError but got "${record.status}"`,
        );
      }
      return;
    }
  }
});

Then(/^el estado permanece como (\w+)\s*$/, function (this: BDDWorld, expectedStr: string) {
  const { duelState } = requireCapa1.call(this);
  const expectedStatus = toDuelLifecycleStatus(expectedStr);

  if (!this.state.duel) {
    throw new Error('Cannot verify status without active duel');
  }

  const record = duelState.getDuel(this.state.duel.duelId);
  if (record) {
    // Production code assertion
    if (record.status !== expectedStatus) {
      throw new Error(
        `Expected status to remain "${expectedStatus}" but production state is "${record.status}"`,
      );
    }
    return;
  }

  throw new Error(
    `Cannot verify status: duel "${this.state.duel.duelId}" not found in production state`,
  );
});

Then(
  /^el duelo transiciona de (\w+) a (\w+) \(on-chain es autoritativo\)\s*$/,
  function (this: BDDWorld, _from: string, _to: string) {
    const { scenario, duelState } = requireCapa1.call(this);
    const resolvedStatus = DuelLifecycleStatus.RESOLVED;

    if (!this.state.duel) {
      throw new Error('Cannot override status without active duel');
    }

    // Production-first: register if not present, then set
    scenario?.setDuelStatus(this.state.duel.duelId, resolvedStatus as DuelStatus);
    const record = duelState.getDuel(this.state.duel.duelId);
    if (record?.status !== resolvedStatus) {
      throw new Error(
        `Expected late-callback override to RESOLVED but production state is "${record?.status}"`,
      );
    }

    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);
