#!/usr/bin/env node
/**
 * Guards the turbo.json environment contract.
 *
 * Why this exists: the contract is invisible. Removing `globalEnv` entries or
 * adding a dead `globalPassThroughEnv` declaration changes cache behaviour
 * silently — no test fails, no build breaks, the symptom shows up later as a
 * stale artefact served in the wrong environment. Measured on 2026-11-03:
 * before `globalEnv` existed, `NODE_ENV=production` and `NODE_ENV=development`
 * produced the same build hash, and the development build does not emit
 * `public/sw.js`. Two full builds from the same tree differed only in that
 * variable.
 *
 * Three properties are asserted, each from a real defect class:
 *
 *   TE.1  `NODE_ENV` and `CI` are hashed. Both are branched on in production
 *         code (`apps/web/next.config.mjs`, the golden fixtures), so a cache
 *         entry built under one value must not serve the other.
 *   TE.2  No task has the same variable in both its own `env` and its own
 *         `passThroughEnv`. A variable may be globally passed through AND
 *         hashed for a specific task -- that is the intended shape (available
 *         everywhere, hashed where the output depends on it). Declaring it
 *         twice on the SAME task asserts "this changes the output" and "this
 *         does not" at once.
 *   TE.3  Every `globalPassThroughEnv` entry is actually read somewhere. A dead
 *         declaration is a lie about the contract, and it hides the moment the
 *         variable stops being used.
 *
 * Secrets are covered by TE.2 only in part: the rule is "never in `env` or
 * `globalEnv`", and TE.4 checks that directly.
 *
 * Run: node --test scripts/turbo-env-contract.test.mjs
 * (also wired into `pnpm test:hooks`)
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const TURBO = JSON.parse(readFileSync('turbo.json', 'utf8'));

const HASHED = [
  ...(TURBO.globalEnv ?? []),
  ...Object.values(TURBO.tasks ?? {}).flatMap((t) => t.env ?? []),
];
const PASSED_THROUGH = TURBO.globalPassThroughEnv ?? [];

/** True when the variable name is read anywhere in tracked source. */
function isReadSomewhere(name) {
  try {
    execFileSync('git', ['grep', '-l', '-F', name, '--', '*.ts', '*.tsx', '*.mjs', '*.js'], {
      stdio: 'pipe',
      maxBuffer: 32 * 1024 * 1024,
    });
    return true;
  } catch {
    // git grep exits 1 on no match; any other failure would be a real problem
    // but this helper only answers "was it found", so a miss is a miss.
    return false;
  }
}

/**
 * Variables consumed by a tool that runs as part of a task, not by our source.
 * Each one carries the reason; an entry without one is not allowed.
 */
const CONSUMED_BY_TOOLING = {
  ENABLE_EXPERIMENTAL_COREPACK:
    'read by Corepack during pnpm install on the Vercel build image, never by our code ' +
    '(.pi/skills/turborepo-monorepo/SKILL.md §pnpm 12 on Vercel)',
};

describe('turbo env contract', () => {
  it('TE.1 — NODE_ENV and CI are hashed', () => {
    for (const name of ['NODE_ENV', 'CI']) {
      assert.ok(
        TURBO.globalEnv?.includes(name),
        `${name} must be in globalEnv: it is branched on in production code, so a cache entry built under one value must not serve another`,
      );
    }
  });

  it('TE.2 — no task declares the same variable in both env and passThroughEnv', () => {
    const contradictions = Object.entries(TURBO.tasks ?? {}).flatMap(([task, cfg]) => {
      const hashed = new Set(cfg.env ?? []);
      return (cfg.passThroughEnv ?? []).filter((v) => hashed.has(v)).map((v) => `${task}: ${v}`);
    });
    assert.deepEqual(
      contradictions,
      [],
      `these tasks assert that a variable both does and does not change their output: ${contradictions.join(', ')}`,
    );
  });

  it('TE.3 — every pass-through entry is read somewhere', () => {
    const dead = PASSED_THROUGH.filter((v) => !isReadSomewhere(v) && !(v in CONSUMED_BY_TOOLING));
    assert.deepEqual(
      dead,
      [],
      `these globalPassThroughEnv entries are neither read in source nor registered as ` +
        `tooling-consumed, so the contract claims something nothing uses: ${dead.join(', ')}. ` +
        `If a tool reads it rather than our code, add it to CONSUMED_BY_TOOLING with the reason.`,
    );
  });

  it('TE.5 — every tooling allowlist entry states a reason', () => {
    const unreasoned = Object.entries(CONSUMED_BY_TOOLING)
      .filter(([, reason]) => typeof reason !== 'string' || reason.trim().length < 20)
      .map(([name]) => name);
    assert.deepEqual(
      unreasoned,
      [],
      `an allowlist entry without a written reason is a silent suppression: ${unreasoned.join(', ')}`,
    );
  });

  it('TE.4 — no secret is hashed', () => {
    const SECRET = /PRIVATE_KEY|SECRET|TOKEN|HEADERS/;
    const leaked = HASHED.filter((v) => SECRET.test(v));
    assert.deepEqual(
      leaked,
      [],
      `secrets must never be hashed — they end up in the cache key and can leak through cache artifacts: ${leaked.join(', ')}`,
    );
  });
});
