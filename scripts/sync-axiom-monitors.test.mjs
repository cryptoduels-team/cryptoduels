/**
 * Tests for the Axiom monitor sync.
 *
 * The failure this prevents is quiet: a monitor edited by hand in the console
 * drifts from the versioned spec, or a rename leaves the spec pointing at a
 * monitor that no longer exists. Both must be visible as a diff, and a second
 * run must change nothing.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  authHeaders,
  changedFields,
  planChanges,
  resolveNotifierIds,
  summarizeDrift,
  toAxiomMonitor,
} from './sync-axiom-monitors.mjs';

const SPEC_MONITOR = {
  name: 'duels-expiring',
  severity: 'critical',
  why: 'the Phase 3 criterion',
  type: 'threshold',
  apl: "['cryptoduels-worker'] | where action == 'duel_expiration' | summarize count()",
  frequencyMinutes: 5,
  rangeMinutes: 15,
  threshold: 0,
  comparison: 'above',
  runbook: 'docs/runbooks/alerts-axiom.md#duels-expiring',
};

const spec = { monitors: [SPEC_MONITOR] };
const NOTIFIER = ['notif-1'];

test('maps the spec to an Axiom threshold monitor', () => {
  const body = toAxiomMonitor(SPEC_MONITOR, NOTIFIER);
  assert.equal(body.type, 'Threshold');
  assert.equal(body.aplQuery, SPEC_MONITOR.apl);
  assert.equal(body.operator, 'Above');
  assert.equal(body.intervalMinutes, 5);
  assert.equal(body.rangeMinutes, 15);
  assert.deepEqual(body.notifierIds, NOTIFIER);
  assert.equal(body.description, 'the Phase 3 criterion');
});

test('alerts on no data, so a silent worker is not read as zero failures', () => {
  assert.equal(toAxiomMonitor(SPEC_MONITOR, NOTIFIER).alertOnNoData, true);
});

test('refuses to build a monitor with no notifier', () => {
  assert.throws(() => toAxiomMonitor(SPEC_MONITOR, []), /no notifier id/);
  assert.throws(() => toAxiomMonitor(SPEC_MONITOR), /no notifier id/);
});

test('rejects a comparison wording the API does not have', () => {
  assert.throws(
    () => toAxiomMonitor({ ...SPEC_MONITOR, comparison: 'bigger' }, NOTIFIER),
    /unknown comparison/,
  );
});

test('plans a create when the monitor does not exist', () => {
  const [step] = planChanges(spec, [], NOTIFIER);
  assert.equal(step.action, 'create');
  assert.equal(step.name, 'duels-expiring');
});

test('plans unchanged when the existing monitor already matches, so a rerun is a no-op', () => {
  const existing = [{ id: 'mon-1', ...toAxiomMonitor(SPEC_MONITOR, NOTIFIER) }];
  const [step] = planChanges(spec, existing, NOTIFIER);
  assert.equal(step.action, 'unchanged');
});

test('plans an update naming the changed fields when drift exists', () => {
  const existing = [{ id: 'mon-1', ...toAxiomMonitor(SPEC_MONITOR, NOTIFIER), threshold: 5 }];
  const [step] = planChanges(spec, existing, NOTIFIER);
  assert.equal(step.action, 'update');
  assert.equal(step.id, 'mon-1');
  assert.deepEqual(step.changed, ['threshold']);
});

test('a monitor waiting on a deployed field is pending, not a failure and not dropped', () => {
  const specWithPending = {
    monitors: [
      { ...SPEC_MONITOR, name: 'operator-balance-low', requiresDeployedField: ['attributes.x'] },
    ],
  };
  const [step] = planChanges(specWithPending, [], NOTIFIER);
  assert.equal(step.action, 'pending-deploy');
  assert.match(step.reason, /attributes.x/);
  const { ok, pending } = summarizeDrift([step]);
  assert.equal(ok, true);
  assert.equal(pending.length, 1);
});

test('pending monitors can be forced, for the run after deployment', () => {
  const specWithPending = {
    monitors: [{ ...SPEC_MONITOR, requiresDeployedField: ['attributes.x'] }],
  };
  const [step] = planChanges(specWithPending, [], NOTIFIER, { includePending: true });
  assert.equal(step.action, 'create');
});

test('verify passes only when every monitor already matches', () => {
  const existing = [{ id: 'mon-1', ...toAxiomMonitor(SPEC_MONITOR, NOTIFIER) }];
  assert.equal(summarizeDrift(planChanges(spec, existing, NOTIFIER)).ok, true);
});

test('verify reports a monitor missing from Axiom, naming it', () => {
  const { ok, drift } = summarizeDrift(planChanges(spec, [], NOTIFIER));
  assert.equal(ok, false);
  assert.deepEqual(
    drift.map((s) => [s.name, s.action]),
    [['duels-expiring', 'create']],
  );
});

test('notifier order is not a change', () => {
  const a = { notifierIds: ['a', 'b'] };
  const b = { notifierIds: ['b', 'a'] };
  assert.deepEqual(changedFields(a, b), []);
});

test('ignores fields this repository does not own', () => {
  const desired = toAxiomMonitor(SPEC_MONITOR, NOTIFIER);
  const existing = { ...desired, disabled: true, labelIds: ['x'], chart: false };
  assert.deepEqual(changedFields(existing, desired), []);
});

test('resolves the notifier by name, and says which exist when it cannot', () => {
  const notifiers = [
    { id: 'n1', name: 'Director email' },
    { id: 'n2', name: 'Slack' },
  ];
  assert.deepEqual(resolveNotifierIds(notifiers, 'Director email'), ['n1']);
  assert.throws(() => resolveNotifierIds(notifiers, 'Nope'), /Available: Director email, Slack/);
});

test('uses the only notifier when no name is given', () => {
  assert.deepEqual(resolveNotifierIds([{ id: 'n1', name: 'Director email' }]), ['n1']);
});

test('refuses to guess when several notifiers exist', () => {
  const notifiers = [
    { id: 'n1', name: 'a' },
    { id: 'n2', name: 'b' },
  ];
  assert.throws(() => resolveNotifierIds(notifiers), /pass --notifier/);
});

test('sends the org header, without which the API answers 400 and looks like a bad token', () => {
  const headers = authHeaders('tok', 'org-1');
  assert.equal(headers['X-Axiom-Org-Id'], 'org-1');
  assert.equal(headers.Authorization, 'Bearer tok');
  assert.equal('X-Axiom-Org-Id' in authHeaders('tok'), false);
});
