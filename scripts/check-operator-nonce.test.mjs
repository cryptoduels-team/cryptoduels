/**
 * Tests for the operator nonce gate (scripts/check-operator-nonce.mjs).
 *
 * The case that matters: an operator-EOA writeContract that rides viem's
 * nonceManager instead of the NonceQueue — two nonce trackers on one EOA,
 * and a collision that burns the other flow's transaction. The gate must
 * fail on the file:line and point at the adapter pattern, not just say
 * "something broke".
 *
 * Style follows check-alert-contract.test.mjs: synthetic fixture sources,
 * no filesystem.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkOperatorNonce,
  findWriteContractSites,
  stripComments,
} from './check-operator-nonce.mjs';

const files = (pairs) => pairs.map(([file, text]) => ({ file, text }));

const NONCELESS = `
async function send(wallet) {
  const hash = await wallet.writeContract({
    address: '0xvault',
    abi: vaultAbi,
    functionName: 'expireDuel',
    args: [1n],
  });
  return hash;
}
`;

const EXPLICIT_NONCE = `
async function send(nonceQueue, wallet) {
  return nonceQueue.enqueue('expireDuel:1', (nonce) =>
    wallet.writeContract({
      address: '0xvault',
      abi: vaultAbi,
      functionName: 'expireDuel',
      args: [1n],
      nonce,
    }),
  );
}
`;

const ADAPTER_PATTERN = `
async function refund(nonceQueue, publicClient, walletClient) {
  return nonceQueue.enqueue('expireDuel:1', async (nonce) => {
    const { request } = await publicClient.simulateContract({
      address: vaultAddress,
      abi: vaultAbi,
      functionName: 'expireDuel',
      args: [1n],
      account,
      nonce,
    });
    return walletClient.writeContract(request);
  });
}
`;

test('stripComments blanks comments but keeps every line', () => {
  const stripped = stripComments(
    'a(); // writeContract( in a line comment\n/* writeContract(\nblock */ b();',
  );
  assert.ok(!stripped.includes('writeContract'));
  assert.equal(stripped.split('\n').length, 3);
  assert.ok(stripped.includes('a();') && stripped.includes('b();'));
});

test('findWriteContractSites finds call sites with line numbers, skipping comments', () => {
  const source = stripComments(NONCELESS);
  const sites = findWriteContractSites(source);
  assert.equal(sites.length, 1);
  assert.equal(sites[0].line, 3);
  assert.ok(sites[0].args.includes('functionName:'));
});

test('N1: a nonceless writeContract fails with file:line and the NonceQueue adapter pointer', () => {
  const problems = checkOperatorNonce(files([['apps/worker/src/x/operator.ts', NONCELESS]]), []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /apps\/worker\/src\/x\/operator\.ts:3\b/);
  assert.match(problems[0], /writeContract/);
  assert.match(problems[0], /nonce/);
  assert.match(problems[0], /NonceQueue/);
  assert.match(problems[0], /viem-vault-adapter/);
});

test('an explicit nonce property in the arguments satisfies the gate', () => {
  assert.deepEqual(
    checkOperatorNonce(files([['apps/worker/src/x/operator.ts', EXPLICIT_NONCE]]), []),
    [],
  );
});

test('the NonceQueue adapter pattern (simulate with nonce → writeContract(request)) passes', () => {
  assert.deepEqual(
    checkOperatorNonce(files([['apps/worker/src/x/adapter.ts', ADAPTER_PATTERN]]), []),
    [],
  );
});

test('a writeContract whose simulateContract carries no nonce is NOT covered by the adapter pattern', () => {
  const botWalletPattern = `
async function send(publicClient, walletClient) {
  const { request } = await publicClient.simulateContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'cancelDuel',
    args: [1n],
    account,
  });
  return walletClient.writeContract(request);
}
`;
  const problems = checkOperatorNonce(files([['apps/worker/src/x/bot.ts', botWalletPattern]]), []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /apps\/worker\/src\/x\/bot\.ts:/);
});

