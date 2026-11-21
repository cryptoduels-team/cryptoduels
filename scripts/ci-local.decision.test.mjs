/** ci-local.decision.test.mjs — ci-local pure decision layer (ADR-0039): classifyStages / selectStages / isBinaryAvailable / getRunnableStages. Runner tests: scripts/ci-local.test.mjs. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { classifyStages, getRunnableStages, isBinaryAvailable, selectStages } from './ci-local.mjs';
import { st } from './lib/ci-local-test-utils.mjs';

describe('selectStages — re-running one stage instead of the whole gate', () => {
  const stages = [
    { name: 'type-check' },
    { name: 'web-tests' },
    { name: 'contracts', cwd: 'contracts' },
  ];

  test('no --only keeps every stage', () => {
    assert.deepEqual(
      selectStages(stages, []).map((s) => s.name),
      ['type-check', 'web-tests', 'contracts'],
    );
  });

  test('names are matched exactly, in declaration order, not in argument order', () => {
    assert.deepEqual(
      selectStages(stages, ['contracts', 'web-tests']).map((s) => s.name),
      ['web-tests', 'contracts'],
    );
  });

  test('an unknown name fails loudly instead of running the full gate', () => {
    // Falling back to the full gate after a typo would waste exactly the
    // time the flag exists to save.
    assert.throws(() => selectStages(stages, ['web-test']), /web-test/);
    assert.throws(() => selectStages(stages, ['web-test']), /web-tests/);
  });
});

describe('isBinaryAvailable', () => {
  test('returns true for an installed binary (sh)', () => {
    assert.equal(isBinaryAvailable('sh'), true);
  });

  test('returns false for a non-existent binary', () => {
    assert.equal(isBinaryAvailable('nonexistent-binary-xyz-12345'), false);
  });
});

describe('classifyStages', () => {
  test('skips when probe says the binary is missing', () => {
    const { skipped, runnable } = classifyStages(
      [st('slither-stub', 'slither --version')],
      () => false,
    );

    assert.equal(skipped.length, 1, 'expected one skipped stage');
    assert.equal(skipped[0].name, 'slither-stub');
    assert.ok(skipped[0].skipReason?.includes('slither'), 'reason mentions slither');
    assert.equal(runnable.length, 0, 'nothing runnable');
  });

  test('runs when probe says the binary is present', () => {
    const { skipped, runnable } = classifyStages(
      [st('slither-stub', 'slither --version')],
      () => true,
    );

    assert.equal(skipped.length, 0, 'nothing skipped');
    assert.equal(runnable.length, 1, 'one runnable stage');
    assert.equal(runnable[0].name, 'slither-stub');
  });

  test('skips Linux-only stages on non-Linux', () => {
    const { skipped, runnable } = classifyStages(
      [st('forge', 'forge test', { linux: true })],
      () => true,
    );

    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].name, 'forge');
    assert.ok(skipped[0].skipReason.includes('Linux'), 'reason mentions Linux');
    assert.equal(runnable.length, 0);
  });

  test('honours skipIf — stage with skipIf returning a reason is skipped', () => {
    const { skipped, runnable } = classifyStages(
      [
        st('conditional', 'node conditional.mjs', {
          skipIf: () => 'conditionally disabled by policy',
        }),
      ],
      () => true,
    );

    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].name, 'conditional');
    assert.equal(skipped[0].skipReason, 'conditionally disabled by policy');
    assert.equal(runnable.length, 0);
  });

  test('skipIf returning null means run', () => {
    const { skipped, runnable } = classifyStages(
      [st('conditional-ok', 'node conditional.mjs', { skipIf: () => null })],
      () => true,
    );

    assert.equal(skipped.length, 0, 'nothing skipped');
    assert.equal(runnable.length, 1, 'one runnable stage');
  });
});

describe('getRunnableStages', () => {
  test('preserves declaration order', () => {
    const stages = [
      st('z-last', 'node x.mjs'),
      st('m-mid', 'node y.mjs'),
      st('a-first', 'node z.mjs'),
    ];
    const runnable = getRunnableStages(stages, () => true);

    assert.deepEqual(
      runnable.map((s) => s.name),
      ['z-last', 'm-mid', 'a-first'],
      'order must match declaration order',
    );
  });

  test('excludes Linux-only stages', () => {
    const stages = [
      st('always-run', 'node x.mjs'),
      st('linux-only', 'forge test', { linux: true }),
    ];
    const runnable = getRunnableStages(stages, () => true);

    assert.ok(
      runnable.some((s) => s.name === 'always-run'),
      "'always-run' must be runnable",
    );
    assert.ok(
      !runnable.some((s) => s.name === 'linux-only') || process.platform.startsWith('linux'),
      "'linux-only' is only runnable on Linux",
    );
  });
});
