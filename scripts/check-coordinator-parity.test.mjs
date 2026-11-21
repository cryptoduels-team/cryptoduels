/**
 * Tests for the coordinator parity gate.
 *
 * The case that matters is the one that produced this file: the compiled
 * VRFCoordinator drifts from the committed Saigon deploy artifact, and nothing
 * compares the two — so a deleted guard or a renamed entry point ships silently
 * and the vault calls the old coordinator's face.
 *
 * All cases exercise the pure comparison logic with synthetic ABI sets; no
 * compilation, no chain.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  baselineSelectors,
  buildBaseline,
  diffSelectors,
  evaluateParity,
  parseBaseline,
  parseUpdateArgs,
  selectorFor,
  selectorsFromAbi,
  validateUpdateArgs,
} from './check-coordinator-parity.mjs';

const fn = (name, inputs = []) => ({ type: 'function', name, inputs });
const err = (name, inputs = []) => ({ type: 'error', name, inputs });

const BASE_ABIS = {
  source: [fn('setOracleKey'), fn('requestRandomSeed'), err('ZeroFee')],
  artifact: [fn('setOracleKey'), fn('requestRandomSeed'), err('ZeroFee')],
};

test('selectorFor hashes the canonical signature (independent literal)', () => {
  assert.equal(selectorFor('ZeroRefundAddress()'), '0x66928bea');
});

test('selectorsFromAbi covers functions and errors, skips events and constructors, expands tuples', () => {
  const abi = [
    { type: 'constructor', inputs: [{ type: 'address' }] },
    { type: 'event', name: 'OracleKeySet', inputs: [{ type: 'uint256[2]' }] },
    fn('setOracleKey', [{ type: 'uint256[2]' }]),
    fn('fulfillRandomSeed', [
      {
        type: 'tuple',
        components: [{ type: 'uint256[2]' }, { type: 'uint256' }, { type: 'address' }],
      },
      { type: 'bytes32' },
    ]),
    err('NoSuchRequest', [{ type: 'bytes32' }]),
  ];
  const { selectors, signatures } = selectorsFromAbi(abi);
  // Sorted by selector (0x57… < 0x73… < 0xe8…), independent keccak literals.
  assert.deepEqual(selectors, ['0x578efcac', '0x73412335', '0xe826a065']);
  assert.deepEqual(signatures, [
    'NoSuchRequest(bytes32)',
    'setOracleKey(uint256[2])',
    'fulfillRandomSeed((uint256[2],uint256,address),bytes32)',
  ]);
});

test('identical sets with an empty baseline are clean', () => {
  const source = selectorsFromAbi(BASE_ABIS.source);
  const artifact = selectorsFromAbi(BASE_ABIS.artifact);
  const verdict = evaluateParity({ source, artifact, baseline: null });
  assert.equal(verdict.status, 'clean');
  assert.deepEqual(verdict.unexpected, []);
  assert.deepEqual(verdict.stale, []);
});

test('exactly the baseline-recorded drift is tolerated', () => {
  const source = selectorsFromAbi([...BASE_ABIS.source, err('ZeroRefundAddress')]);
  const artifact = selectorsFromAbi([...BASE_ABIS.artifact, fn('oraclePk', [{ type: 'uint256' }])]);
  const baseline = parseBaseline(
    JSON.stringify({
      contract: 'VRFCoordinator',
      reason: 'r',
      date: '2026-11-21',
      diff: {
        sourceOnly: ['0x66928bea ZeroRefundAddress()'],
        artifactOnly: ['0x4477d06f oraclePk(uint256)'],
      },
    }),
    'baseline.json',
  );
  const verdict = evaluateParity({ source, artifact, baseline });
  assert.equal(verdict.status, 'known-drift');
  assert.deepEqual(verdict.unexpected, []);
  assert.deepEqual(verdict.stale, []);
});

test('a new selector the source gained fails, naming it', () => {
  const source = selectorsFromAbi([
    ...BASE_ABIS.source,
    err('ZeroRefundAddress'),
    err('FreshError'),
  ]);
  const artifact = selectorsFromAbi([...BASE_ABIS.artifact, fn('oraclePk', [{ type: 'uint256' }])]);
  const baseline = parseBaseline(
    JSON.stringify({
      reason: 'r',
      date: '2026-11-21',
      diff: {
        sourceOnly: ['0x66928bea ZeroRefundAddress()'],
        artifactOnly: ['0x4477d06f oraclePk(uint256)'],
      },
    }),
    'baseline.json',
  );
  const verdict = evaluateParity({ source, artifact, baseline });
  assert.equal(verdict.status, 'new-drift');
  assert.deepEqual(verdict.unexpected, ['0xfdc3b828']);
});

test('a new selector the deployed artifact exposes fails', () => {
  const source = selectorsFromAbi(BASE_ABIS.source);
  const artifact = selectorsFromAbi([...BASE_ABIS.artifact, fn('oraclePk')]);
  const verdict = evaluateParity({ source, artifact, baseline: null });
  assert.equal(verdict.status, 'new-drift');
  assert.deepEqual(verdict.unexpected, ['0xd84a841d']);
});

test('a stale baseline entry (drift fixed, baseline still lists it) fails', () => {
  const source = selectorsFromAbi(BASE_ABIS.source);
  const artifact = selectorsFromAbi(BASE_ABIS.artifact);
  const baseline = parseBaseline(
    JSON.stringify({
      reason: 'r',
      date: '2026-11-21',
      diff: {
        sourceOnly: ['0x66928bea ZeroRefundAddress()'],
        artifactOnly: [],
      },
    }),
    'baseline.json',
  );
  const verdict = evaluateParity({ source, artifact, baseline });
  assert.equal(verdict.status, 'stale-baseline');
  assert.deepEqual(verdict.stale, ['0x66928bea']);
});

test('diffSelectors splits both directions', () => {
  const source = selectorsFromAbi([fn('a'), fn('b')]);
  const artifact = selectorsFromAbi([fn('a'), fn('c')]);
  const diff = diffSelectors(source, artifact);
  // b() = 0x4df7e3d0, c() = 0xc3da42b8 (independent keccak literals).
  assert.deepEqual(diff.sourceOnly, [{ selector: '0x4df7e3d0', signature: 'b()' }]);
  assert.deepEqual(diff.artifactOnly, [{ selector: '0xc3da42b8', signature: 'c()' }]);
});

test('parseBaseline rejects a malformed entry and a missing diff', () => {
  assert.throws(
    () =>
      parseBaseline(
        JSON.stringify({
          reason: 'r',
          date: '2026-11-21',
          diff: { sourceOnly: ['nope'], artifactOnly: [] },
        }),
        'x.json',
      ),
    /selector/,
  );
  assert.throws(() => parseBaseline(JSON.stringify({ reason: 'r' }), 'x.json'), /diff/);
  assert.throws(() => parseBaseline('not json', 'x.json'), /JSON/);
});

test('buildBaseline round-trips through parseBaseline', () => {
  const payload = buildBaseline({
    reason: 'redeploy deferred',
    date: '2026-11-21',
    diff: {
      sourceOnly: [{ selector: '0x66928bea', signature: 'ZeroRefundAddress()' }],
      artifactOnly: [{ selector: '0x4477d06f', signature: 'oraclePk(uint256)' }],
    },
  });
  const parsed = parseBaseline(JSON.stringify(payload), 'baseline.json');
  assert.deepEqual(baselineSelectors(parsed), {
    sourceOnly: ['0x66928bea'],
    artifactOnly: ['0x4477d06f'],
  });
  assert.equal(parsed.reason, 'redeploy deferred');
  assert.equal(parsed.date, '2026-11-21');
});

test('--update requires --reason', () => {
  assert.deepEqual(parseUpdateArgs(['--update', '--reason', 'why']), {
    update: true,
    reason: 'why',
  });
  assert.deepEqual(parseUpdateArgs(['--update']), { update: true, reason: null });
  assert.equal(validateUpdateArgs(['--update', '--reason', 'why']), null);
  const missing = validateUpdateArgs(['--update']);
  assert.ok(typeof missing === 'string' && missing.includes('--reason'));
  assert.equal(validateUpdateArgs([]), null);
});

// M4 — an empty (or whitespace-only) reason must not authorise a baseline.

test('M4: --update --reason "" and a whitespace reason are refused', () => {
  const empty = validateUpdateArgs(['--update', '--reason', '']);
  assert.ok(typeof empty === 'string' && empty.includes('--reason'));
  const blank = validateUpdateArgs(['--update', '--reason', '   ']);
  assert.ok(typeof blank === 'string' && blank.includes('--reason'));
  assert.equal(validateUpdateArgs(['--update', '--reason', 'why']), null);
});

test('M4: parseBaseline rejects a blank reason', () => {
  assert.throws(
    () =>
      parseBaseline(
        JSON.stringify({
          reason: '   ',
          date: '2026-11-21',
          diff: { sourceOnly: [], artifactOnly: [] },
        }),
        'x.json',
      ),
    /reason/,
  );
});

// M3 — partial stale: baseline {A,B}, current diff {A}. The vanished selector
// makes the baseline stale; the surviving one does not paper it over as
// known-drift (the header contract is "exactly the set").

test('M3: partial stale (baseline {A,B}, current {A}) fails as stale-baseline', () => {
  const source = selectorsFromAbi([...BASE_ABIS.source, err('ZeroRefundAddress')]);
  const artifact = selectorsFromAbi(BASE_ABIS.artifact);
  const baseline = parseBaseline(
    JSON.stringify({
      reason: 'r',
      date: '2026-11-21',
      diff: {
        sourceOnly: ['0x66928bea ZeroRefundAddress()', '0xfdc3b828 FreshError()'],
        artifactOnly: [],
      },
    }),
    'baseline.json',
  );
  const verdict = evaluateParity({ source, artifact, baseline });
  assert.equal(verdict.status, 'stale-baseline');
  assert.deepEqual(verdict.stale, ['0xfdc3b828']);
  assert.deepEqual(verdict.unexpected, []);
});

// L5 — baseline matching is per side: a selector that flips side
// (recorded sourceOnly, now artifactOnly) is NOT the drift the baseline
// excused; it is unexpected on one side + stale on the other.

test('L5: a baseline entry that flips side (sourceOnly → artifactOnly) is not a match', () => {
  const source = selectorsFromAbi(BASE_ABIS.source);
  const artifact = selectorsFromAbi([...BASE_ABIS.artifact, err('ZeroRefundAddress')]);
  const baseline = parseBaseline(
    JSON.stringify({
      reason: 'r',
      date: '2026-11-21',
      diff: {
        sourceOnly: ['0x66928bea ZeroRefundAddress()'],
        artifactOnly: [],
      },
    }),
    'baseline.json',
  );
  const verdict = evaluateParity({ source, artifact, baseline });
  assert.equal(verdict.status, 'new-drift');
  assert.deepEqual(verdict.unexpected, ['0x66928bea']);
  assert.deepEqual(verdict.stale, ['0x66928bea']);
});
