/**
 * Unit tests for the port-guard parser in spawn-helpers.
 *
 * Run: `pnpm exec tsx --test scripts/e2e-integration/lib/spawn-helpers.test.ts`
 *
 * Only `parseWindowsNetstatPids` is unit-tested here: it is the one piece of
 * the port guard that is pure and genuinely error-prone (column-based parsing
 * of `netstat -ano` output, with IPv4/IPv6 local addresses and the trap of
 * matching the port number inside a foreign address or as a substring of a
 * different port). The kill path is a thin wrapper validated by the E2E run.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseWindowsNetstatPids } from './spawn-helpers';

// Representative `netstat -ano` output (Windows, Spanish locale headers omitted —
// the parser is locale-independent because it keys off the LISTENING token).
const NETSTAT = [
  '  TCP    0.0.0.0:8080           0.0.0.0:0              LISTENING       3480',
  '  TCP    [::]:8080              [::]:0                 LISTENING       3480',
  '  TCP    127.0.0.1:8911         0.0.0.0:0              LISTENING       4676',
  '  TCP    192.168.1.5:52000      93.184.216.34:8080     ESTABLISHED     9999',
  '  TCP    0.0.0.0:18080          0.0.0.0:0              LISTENING       7777',
  '  TCP    0.0.0.0:80801          0.0.0.0:0              LISTENING       8888',
].join('\r\n');

test('parses IPv4 + IPv6 LISTENING rows for the port and dedupes the PID', () => {
  assert.deepEqual(parseWindowsNetstatPids(NETSTAT, 8080), [3480]);
});

test('ignores rows where the port appears only in the foreign (remote) address', () => {
  // 93.184.216.34:8080 is a foreign address on an ESTABLISHED row → not ours.
  assert.equal(parseWindowsNetstatPids(NETSTAT, 8080).includes(9999), false);
});

test('does not match a longer port that merely contains the digits (18080, 80801)', () => {
  assert.deepEqual(parseWindowsNetstatPids(NETSTAT, 8080), [3480]);
  assert.deepEqual(parseWindowsNetstatPids(NETSTAT, 18080), [7777]);
});

test('returns the listening PID for a distinct port', () => {
  assert.deepEqual(parseWindowsNetstatPids(NETSTAT, 8911), [4676]);
});

test('returns an empty array when no row listens on the port', () => {
  assert.deepEqual(parseWindowsNetstatPids(NETSTAT, 9090), []);
});

test('tolerates empty input', () => {
  assert.deepEqual(parseWindowsNetstatPids('', 8080), []);
});