test('a commented-out writeContract is not a call site', () => {
  const commented = `
// wallet.writeContract({ address: vaultAddress }) — retired path
async function send() { return null; }
`;
  assert.deepEqual(
    checkOperatorNonce(files([['apps/worker/src/x/retired.ts', commented]]), []),
    [],
  );
});

test('an allowlisted file with a documented reason passes', () => {
  const problems = checkOperatorNonce(files([['apps/worker/src/x/operator.ts', NONCELESS]]), [
    { file: 'apps/worker/src/x/operator.ts', reason: 'documented legacy path' },
  ]);
  assert.deepEqual(problems, []);
});

test('an allowlist entry without a reason fails', () => {
  const problems = checkOperatorNonce(files([['apps/worker/src/x/operator.ts', NONCELESS]]), [
    { file: 'apps/worker/src/x/operator.ts', reason: '' },
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no reason/);
});

test('an allowlist entry whose file no longer has a nonceless site is stale and fails', () => {
  const problems = checkOperatorNonce(files([['apps/worker/src/x/operator.ts', EXPLICIT_NONCE]]), [
    { file: 'apps/worker/src/x/operator.ts', reason: 'stale entry' },
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /stale/);
});

test('an allowlist entry for a file outside the scan scope fails', () => {
  const problems = checkOperatorNonce(files([['apps/worker/src/x/operator.ts', EXPLICIT_NONCE]]), [
    { file: 'apps/worker/src/gone.ts', reason: 'file was deleted' },
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /gone\.ts/);
});

// ────────────────────────────────────────────────────────────────
// H1 — captured references (`const X = <expr>.writeContract[.bind]`) must
// satisfy N1 at every X( call site, or the file is flagged.
// ────────────────────────────────────────────────────────────────

const BINDING_NONCELESS = `
const client = { writeContract: async () => '0xh' };
async function run(writeArgs) {
  const send = client.writeContract;
  return send(writeArgs);
}
`;

test('H1a: a captured writeContract reference without a nonce is flagged', () => {
  const problems = checkOperatorNonce(
    files([['apps/worker/src/x/alias.ts', BINDING_NONCELESS]]),
    [],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /alias\.ts:/);
  assert.match(problems[0], /nonce/);
});

test('H1b: a captured writeContract reference with an explicit nonce passes', () => {
  const source = `
async function run(queue, writer, writeArgs) {
  return queue.enqueue('expireDuel:1', (nonce) => {
    const send = writer.writeContract;
    return send({ ...writeArgs, nonce });
  });
}
`;
  assert.deepEqual(checkOperatorNonce(files([['apps/worker/src/x/alias.ts', source]]), []), []);
});

test('H1f: a `writeContract as T` capture without a nonce is flagged; with a nonce passes', () => {
  const castNonceless = `
type Send = (args: unknown) => Promise<string>;
async function run(client, writeArgs) {
  const send = client.writeContract as Send;
  return send(writeArgs);
}
`;
  const problems = checkOperatorNonce(files([['apps/worker/src/x/cast.ts', castNonceless]]), []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /cast\.ts:/);
  assert.match(problems[0], /nonce/);

  const castWithNonce = `
async function run(queue, writer, writeArgs) {
  return queue.enqueue('expireDuel:1', (nonce) => {
    const send = writer.writeContract as Send;
    return send({ ...writeArgs, nonce });
  });
}
`;
  assert.deepEqual(
    checkOperatorNonce(files([['apps/worker/src/x/cast.ts', castWithNonce]]), []),
    [],
  );
});

test('H1g: a `writeContract.bind(client) as T` capture without a nonce is flagged', () => {
  const source = `
type Send = (args: unknown) => Promise<string>;
async function run(client, writeArgs) {
  const send = client.writeContract.bind(client) as Send;
  return send(writeArgs);
}
`;
  const problems = checkOperatorNonce(files([['apps/worker/src/x/combined.ts', source]]), []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /combined\.ts:/);
  assert.match(problems[0], /nonce/);
});

// ────────────────────────────────────────────────────────────────
// F2 — an explicit `nonce` property may be sourced from a second tracker
// (`nonce: await getTransactionCount()`). A file that sends with explicit
// nonces must also show the NonceQueue consumption marker (.enqueue().
// ────────────────────────────────────────────────────────────────

const FOREIGN_NONCE = `
async function send(publicClient, walletClient) {
  return walletClient.writeContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'expireDuel',
    args: [1n],
    nonce: await publicClient.getTransactionCount({ account: operator }),
  });
}
`;

test('F2: an explicit nonce with no .enqueue( anywhere in the file is RED', () => {
  const problems = checkOperatorNonce(files([['apps/worker/src/x/foreign.ts', FOREIGN_NONCE]]), []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /foreign\.ts/);
  assert.match(problems[0], /enqueue/);
  assert.match(problems[0], /NonceQueue/);
});

test('F2: the same explicit nonce consumed through .enqueue( passes', () => {
  const source = `
async function send(nonceQueue, walletClient) {
  return nonceQueue.enqueue('expireDuel:1', (nonce) =>
    walletClient.writeContract({
      address: vaultAddress,
      abi: vaultAbi,
      functionName: 'expireDuel',
      args: [1n],
      nonce,
    }),
  );
}
`;
  assert.deepEqual(checkOperatorNonce(files([['apps/worker/src/x/foreign.ts', source]]), []), []);
});

test('F2: the marker is anchored to queue receivers — an unrelated .enqueue( does not pass', () => {
  const source = `
async function send(jobQueue, walletClient) {
  jobQueue.enqueue({ job: 'analysis' });
  return walletClient.writeContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'expireDuel',
    args: [1n],
    nonce: 41,
  });
}
`;
  const problems = checkOperatorNonce(files([['apps/worker/src/x/other.ts', source]]), []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /other\.ts/);
  assert.match(problems[0], /NonceQueue/);
});

test('H1c: a .bind() captured writeContract without a nonce is flagged', () => {
  const source = `
async function run(walletClient, writeArgs) {
  const write = walletClient.writeContract.bind(walletClient);
  return write(writeArgs);
}
`;
  const problems = checkOperatorNonce(files([['apps/worker/src/x/bind.ts', source]]), []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /bind\.ts:/);
});

test('H1d: a captured writeContract that is never called is not a finding', () => {
  const source = `
const ref = walletClient.writeContract.bind(walletClient);
export const stored = ref;
`;
  assert.deepEqual(checkOperatorNonce(files([['apps/worker/src/x/idle.ts', source]]), []), []);
});

test('H1e: an allowlisted file whose only nonceless site is a captured reference passes', () => {
  const problems = checkOperatorNonce(files([['apps/worker/src/x/alias.ts', BINDING_NONCELESS]]), [
    {
      file: 'apps/worker/src/x/alias.ts',
      reason: 'legacy fallback — queue injected in production',
    },
  ]);
  assert.deepEqual(problems, []);
});

// L6 — fail-closed paths.

test('L6a: an unbalanced writeContract( is treated as nonceless (fail-closed)', () => {
  const source = `
async function broken(wallet) {
  return wallet.writeContract({
    address: vaultAddress,
`;
  const problems = checkOperatorNonce(files([['apps/worker/src/x/broken.ts', source]]), []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /broken\.ts:/);
});

test('L6b: writeContract( inside a string literal is not a call site', () => {
  const source = `
const msg = 'wallet.writeContract({ nonce }) is documented here';
export const noop = true;
`;
  assert.deepEqual(checkOperatorNonce(files([['apps/worker/src/x/str.ts', source]]), []), []);
});
