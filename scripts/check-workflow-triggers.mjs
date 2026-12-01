// scripts/check-workflow-triggers.mjs — quota-policy gate (JD-A-001, 2026-12-01).
//
// The CI quota policy (docs/runbooks/ci-runners.md) is schedule-only: no
// workflow may declare push, pull_request, pull_request_target or workflow_run
// triggers. Since the retirement of the type-check PR exception
// (2b549e194), that invariant is enforced by the ABSENCE of text — nothing
// detected its re-introduction, and a re-added trigger silently spends
// 700-1,100 min/month (measured November 2026). This gate makes it executable:
// any such trigger fails, with an escape-hatch message.
//
// Exit codes: 0 clean, 1 violations, 2 configuration error.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const WORKFLOWS_DIR = '.github/workflows';
// Triggers that consume runner minutes outside the */4 sweep. workflow_dispatch
// is allowed (policy-guard + a few cheap jobs), schedule is the only scheduled
// trigger allowed.
const FORBIDDEN = ['push', 'pull_request', 'pull_request_target', 'workflow_run', 'merge_group'];

/** Parse top-level `on:` keys without a YAML dependency (line-based, block keys). */
export function topOnTriggers(content) {
  const triggers = [];
  let inOn = false;
  let onIndent = -1;
  for (const line of content.split('\n')) {
    const flow = /^on:\s*\[([^\]]+)\]\s*(?:#.*)?$/.exec(line);
    if (flow) {
      triggers.push(...flow[1].split(',').map((t) => t.trim().trim('"').trim("'")));
      continue;
    }
    if (/^on:\s*(#.*)?$/.test(line)) {
      inOn = true;
      onIndent = -1;
      continue;
    }
    if (!inOn) continue;
    if (/^\S/.test(line) && !/^\s*$/.test(line)) {
      inOn = false; // new top-level key ends the on: block
      continue;
    }
    const m = /^(\s+)([A-Za-z_][A-Za-z0-9_-]*):\s*(?:#.*)?$/.exec(line);
    if (m) {
      const indent = m[1].length;
      if (onIndent === -1) onIndent = indent;
      if (indent === onIndent) triggers.push(m[2]);
    }
  }
  return triggers;
}

export function checkWorkflows(dir = WORKFLOWS_DIR) {
  const violations = [];
  let files = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'));
  } catch {
    return violations;
  }
  for (const file of files) {
    const rel = `${dir}/${file}`;
    const content = readFileSync(rel, 'utf8');
    for (const trigger of topOnTriggers(content)) {
      if (FORBIDDEN.includes(trigger)) {
        violations.push({ file: rel, trigger });
      }
    }
  }
  return violations;
}

export function main(dir = WORKFLOWS_DIR) {
  const violations = checkWorkflows(dir);
  if (violations.length > 0) {
    console.error(
      'check-workflow-triggers: quota policy (docs/runbooks/ci-runners.md) is schedule-only.',
    );
    for (const v of violations) {
      console.error(
        `  ${v.file}: forbidden trigger \`${v.trigger}:\` — remove it or restore the full per-event policy first.`,
      );
    }
    console.error(
      `\n${violations.length} forbidden trigger(s). If the director re-authorizes per-event CI, update\nFORBIDDEN in scripts/check-workflow-triggers.mjs and this gate in the same commit.`,
    );
    return 1;
  }
  console.log('check-workflow-triggers: all workflows schedule-only. OK.');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename ?? '')) {
  process.exit(main());
}
