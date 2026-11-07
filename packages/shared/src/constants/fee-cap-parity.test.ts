import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_FEE_BPS } from './tiers.js';

/**
 * The fee cap exists in the Solidity contract and in TypeScript. Nothing tied
 * them together, so raising it on one side would let the UI reject values the
 * chain accepts (or the reverse) with no test noticing.
 *
 * This reads the contract source and compares. It is a text-level check on
 * purpose: the alternative is deploying the contract in a test, which this
 * package cannot do and which would test the deployment, not the constant.
 */
describe('MAX_FEE_BPS — parity with CryptoDuelsVaultAdmin.sol', () => {
  const contractPath = join(__dirname, '../../../../contracts/contracts/CryptoDuelsVaultAdmin.sol');

  function contractFeeCap(): bigint {
    const source = readFileSync(contractPath, 'utf-8');
    // Match ONLY the real declaration: `uint16 ... constant MAX_FEE_BPS = ...`.
    // The pattern anchors on `uint16` so a NatSpec comment mentioning the same
    // constant name cannot produce a false match, and requires the full
    // `uint16 … constant` shape so `internal` or visibility-less declarations
    // are also caught (the test fails instead of silently comparing the wrong
    // value).
    const re =
      /uint16\s+(?:public|internal|private|external)\s+constant\s+MAX_FEE_BPS\s*=\s*(\d+)\s*;/g;
    const matches = [...source.matchAll(re)];
    if (matches.length === 0) {
      throw new Error(
        `MAX_FEE_BPS not found in ${contractPath}. Expected exactly one declaration: uint16 ` +
          'public constant MAX_FEE_BPS = <N>; If the constant was renamed or changed storage, update this test.',
      );
    }
    if (matches.length > 1) {
      throw new Error(
        `Expected exactly one MAX_FEE_BPS declaration in ${contractPath}, found ${matches.length}. ` +
          'Check for duplicate declarations or a comment that accidentally matches the pattern.',
      );
    }
    return BigInt(matches[0][1]);
  }

  it('FEE-CAP.1 — the TypeScript cap equals the contract cap', () => {
    expect(MAX_FEE_BPS).toBe(contractFeeCap());
  });

  it('FEE-CAP.2 — the cap is the documented 10%', () => {
    // SPEC.md §4.1 fixes the highest tier fee at 250 bps, and the contract caps
    // at 1000 (10%). A cap below the highest tier fee would make a valid tier
    // impossible to configure.
    expect(MAX_FEE_BPS).toBe(1_000n);
  });
});
