/**
 * Tests for scripts/check-abi-parity.ts (worker ABI ⇄ vault ABI gate).
 *
 * Same pattern as check-file-size.test.mjs: node:test + assert/strict, with the
 * pure decision layer tested exhaustively and a thin integration check for the
 * real repository pair.
 *
 * Why the pure layer first: the whole point of the gate is to be trustworthy on
 * a clean checkout where no compiled artifact exists, so the signature/snapshot
 * logic has to be verifiable without touching the filesystem.
 *
 * The last describe block is the regression lock for the defect this gate was
 * built for (H1): the worker kept calling `resolveFallback`, removed from the
 * vault in d0f73ea4 (#1461). It reads the real worker ABI and the real committed
 * snapshot, so it fails until the worker mirrors the contract again.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { vaultAbi as webVaultAbi } from '../apps/web/src/contracts/vault-abi.js';
import { vaultAbi } from '../apps/worker/src/operator/abi.js';
import {
  abiFromSignatures,
  abiSignatures,
  buildSnapshot,
  CONTRACT_NAME,
  canonicalParamType,
  canonicalSignature,
  computeDrift,
  duelFieldDrift,
  parseSnapshot,
  REPO_ROOT,
  SHARED_ABI_FRAGMENTS,
  SNAPSHOT_PATH,
  snapshotVsArtifact,
  WEB_ABI_PATH,
} from './check-abi-parity.js';

const ABI = [
  {
    type: 'function',
    name: 'emergencyCancel',
    inputs: [{ name: 'duelId', type: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'event',
    name: 'EmergencyCancelled',
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: false, name: 'blocksElapsed', type: 'uint256' },
    ],
  },
  { type: 'error', name: 'DuelNotActive', inputs: [{ name: 'duelId', type: 'uint256' }] },
  { type: 'constructor', inputs: [] },
  { type: 'receive', stateMutability: 'payable' },
];

describe('check-abi-parity — canonicalParamType', () => {
  it('keeps plain types as-is', () => {
    assert.equal(canonicalParamType({ type: 'uint256' }), 'uint256');
  });

  it('keeps array suffixes', () => {
    assert.equal(canonicalParamType({ type: 'address[]' }), 'address[]');
  });

  it('expands tuples into (a,b) form', () => {
    assert.equal(
      canonicalParamType({ type: 'tuple', components: [{ type: 'uint256' }, { type: 'bool' }] }),
      '(uint256,bool)',
    );
  });

  it('expands tuple arrays keeping the suffix', () => {
    assert.equal(
      canonicalParamType({ type: 'tuple[]', components: [{ type: 'bytes32' }] }),
      '(bytes32)[]',
    );
  });
});

describe('check-abi-parity — canonicalSignature', () => {
  it('signs functions with parameter types only (names are irrelevant)', () => {
    assert.equal(
      canonicalSignature({ type: 'function', name: 'cancel', inputs: [{ type: 'uint256' }] }),
      'function:cancel(uint256)->()',
    );
  });

  it('includes the return shape so a getter that grows a field is visible', () => {
    // The hole this closed: the worker reads `duels()` by index, so an extra
    // output breaks it exactly as a changed parameter would, and the input
    // signature alone could not tell.
    const eleven = canonicalSignature({
      type: 'function',
      name: 'duels',
      inputs: [{ type: 'uint256' }],
      outputs: [{ type: 'address' }, { type: 'uint256' }],
    });
    const twelve = canonicalSignature({
      type: 'function',
      name: 'duels',
      inputs: [{ type: 'uint256' }],
      outputs: [{ type: 'address' }, { type: 'uint256' }, { type: 'uint8' }],
    });
    assert.notEqual(eleven, twelve);
    assert.equal(twelve, 'function:duels(uint256)->(address,uint256,uint8)');
  });

  it('reports a reordered return shape as drift, not as noise', () => {
    // Two same-typed fields swapped decode without error and hand back the wrong
    // value. This is the case worth catching over all others.
    const a = canonicalSignature({
      type: 'function',
      name: 'duels',
      outputs: [{ type: 'uint256' }, { type: 'address' }],
    });
    const b = canonicalSignature({
      type: 'function',
      name: 'duels',
      outputs: [{ type: 'address' }, { type: 'uint256' }],
    });
    assert.notEqual(a, b);
  });

  it('leaves events and errors on their inputs alone', () => {
    // An event's payload is its inputs; appending an empty return arrow would add
    // noise and no safety.
    assert.equal(
      canonicalSignature({ type: 'event', name: 'Deposited', inputs: [{ type: 'address' }] }),
      'event:Deposited(address)',
    );
  });

  it('signs events ignoring indexed flags', () => {
    assert.equal(canonicalSignature(ABI[1] as never), 'event:EmergencyCancelled(uint256,uint256)');
  });

  it('signs errors', () => {
    assert.equal(canonicalSignature(ABI[2] as never), 'error:DuelNotActive(uint256)');
  });

  it('signs zero-argument items with empty parentheses', () => {
    assert.equal(
      canonicalSignature({ type: 'function', name: 'duelCounter' }),
      'function:duelCounter()->()',
    );
  });

  it('signs a zero-argument getter with its return shape', () => {
    assert.equal(
      canonicalSignature({
        type: 'function',
        name: 'duelCounter',
        outputs: [{ type: 'uint256' }],
      }),
      'function:duelCounter()->(uint256)',
    );
  });

  it('returns null for nameless or signature-less items', () => {
    for (const item of ABI.slice(3)) {
      assert.equal(canonicalSignature(item as never), null, `expected null for ${item.type}`);
    }
    assert.equal(canonicalSignature({ type: 'function' }), null);
    assert.equal(canonicalSignature({ type: 'weird', name: 'x' }), null);
  });
});

describe('check-abi-parity — abiSignatures', () => {
  it('de-duplicates and sorts', () => {
    assert.deepEqual(abiSignatures(ABI as never), [
      'error:DuelNotActive(uint256)',
      'event:EmergencyCancelled(uint256,uint256)',
      'function:emergencyCancel(uint256)->()',
    ]);
  });

  it('tolerates an empty ABI', () => {
    assert.deepEqual(abiSignatures([]), []);
  });
});

describe('check-abi-parity — computeDrift', () => {
  const contract = [
    'function:a(uint256)->(bool)',
    'function:b()->()',
    'event:E(uint256)',
    'error:X()',
  ];

  it('reports nothing when the worker ABI is a valid subset', () => {
    const report = computeDrift(
      [{ type: 'function', name: 'a', inputs: [{ type: 'uint256' }], outputs: [{ type: 'bool' }] }],
      contract,
    );
    assert.deepEqual(report.missing, []);
    assert.equal(report.workerCount, 1);
    assert.equal(report.contractCount, contract.length);
  });

  it('flags a worker function the contract does not expose (the removed-function defect)', () => {
    const report = computeDrift(
      [
        {
          type: 'function',
          name: 'resolveFallback',
          inputs: [{ type: 'uint256' }],
          outputs: [],
        },
      ],
      contract,
    );
    assert.deepEqual(report.missing, ['function:resolveFallback(uint256)->()']);
  });

  it('flags a worker event the contract does not emit', () => {
    const report = computeDrift(
      [
        {
          type: 'event',
          name: 'RandomnessFailed',
          inputs: [{ type: 'bytes32' }, { type: 'address' }],
        },
      ],
      contract,
    );
    assert.deepEqual(report.missing, ['event:RandomnessFailed(bytes32,address)']);
  });

  it('flags a parameter-type change on an existing name', () => {
    const report = computeDrift(
      [{ type: 'function', name: 'a', inputs: [{ type: 'address' }], outputs: [{ type: 'bool' }] }],
      contract,
    );
    assert.deepEqual(report.missing, ['function:a(address)->(bool)']);
  });

  it('never flags extra contract items (the worker ABI is a subset by design)', () => {
    const report = computeDrift(
      [{ type: 'function', name: 'a', inputs: [{ type: 'uint256' }], outputs: [{ type: 'bool' }] }],
      [...contract, 'function:onlyInContract()->()'],
    );
    assert.deepEqual(report.missing, []);
  });
});

describe('check-abi-parity — snapshot round-trip', () => {
  it('buildSnapshot(abiFromSignatures(...)) is byte-stable regardless of input order', () => {
    const reversed = [...ABI].reverse();
    assert.deepEqual(
      buildSnapshot(abiFromSignatures(abiSignatures(ABI as never)) as never).signatures,
      abiSignatures(reversed as never),
    );
  });

  it('labels the snapshot with the contract name and artifact source', () => {
    const snapshot = buildSnapshot(ABI as never);
    assert.equal(snapshot.contract, CONTRACT_NAME);
    assert.match(snapshot.source, /CryptoDuelsVault\.json$/);
  });

  it('round-trips zero-argument signatures', () => {
    const signatures = abiSignatures([{ type: 'function', name: 'duelCounter' }]);
    assert.deepEqual(abiSignatures(abiFromSignatures(signatures) as never), signatures);
  });
});

describe('check-abi-parity — parseSnapshot', () => {
  const valid = JSON.stringify({
    contract: 'CryptoDuelsVault',
    source: 'x.json',
    signatures: ['a()'],
  });

  it('parses a valid snapshot', () => {
    assert.deepEqual(parseSnapshot(valid, 'snap.json').signatures, ['a()']);
  });

  it('rejects invalid JSON with the source label', () => {
    assert.throws(() => parseSnapshot('{oops', 'snap.json'), /snap\.json is not valid JSON/);
  });

  it('rejects a payload without a signatures array', () => {
    assert.throws(() => parseSnapshot('{"contract":"x"}', 'snap.json'), /no "signatures" array/);
  });

  it('rejects non-string signature entries', () => {
    assert.throws(() => parseSnapshot('{"signatures":[1]}', 'snap.json'), /non-string signature/);
  });
});

describe('check-abi-parity — snapshotVsArtifact', () => {
  it('reports both directions of divergence', () => {
    const result = snapshotVsArtifact(['a()', 'b()'], ['a()', 'c()']);
    assert.deepEqual(result.stale, ['b()']);
    assert.deepEqual(result.unrecorded, ['c()']);
  });

  it('reports nothing when both sides agree (order-insensitive)', () => {
    const result = snapshotVsArtifact(['b()', 'a()'], ['a()', 'b()']);
    assert.deepEqual(result, { stale: [], unrecorded: [] });
  });
});

describe('check-abi-parity — committed snapshot file', () => {
  const raw = readFileSync(resolve(REPO_ROOT, SNAPSHOT_PATH), 'utf8');
  const snapshot = parseSnapshot(raw, SNAPSHOT_PATH);

  it('names the vault implementation', () => {
    assert.equal(snapshot.contract, CONTRACT_NAME);
  });

  it('covers a plausible vault ABI (guards an accidental empty regeneration)', () => {
    // The vault exposes 77 functions / 35 events / 58 errors at #1461; the
    // floor only has to catch a truncated or hand-emptied snapshot.
    assert.ok(snapshot.signatures.length > 100, `only ${snapshot.signatures.length} signatures`);
  });

  it('is sorted, so regeneration produces a reviewable diff', () => {
    assert.deepEqual(snapshot.signatures, [...snapshot.signatures].sort());
  });

  it('documents the commit-to-future-block fallback pair', () => {
    // Regression guard: the two-step fallback is the current contract design.
    const has = (prefix: string) => snapshot.signatures.some((s: string) => s.startsWith(prefix));
    assert.ok(has('function:announceFallback(uint256)'));
    assert.ok(has('function:executeFallback(uint256)'));
    assert.ok(!has('function:resolveFallback(uint256)'));
  });
});

describe('check-abi-parity — duels() field order (the positional contract)', () => {
  // The signature cannot see this: duels() returns a tuple of types, and two
  // uint256 fields swap places without changing it. The worker reads by index, so
  // the names are the only place the ordering is written down.

  const goodOutputs = [
    { name: 'player1', type: 'address' },
    { name: 'player2', type: 'address' },
    { name: 'amount', type: 'uint256' },
    { name: 'gameType', type: 'uint8' },
    { name: 'tier', type: 'uint8' },
    { name: 'status', type: 'uint8' },
    { name: 'createdBlock', type: 'uint256' },
    { name: 'vrfRequestHash', type: 'bytes32' },
    { name: 'drawSeed', type: 'uint256' },
    { name: 'drawSeedStored', type: 'bool' },
    { name: 'feeBpsAtMatch', type: 'uint16' },
    { name: 'skillAtMatch', type: 'uint8' },
  ];

  it('accepts the order the worker expects', () => {
    assert.deepEqual(duelFieldDrift(goodOutputs), []);
  });

  it('flags two same-typed fields that swapped places', () => {
    // The dangerous one: decodes without error and hands back the wrong number.
    const swapped = [...goodOutputs];
    [swapped[2], swapped[8]] = [swapped[8], swapped[2]]; // amount <-> drawSeed
    const problems = duelFieldDrift(swapped);
    assert.ok(problems.length > 0, 'a swap must be reported');
    assert.ok(
      problems.some((p) => p.includes('AMOUNT')),
      `expected the AMOUNT field to be named: ${problems.join(' | ')}`,
    );
    // And it should say where the expected field moved to, not just that it broke.
    assert.ok(problems.some((p) => p.includes('now sits at 8')));
  });

  it('flags a struct that grew, when the new field lands in the middle', () => {
    const grown = [...goodOutputs];
    grown.splice(3, 0, { name: 'inserted', type: 'uint256' });
    const problems = duelFieldDrift(grown);
    assert.ok(problems.length > 0);
    assert.ok(problems.some((p) => p.includes('GAME_TYPE')));
  });

  it('flags a missing artifact rather than claiming success', () => {
    assert.deepEqual(duelFieldDrift(undefined), ['duels() outputs are missing from the artifact']);
  });
});

describe('check-abi-parity — real pair (H1 regression lock)', () => {
  it('every worker vaultAbi item exists in the committed contract snapshot', () => {
    const snapshot = parseSnapshot(
      readFileSync(resolve(REPO_ROOT, SNAPSHOT_PATH), 'utf8'),
      SNAPSHOT_PATH,
    );
    const drift = computeDrift(vaultAbi as never, snapshot.signatures);
    assert.deepEqual(
      drift.missing,
      [],
      `worker vaultAbi declares items the vault does not expose: ${drift.missing.join(', ')}`,
    );
  });

  // The web ABI was the consumer nobody checked: it is what the browser uses to
  // decode DuelResolved and show a player their prize. A stale entry there ships
  // green because no contract test reads the frontend file.
  it('every web vaultAbi item exists in the committed contract snapshot', () => {
    const snapshot = parseSnapshot(
      readFileSync(resolve(REPO_ROOT, SNAPSHOT_PATH), 'utf8'),
      SNAPSHOT_PATH,
    );
    const drift = computeDrift(webVaultAbi as never, snapshot.signatures);
    assert.deepEqual(
      drift.missing,
      [],
      `web vaultAbi declares items the vault does not expose: ${drift.missing.join(', ')}`,
    );
    // Non-vacuity: the web decodes DuelResolved, and that must be one of the items
    // actually checked. Without it this test would pass on an empty ABI.
    assert.ok(
      abiSignatures(webVaultAbi as never).some((signature) =>
        signature.startsWith('event:DuelResolved('),
      ),
      'the web ABI must declare DuelResolved — if it stopped doing so, this test is checking nothing',
    );
  });

  // The shared fragments had no gate at all until A20: the frontend and the
  // worker both read them, so a renamed intent function or a dropped `payable`
  // would only surface as a revert in the player's wallet.
  it('every shared ABI fragment exists in the committed contract snapshot', () => {
    const snapshot = parseSnapshot(
      readFileSync(resolve(REPO_ROOT, SNAPSHOT_PATH), 'utf8'),
      SNAPSHOT_PATH,
    );
    const drift = computeDrift(SHARED_ABI_FRAGMENTS as never, snapshot.signatures);
    assert.deepEqual(
      drift.missing,
      [],
      `shared vault-abi fragments declare items the vault does not expose: ${drift.missing.join(', ')}`,
    );
    // Non-vacuity: the intent surface must actually be present, or this test
    // would pass on an empty fragment list.
    assert.ok(
      snapshot.signatures.some((s: string) =>
        s.startsWith('function:createDuelIntent(uint8,uint8)'),
      ),
      'the snapshot must contain createDuelIntent — regenerate it if the contract changed',
    );
    assert.ok(
      snapshot.signatures.some((s: string) => s.startsWith('function:joinDuel(uint256)')),
      'the snapshot must contain joinDuel',
    );
  });
});
