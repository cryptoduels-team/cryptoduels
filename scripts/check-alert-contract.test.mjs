/**
 * Tests for the alert contract gate.
 *
 * The case that matters is the one that produced this file: someone renames a
 * log action, the query keeps pointing at the old name, and the monitor stays
 * green forever. That must fail here instead of at 3 a.m.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  actionsInQuery,
  collectEmittedActions,
  slugifyHeading,
  validateAlerts,
} from './check-alert-contract.mjs';

const EMITTED = collectEmittedActions([
  { text: "logger.info({ action: 'duel_expiration' }, 'x');" },
  { text: "logger.info('balance:tier_change', { duelsServable: 1 });" },
  { text: "logger.warn({ action: 'vrf_sla_missed', meta: 1 }, 'y');" },
  { text: "logger.error({ action: 'vrf_fulfill_failed' }, 'z');" },
]);

const monitor = (over = {}) => ({
  name: 'duels-expiring',
  severity: 'critical',
  why: 'because',
  type: 'threshold',
  apl: "['cryptoduels-worker'] | where action == 'duel_expiration' | summarize count() by bin(_time, 5m)",
  frequencyMinutes: 5,
  rangeMinutes: 15,
  threshold: 0,
  comparison: 'above',
  runbook: 'docs/runbooks/alerts-axiom.md#duels-expiring',
  ...over,
});

test('collects every emitted action literal, in both call styles', () => {
  assert.deepEqual([...EMITTED].sort(), [
    'balance:tier_change',
    'duel_expiration',
    'vrf_fulfill_failed',
    'vrf_sla_missed',
  ]);
});

test('collects the positional logger style, which is the documented signature', () => {
  const collected = collectEmittedActions([
    { text: "logger.error('balance:emergency', { x: 1 });" },
  ]);
  assert.deepEqual([...collected], ['balance:emergency']);
});

test('slugifies headings the way GitHub anchors do', () => {
  assert.equal(
    slugifyHeading('3. Alerta de saldo: en duelos servibles, no en RON'),
    '3-alerta-de-saldo-en-duelos-servibles-no-en-ron',
  );
  assert.equal(slugifyHeading('duels-expiring'), 'duels-expiring');
});

test('reads the real Axiom field form, where OTLP flattens to attributes.action', () => {
  assert.deepEqual([...actionsInQuery("| where ['attributes.action'] == 'a'")], ['a']);
  assert.deepEqual([...actionsInQuery("| where ['attributes.action'] in ('a', 'b')")].sort(), [
    'a',
    'b',
  ]);
});

test('reads both equality and in-list filters', () => {
  assert.deepEqual([...actionsInQuery("| where action == 'a'")], ['a']);
  assert.deepEqual([...actionsInQuery("| where action in ('a', 'b')")].sort(), ['a', 'b']);
});

test('a query on a renamed action fails, naming the monitor and the action', () => {
  const problems = validateAlerts(
    { monitors: [monitor({ apl: "['d'] | where action == 'duel_expiration_renamed'" })] },
    EMITTED,
    () => true,
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /duels-expiring/);
  assert.match(problems[0], /duel_expiration_renamed/);
  assert.match(problems[0], /never emits/);
});

test('an in-list query fails when one member is not emitted', () => {
  const problems = validateAlerts(
    { monitors: [monitor({ apl: "['d'] | where action in ('vrf_sla_missed', 'ghost')" })] },
    EMITTED,
    () => true,
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /ghost/);
});

test('a valid spec produces no problems', () => {
  assert.deepEqual(
    validateAlerts({ monitors: [monitor()] }, EMITTED, () => true),
    [],
  );
});

test('a query with no action filter is rejected: it would alert on everything', () => {
  const problems = validateAlerts(
    { monitors: [monitor({ apl: "['d'] | summarize count() by bin(_time, 5m)" })] },
    EMITTED,
    () => true,
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /filters on no action/);
});

test('missing threshold fields are reported per field', () => {
  const { threshold, ...withoutThreshold } = monitor();
  void threshold;
  const problems = validateAlerts({ monitors: [withoutThreshold] }, EMITTED, () => true);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /missing field "threshold"/);
});

test('severity and comparison are constrained to known values', () => {
  const problems = validateAlerts(
    { monitors: [monitor({ severity: 'urgent', comparison: 'bigger' })] },
    EMITTED,
    () => true,
  );
  assert.equal(problems.length, 2);
  assert.ok(problems.some((p) => /severity/.test(p)));
  assert.ok(problems.some((p) => /comparison/.test(p)));
});

test('duplicate names and non-kebab names are rejected', () => {
  const problems = validateAlerts(
    {
      monitors: [
        monitor(),
        monitor({ name: 'duels-expiring' }),
        monitor({ name: 'Duels_Expiring' }),
      ],
    },
    EMITTED,
    () => true,
  );
  assert.ok(problems.some((p) => /duplicate monitor name/.test(p)));
  assert.ok(problems.some((p) => /kebab-case/.test(p)));
});

test('a missing runbook or anchor is caught, so an alert cannot point at nothing', () => {
  const problems = validateAlerts(
    { monitors: [monitor({ runbook: 'docs/runbooks/nope.md#x' })] },
    EMITTED,
    () => false,
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /does not exist/);

  const noAnchor = validateAlerts(
    { monitors: [monitor({ runbook: 'docs/runbooks/alerts-axiom.md#missing-anchor' })] },
    EMITTED,
    Object.assign(() => true, { read: () => '## Duels expiring\n' }),
  );
  assert.equal(noAnchor.length, 1);
  assert.match(noAnchor[0], /no matching heading/);
});

test('an empty spec fails loudly instead of passing silently', () => {
  assert.deepEqual(
    validateAlerts({ monitors: [] }, EMITTED, () => true),
    ['spec has no monitors'],
  );
  assert.deepEqual(
    validateAlerts({}, EMITTED, () => true),
    ['spec has no monitors'],
  );
});

test('R6: rejects attributes.action — R1 already guarantees it for every queried action', () => {
  const problems = validateAlerts(
    { monitors: [monitor({ requiresDeployedField: ['attributes.action'] })] },
    EMITTED,
    () => true,
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /tautology/);
});

test('R6: rejects the tautology inside a mixed list (membership, not exact-length)', () => {
  const problems = validateAlerts(
    { monitors: [monitor({ requiresDeployedField: ['attributes.action', 'attributes.x'] })] },
    EMITTED,
    () => true,
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /tautology/);
});

test('R6: accepts a non-tautological field (duelsServable — never guaranteed by R1)', () => {
  const problems = validateAlerts(
    { monitors: [monitor({ requiresDeployedField: ['attributes.duelsServable'] })] },
    EMITTED,
    () => true,
  );
  assert.deepEqual(problems, []);
});
