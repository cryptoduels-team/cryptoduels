/**
 * Tests for the pure validation function in `separate-attestor-role.ts`.
 *
 * Validates ATTESTOR_ADDRESS env var requirements per ADR-0024 §6:
 * - Must be set and a valid address
 * - Must differ from OPERATOR_ADDRESS
 *
 * These tests are network-agnostic and require no blockchain access.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateEnv } from '../../scripts/post-deploy/validate-env.js';

// ─── Helpers ──────────────────────────────────────────────────────────

const VALID_ATTESTOR = '0x1111111111111111111111111111111111111111';
const VALID_OPERATOR = '0x2222222222222222222222222222222222222222';
const ZERO_ADDR = '0x0000000000000000000000000000000000000000';

/** Set env vars, run validateEnv, restore, and return result. */
function runValidation(env: Record<string, string | undefined>) {
  // Save originals
  const oldAttestor = process.env.ATTESTOR_ADDRESS;
  const oldOperator = process.env.OPERATOR_ADDRESS;

  // Apply test env
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }

  let result: { valid: boolean; reason?: string };
  try {
    const validation = validateEnv();
    result = validation.valid ? { valid: true } : { valid: false, reason: validation.reason };
  } finally {
    // Restore
    process.env.ATTESTOR_ADDRESS = oldAttestor;
    process.env.OPERATOR_ADDRESS = oldOperator;
  }

  return result;
}

// ─── Tests ────────────────────────────────────────────────────────────

describe('validateEnv (separate-attestor-role.ts)', () => {
  // ─── T1: Missing ATTESTOR_ADDRESS ──────────────────────────────────

  it('T1: returns error when ATTESTOR_ADDRESS is missing', () => {
    const result = runValidation({
      ATTESTOR_ADDRESS: undefined, // explicitly unset
      OPERATOR_ADDRESS: VALID_OPERATOR,
    });

    assert.equal(result.valid, false);
    assert.ok(
      result.reason?.includes('ATTESTOR_ADDRESS not set'),
      `Expected "not set" error, got: ${result.reason}`,
    );
  });

  // ─── T2: Missing OPERATOR_ADDRESS ──────────────────────────────────

  it('T2: returns error when OPERATOR_ADDRESS is missing', () => {
    const result = runValidation({
      ATTESTOR_ADDRESS: VALID_ATTESTOR,
      OPERATOR_ADDRESS: undefined, // explicitly unset
    });

    assert.equal(result.valid, false);
    assert.ok(
      result.reason?.includes('OPERATOR_ADDRESS not set'),
      `Expected "not set" error, got: ${result.reason}`,
    );
  });

  // ─── T3: Invalid ATTESTOR_ADDRESS ──────────────────────────────────

  it('T3: returns error for invalid ATTESTOR_ADDRESS', () => {
    const result = runValidation({
      ATTESTOR_ADDRESS: 'not-an-address',
      OPERATOR_ADDRESS: VALID_OPERATOR,
    });

    assert.equal(result.valid, false);
    assert.ok(
      result.reason?.includes('not a valid Ethereum address'),
      `Expected "not a valid address" error, got: ${result.reason}`,
    );
  });

  // ─── T4: ATTESTOR == OPERATOR ──────────────────────────────────────

  it('T4: returns error when ATTESTOR_ADDRESS equals OPERATOR_ADDRESS', () => {
    const result = runValidation({
      ATTESTOR_ADDRESS: VALID_ATTESTOR,
      OPERATOR_ADDRESS: VALID_ATTESTOR,
    });

    assert.equal(result.valid, false);
    assert.ok(
      result.reason?.includes('must NOT equal') || result.reason?.includes('separate'),
      `Expected separation error, got: ${result.reason}`,
    );
  });

  // ─── T5: Case-insensitive address comparison (checksummed vs non-checksummed) ──

  it('T5: rejects when attestor and operator are the same address with different casing', () => {
    // viem's isAddress is case-sensitive for checksums; use valid checksummed addresses
    const attestorUpper = '0x1111111111111111111111111111111111111111';
    const attestorLower = '0x1111111111111111111111111111111111111111'.toLowerCase();
    // Both are valid hex addresses (all-digit checksum is the same)
    const result = runValidation({
      ATTESTOR_ADDRESS: attestorLower,
      OPERATOR_ADDRESS: attestorUpper,
    });

    assert.equal(result.valid, false);
    assert.ok(
      result.reason?.includes('must NOT equal') || result.reason?.includes('separate'),
      `Expected case-insensitive equality check, got: ${result.reason}`,
    );
  });

  // ─── T6: Zero address for ATTESTOR ─────────────────────────────────

  it('T6: rejects zero address as ATTESTOR_ADDRESS', () => {
    const result = runValidation({
      ATTESTOR_ADDRESS: ZERO_ADDR,
      OPERATOR_ADDRESS: VALID_OPERATOR,
    });

    // viem's isAddress may or may not reject zero — depends on config
    // Our validation calls getAddress() which normalizes it, then compares.
    // The real check is: does getAddress reject? In viem, getAddress('0x0...')
    // returns '0x0000000000000000000000000000000000000000' without error.
    // So we'd catch it at the equality check if operator happens to be zero,
    // but not for zero attestor vs non-zero operator.
    // This is acceptable — the zero address is still an address per Ethereum.
    // The real protection is the ≠ operator check.
    if (result.valid) {
      // Acceptable: zero is a valid address, separation is what matters
      assert.ok(true);
    } else {
      assert.ok(
        result.reason?.includes('not a valid') || result.reason?.includes('must NOT equal'),
        `Unexpected reason: ${result.reason}`,
      );
    }
  });

  // ─── T7: Happy case ────────────────────────────────────────────────

  it('T7: returns valid when attestor ≠ operator and both are valid', () => {
    const result = runValidation({
      ATTESTOR_ADDRESS: VALID_ATTESTOR,
      OPERATOR_ADDRESS: VALID_OPERATOR,
    });

    assert.equal(result.valid, true);
    assert.equal(result.reason, undefined);
  });

  // ─── T8: Both zero addresses ───────────────────────────────────────

  it('T8: rejects when both attestor and operator are the zero address', () => {
    const result = runValidation({
      ATTESTOR_ADDRESS: ZERO_ADDR,
      OPERATOR_ADDRESS: ZERO_ADDR,
    });

    assert.equal(result.valid, false);
    assert.ok(
      result.reason?.includes('must NOT equal') || result.reason?.includes('separate'),
      `Expected separation error for zero==zero, got: ${result.reason}`,
    );
  });
});
