#!/usr/bin/env node
/**
 * Env doc-surface stage runner (ci-local env-sync): executes both pin suites
 * and both gates UNCONDITIONALLY (the workflow's if: always(), mirrored
 * locally) and aggregates — every failure class surfaces in one run instead
 * of forcing a round-trip per failure (JD re-judgment round 2 finding
 * A2-005: the && chain skipped the format gate when the sync gate was red).
 *
 * Cross-platform by construction: no `;` / `$?` shell syntax (the ci-local
 * spawn uses shell:true, which is cmd.exe on Windows).
 *
 * Exit 0 = all four green. Exit 1 = at least one red (all four still ran).
 */

import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const steps = [
  {
    name: 'env-sync pin suite',
    cmd: [
      'node',
      '--test',
      resolve(dirname(fileURLToPath(import.meta.url)), 'check-env-sync.test.mjs'),
    ],
  },
  {
    name: 'env-format pin suite',
    cmd: [
      'node',
      '--test',
      resolve(dirname(fileURLToPath(import.meta.url)), 'check-env-format.test.mjs'),
    ],
  },
  {
    name: 'check-env-sync gate',
    cmd: ['node', resolve(dirname(fileURLToPath(import.meta.url)), 'check-env-sync.mjs')],
  },
  {
    name: 'check-env-format gate',
    cmd: ['node', resolve(dirname(fileURLToPath(import.meta.url)), 'check-env-format.mjs')],
  },
];

let failed = 0;
for (const { name, cmd } of steps) {
  const r = spawnSync(cmd[0], cmd.slice(1), { stdio: 'inherit' });
  if (r.status !== 0) {
    failed++;
    console.error(`[env-sync-stage] ${name} FAILED (rc ${r.status})`);
  }
}
process.exit(failed === 0 ? 0 : 1);
