#!/usr/bin/env node
/**
 * Sync the production monitors from `ops/axiom-alerts.json` into Axiom.
 *
 * Five monitors configured by hand in a web console are five monitors that drift,
 * get renamed, or silently stop existing. The spec is versioned; this makes the
 * console match it, keyed by monitor name, so a second run changes nothing.
 *
 * Idempotency is by name: an existing monitor with the same name is updated in
 * place, a new name is created, and an unchanged one is left alone. Only the
 * fields this repository owns are compared, so drift from someone toggling a
 * checkbox in the console does not produce a permanent diff.
 *
 * Usage:
 *   AXIOM_API_TOKEN=... node scripts/sync-axiom-monitors.mjs --dry-run
 *   AXIOM_API_TOKEN=... node scripts/sync-axiom-monitors.mjs --apply --notifier "Director email"
 *
 * `--dry-run` needs no token: it prints the exact bodies it would send.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/is-main.mjs';

const API = process.env.AXIOM_API_URL ?? 'https://api.axiom.co';

/** Spec comparison wording to the API enum. Anything else is a spec error. */
const OPERATOR = {
  above: 'Above',
  'above or equal': 'AboveOrEqual',
  below: 'Below',
  'below or equal': 'BelowOrEqual',
};

/** Fields this repository owns; everything else in Axiom is left as configured. */
export const MANAGED_FIELDS = [
  'aplQuery',
  'intervalMinutes',
  'rangeMinutes',
  'operator',
  'threshold',
  'description',
  'notifierIds',
];

/**
 * One spec monitor as an Axiom monitor body.
 *
 * `type` is always Threshold: every monitor here asks "did this count cross a
 * number", which is exactly what Threshold means. A MatchEvent monitor would
 * fire on prose rather than on a count, and the counts are the point.
 */
export function toAxiomMonitor(specMonitor, notifierIds) {
  const operator = OPERATOR[specMonitor.comparison];
  if (!operator)
    throw new Error(`${specMonitor.name}: unknown comparison "${specMonitor.comparison}"`);
  if (!Array.isArray(notifierIds) || notifierIds.length === 0) {
    throw new Error(
      `${specMonitor.name}: no notifier id resolved — an alert that cannot notify is a log line`,
    );
  }
  return {
    name: specMonitor.name,
    type: 'Threshold',
    // The API field is aplQuery; the docs table calls it "apl" and the service
    // rejects that with "one of aplQuery or mplQuery is required".
    aplQuery: specMonitor.apl,
    intervalMinutes: specMonitor.frequencyMinutes,
    rangeMinutes: specMonitor.rangeMinutes,
    operator,
    threshold: specMonitor.threshold,
    description: specMonitor.why,
    notifierIds,
    // A gap in logs is not the same as zero failures: if the worker stops
    // shipping, no monitor would fire on a count of zero. Alerting on no data
    // turns "silence" into a signal instead of into a false all-clear.
    alertOnNoData: true,
  };
}

/** Which managed fields differ between what exists and what the spec wants. */
export function changedFields(existing, desired) {
  const changed = [];
  for (const field of MANAGED_FIELDS) {
    const a = existing?.[field];
    const b = desired?.[field];
    if (field === 'notifierIds') {
      const left = [...(a ?? [])].sort();
      const right = [...(b ?? [])].sort();
      if (left.join(',') !== right.join(',')) changed.push(field);
      continue;
    }
    if (a !== b) changed.push(field);
  }
  return changed;
}

/** What to do for every monitor in the spec, given what already exists. */
export function planChanges(spec, existing, notifierIds, { includePending = false } = {}) {
  const byName = new Map(existing.map((m) => [m.name, m]));
  return spec.monitors.map((specMonitor) => {
    const desired = toAxiomMonitor(specMonitor, notifierIds);
    // Axiom rejects a query that references a field it has never ingested, so a
    // monitor waiting on a worker deployment would abort the whole apply
    // halfway through. It is reported as pending instead of silently dropped.
    if (specMonitor.requiresDeployedField && !includePending) {
      return {
        action: 'pending-deploy',
        name: desired.name,
        reason: `needs ${specMonitor.requiresDeployedField.join(', ')} ingested first`,
      };
    }
    const found = byName.get(desired.name);
    if (!found) return { action: 'create', name: desired.name, payload: desired };
    const changed = changedFields(found, desired);
    if (changed.length === 0) return { action: 'unchanged', name: desired.name };
    return { action: 'update', name: desired.name, id: found.id, changed, payload: desired };
  });
}

