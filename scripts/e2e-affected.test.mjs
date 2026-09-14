import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CRITICAL_SPECS, selectE2eSpecs } from './e2e-affected.mjs';

const crit = 'e2e/wallet.spec.ts';

test('the money paths are always selected, whatever changed', () => {
  for (const changed of [
    'apps/web/src/landing/Hero.tsx',
    'apps/web/src/matchmaking/queue.ts',
    'README.md',
    'apps/web/src/shared/ui/button.tsx',
  ]) {
    const { critical } = selectE2eSpecs([changed]);
    assert.deepEqual(critical, CRITICAL_SPECS, `critical set wrong for ${changed}`);
    assert.ok(critical.includes(crit), 'wallet must always be in the critical set');
  }
});

test('an area change selects that area spec as advisory', () => {
  const { advisory, full } = selectE2eSpecs(['apps/web/src/lobby/LobbyGrid.tsx']);
  assert.equal(full, false);
  assert.deepEqual(advisory, ['e2e/lobby.spec.ts', 'e2e/navigation.spec.ts']);
});

test('a duel change is covered by the blocking set, not repeated in the advisory one', () => {
  const { critical, advisory, full } = selectE2eSpecs(['apps/web/src/games/pong/Pong.tsx']);
  assert.equal(full, false);
  assert.deepEqual(critical, CRITICAL_SPECS);
  for (const spec of ['e2e/duel-skill.spec.ts', 'e2e/duel-vrf.spec.ts', 'e2e/pong-duel.spec.ts']) {
    assert.ok(critical.includes(spec), `${spec} must block as a money path`);
    assert.ok(!advisory.includes(spec), `${spec} must not run twice`);
  }
});

test('a wallet change stays scoped to the wallet area', () => {
  const { advisory, full, reason } = selectE2eSpecs(['apps/web/src/wallet/Balance.tsx']);
  assert.equal(full, false, 'wallet has its own spec and must not widen the run');
  assert.deepEqual(advisory, []);
  assert.match(reason, /wallet/);
});

test('an unmapped change falls back to the whole suite, never to nothing', () => {
  for (const changed of [
    'apps/web/src/shared/lib/format.ts',
    'apps/web/next.config.mjs',
    'packages/shared/src/types/duel.ts',
    '.github/workflows/e2e.yml',
    'apps/web/app/layout.tsx',
  ]) {
    const { full, advisory } = selectE2eSpecs([changed]);
    assert.equal(full, true, `${changed} must widen the run to everything`);
    assert.ok(advisory.length >= 10, `${changed} must select every spec, got ${advisory.length}`);
  }
});

test('only .ts specs are ever selected: the deleted .js duplicates cannot come back', () => {
  const changed = [
    'apps/web/src/lobby/LobbyGrid.tsx',
    'apps/web/src/wallet/Balance.tsx',
    'apps/web/src/shared/ui/button.tsx',
  ];
  const { critical, advisory } = selectE2eSpecs(changed);
  for (const spec of [...critical, ...advisory]) {
    assert.ok(spec.endsWith('.spec.ts'), `non-.ts spec selected: ${spec}`);
  }
});

test('selection is deterministic and duplicate-free', () => {
  const changed = [
    'apps/web/src/lobby/A.tsx',
    'apps/web/src/lobby/B.tsx',
    'apps/web/src/history/C.tsx',
  ];
  const first = selectE2eSpecs(changed);
  const second = selectE2eSpecs([...changed].reverse());
  assert.deepEqual(first.advisory, second.advisory, 'order of input must not matter');
  assert.equal(new Set(first.advisory).size, first.advisory.length, 'no duplicates');
});

test('a CLI-friendly summary explains why the run was scoped', () => {
  const scoped = selectE2eSpecs(['apps/web/src/lobby/LobbyGrid.tsx']);
  assert.match(scoped.reason, /lobby/);
  const wide = selectE2eSpecs(['apps/web/next.config.mjs']);
  assert.match(wide.reason, /unmapped|fallback|everything/i);
});
