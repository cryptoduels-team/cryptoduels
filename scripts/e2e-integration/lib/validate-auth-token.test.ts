/**
 * TDD RED tests — Finding #2: wallet-bridge unauthenticated signing oracle.
 *
 * `validateAuthToken` does not yet exist. All 4 tests fail with MODULE_NOT_FOUND
 * (or a named-export error) on the current codebase — RED state.
 *
 * Run: pnpm exec tsx --test scripts/e2e-integration/lib/validate-auth-token.test.ts
 *
 * When GREEN:
 *   - `validate-auth-token.ts` exports `validateAuthToken(headers, expectedToken): boolean`.
 *   - Implementation uses `safeCompare` from `apps/worker/src/auth/safe-compare.ts`
 *     (or an equivalent constant-time comparison) to prevent timing oracles.
 *   - wallet-bridge.ts imports it and uses it in the POST /rpc handler.
 *
 * Constant-time guarantee: the unit tests below cannot directly verify timing.
 * That property is enforced by requiring the implementation to use `safeCompare`
 * (verified visually in the GREEN diff). This is a deliberate scope cut — timing
 * oracle tests require instrumented environments not available in node:test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAuthToken } from './validate-auth-token';

test('VAT-01 returns true when Authorization header matches expected Bearer token', () => {
  assert.equal(
    validateAuthToken({ authorization: 'Bearer abc123' }, 'abc123'),
    true,
  );
});

test('VAT-02 returns false when Authorization header is missing', () => {
  assert.equal(validateAuthToken({}, 'abc123'), false);
});

test('VAT-03 returns false when Authorization header uses wrong scheme', () => {
  assert.equal(
    validateAuthToken({ authorization: 'Basic abc123' }, 'abc123'),
    false,
  );
});

test('VAT-04 returns false when token does not match', () => {
  assert.equal(
    validateAuthToken({ authorization: 'Bearer wrong-token' }, 'abc123'),
    false,
  );
});