/** Resolve the notifier ids to attach, from a name, or the only one that exists. */
export function resolveNotifierIds(notifiers, requestedName) {
  if (requestedName) {
    const match = notifiers.filter((n) => n.name === requestedName);
    if (match.length === 0) {
      throw new Error(
        `notifier "${requestedName}" not found. Available: ${notifiers.map((n) => n.name).join(', ') || '(none)'}`,
      );
    }
    return [match[0].id];
  }
  if (notifiers.length === 1) return [notifiers[0].id];
  throw new Error(
    `pass --notifier <name>: ${notifiers.length} notifiers exist (${notifiers.map((n) => n.name).join(', ')})`,
  );
}

/**
 * Auth headers for the Axiom API.
 *
 * The org header is not optional for an org-scoped token: without it the API
 * answers 400 `'X-AXIOM-ORG-ID' header must be set`, which reads like an auth
 * failure and sends you looking for the wrong problem.
 */
export function authHeaders(token, orgId) {
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  if (orgId) headers['X-Axiom-Org-Id'] = orgId;
  return headers;
}

async function api(path, init = {}) {
  const token = process.env.AXIOM_API_TOKEN;
  if (!token) {
    throw new Error('AXIOM_API_TOKEN is required to talk to Axiom (--apply and --verify)');
  }
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { ...authHeaders(token, process.env.AXIOM_ORG_ID), ...init.headers },
  });
  if (!response.ok) {
    throw new Error(`${path} failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

/**
 * Read-only verdict on whether Axiom already matches the spec.
 *
 * `--apply` writing without a way to check the result is how a monitor set
 * drifts back: the console is edited by hand and nobody notices until an
 * incident is over. This answers the only question that matters afterwards.
 */
export function summarizeDrift(plan) {
  const drift = plan.filter(
    (step) => step.action !== 'unchanged' && step.action !== 'pending-deploy',
  );
  const pending = plan.filter((step) => step.action === 'pending-deploy');
  return { ok: drift.length === 0, drift, pending };
}

async function main() {
  const root = process.cwd();
  const spec = JSON.parse(readFileSync(join(root, 'ops', 'axiom-alerts.json'), 'utf8'));
  const apply = process.argv.includes('--apply');
  const verify = process.argv.includes('--verify');
  const notifierArg = process.argv[process.argv.indexOf('--notifier') + 1];
  const requestedNotifier = process.argv.includes('--notifier') ? notifierArg : undefined;

  if (!apply && !verify) {
    // No token needed: build the payloads so the proposed change is reviewable
    // before anything is written.
    const plan = spec.monitors.map((m) => ({
      action: 'would-create-or-update',
      name: m.name,
      payload: toAxiomMonitor(m, ['<notifier-id>']),
    }));
    console.log(JSON.stringify({ mode: 'dry-run', monitors: plan }, null, 2));
    return;
  }

  const [notifiers, monitors] = await Promise.all([api('/v2/notifiers'), api('/v2/monitors')]);
  const notifierIds = resolveNotifierIds(notifiers, requestedNotifier);
  const plan = planChanges(spec, monitors, notifierIds);

  if (verify) {
    const { ok, drift, pending } = summarizeDrift(plan);
    for (const step of pending) console.log(`pending    ${step.name} (${step.reason})`);
    if (ok) {
      console.log(
        `verify: OK — ${plan.length - pending.length} monitors match the spec, ${pending.length} pending deployment`,
      );
      return;
    }
    console.error(`verify: ${drift.length} monitor(s) do not match the spec`);
    for (const step of drift) {
      const detail =
        step.action === 'create' ? 'missing in Axiom' : `differs: ${step.changed.join(', ')}`;
      console.error(`  - ${step.name}: ${detail}`);
    }
    process.exit(1);
  }

  for (const step of plan) {
    if (step.action === 'unchanged') {
      console.log(`unchanged  ${step.name}`);
      continue;
    }
    if (step.action === 'pending-deploy') {
      console.log(`pending    ${step.name} (${step.reason}) — run again after deploying`);
      continue;
    }
    if (step.action === 'create') {
      await api('/v2/monitors', { method: 'POST', body: JSON.stringify(step.payload) });
      console.log(`created    ${step.name}`);
      continue;
    }
    await api(`/v2/monitors/${step.id}`, { method: 'PUT', body: JSON.stringify(step.payload) });
    console.log(`updated    ${step.name} (${step.changed.join(', ')})`);
  }
}

if (isMain(import.meta.url)) await main();
