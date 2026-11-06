/**
 * Keeps the two `DuelLifecycleStatus` declarations in step.
 *
 * The value is declared twice on purpose: `bdd-world-model.ts` uses it at
 * runtime (so it needs a local binding) and `bdd-world-types.ts` is the
 * type-only module. They drifted apart once — `EXPIRED` was added to one and
 * not the other, and the step whitelist then rejected a state the worker
 * really reaches. Re-exporting would remove the duplicate but break the local
 * binding, so the duplicate stays and this test is what was missing.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DuelLifecycleStatus as FromModel } from './bdd-world-model.js';
import { DuelLifecycleStatus as FromTypes } from './bdd-world-types.js';

describe('DuelLifecycleStatus — the two declarations agree', () => {
  it('PARITY.1 — both modules expose the same keys and values', () => {
    assert.deepEqual(Object.keys(FromModel).sort(), Object.keys(FromTypes).sort());
    for (const key of Object.keys(FromModel)) {
      assert.equal(
        (FromModel as Record<string, string>)[key],
        (FromTypes as Record<string, string>)[key],
        `key ${key} differs between bdd-world-model and bdd-world-types`,
      );
    }
  });

  it('PARITY.2 — EXPIRED is present, because production can hold it', () => {
    // ADR-0021: an expired duel is refunded permissionlessly. A BDD vocabulary
    // without it cannot name a state the worker really reaches.
    assert.equal(FromModel.EXPIRED, 'EXPIRED');
    assert.equal(FromTypes.EXPIRED, 'EXPIRED');
  });
});
