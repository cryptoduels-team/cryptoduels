/**
 * env-schema coverage for the settlement attestation key
 * (odd/tasks/permissionless-settlement.md, T1).
 *
 * `ATTESTOR_PRIVATE_KEY` is optional: empty = attestation signer module
 * disabled. Parsed straight through envSchema (no process.exit dance — the
 * required-field pre-check lives in env-validator.buildConfig, which this
 * file does not import).
 */

import { describe, expect, it } from 'vitest';
import { envSchema } from '../config/env-schema.js';

const VALID_ATTESTOR_KEY = `0x${'b'.repeat(64)}` as const;

/** Minimal env with only the required fields set — everything else defaults. */
function baseEnv(): Record<string, string> {
  return {
    RONIN_RPC_URL: 'https://test.rpc',
    OPERATOR_PRIVATE_KEY: `0x${'a'.repeat(64)}`,
    VAULT_ADDRESS: `0x${'a'.repeat(40)}`,
    USDC_ADDRESS: `0x${'b'.repeat(40)}`,
    VRF_ADDRESS: `0x${'c'.repeat(40)}`,
  };
}

describe('envSchema — ATTESTOR_PRIVATE_KEY (settlement attestation)', () => {
  it('defaults to empty (module disabled) when unset', () => {
    const parsed = envSchema.parse(baseEnv());
    expect(parsed.ATTESTOR_PRIVATE_KEY).toBe('');
  });

  it('accepts a secp256k1 private key', () => {
    const parsed = envSchema.parse({
      ...baseEnv(),
      ATTESTOR_PRIVATE_KEY: VALID_ATTESTOR_KEY,
    });
    expect(parsed.ATTESTOR_PRIVATE_KEY).toBe(VALID_ATTESTOR_KEY);
  });
});
