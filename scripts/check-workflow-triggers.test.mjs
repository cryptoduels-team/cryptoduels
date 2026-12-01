// check-workflow-triggers.test.mjs — fixtures prove the gate fails on
// forbidden triggers and passes on schedule/dispatch (JD-A-001, 2026-12-01).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { checkWorkflows, main, topOnTriggers } from './check-workflow-triggers.mjs';

function makeDir(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-triggers-'));
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

test('RED — pull_request trigger is a violation', () => {
  const dir = makeDir({
    'x.yml':
      'name: X\non:\n  schedule:\n    - cron: "0 3 */4 * *"\n  pull_request:\n    branches: [main]\n',
  });
  const v = checkWorkflows(dir);
  assert.equal(v.length, 1);
  assert.equal(v[0].trigger, 'pull_request');
});

test('RED — push, pull_request_target and workflow_run are violations', () => {
  const dir = makeDir({
    'a.yml': 'on: [push, schedule]\n',
    'b.yml': 'on:\n  pull_request_target:\n    types: [opened]\n',
    'c.yml': 'on:\n  workflow_run:\n    workflows: [X]\n',
  });
  const v = checkWorkflows(dir);
  assert.deepEqual(v.map((x) => x.trigger).sort(), ['pull_request_target', 'push', 'workflow_run']);
});

test('GREEN — schedule and workflow_dispatch are allowed', () => {
  const dir = makeDir({
    'x.yml': 'name: X\non:\n  schedule:\n    - cron: "0 3 */4 * *"\n  workflow_dispatch:\n',
  });
  assert.deepEqual(checkWorkflows(dir), []);
});

test('GREEN — the real tree is clean', () => {
  assert.deepEqual(checkWorkflows(), []);
});

test('topOnTriggers — nested keys under a trigger are not triggers', () => {
  const t = topOnTriggers(
    'on:\n  schedule:\n    - cron: "0 3 */4 * *"\n  pull_request:\n    branches: [main]\n    types: [opened]\njobs:\n  x:\n',
  );
  assert.deepEqual(t, ['schedule', 'pull_request']);
});

test('topOnTriggers — flow style `on: [push, schedule]` itemizes', () => {
  const t = topOnTriggers('on: [push, schedule]\njobs: {}\n');
  assert.deepEqual(t, ['push', 'schedule']);
});

test('main exits 1 on violation and 0 on clean (exit-code channel)', () => {
  const dir = makeDir({ 'x.yml': 'on:\n  pull_request:\n' });
  assert.equal(main(dir), 1);
  const clean = makeDir({ 'x.yml': 'on:\n  schedule:\n' });
  assert.equal(main(clean), 0);
});
