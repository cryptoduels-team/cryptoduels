/**
 * Tests for the Sourcify verification payload builder.
 *
 * The payload is the contract with an external service: a wrong field name or a
 * dropped source set makes the server answer "no match", which reads exactly
 * like a real bytecode mismatch. These tests pin the shape.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildVerifyPayload,
  CONTRACT_IDENTIFIER,
  type SourcifyBuildInfo,
} from '../scripts/lib/sourcify-payload.js';

const BUILD_INFO: SourcifyBuildInfo = {
  solcVersion: '0.8.28',
  input: {
    sources: {
      'contracts/CryptoDuelsVault.sol': { content: '// SPDX-License-Identifier: MIT' },
      'contracts/GameResolver.sol': { content: '// SPDX-License-Identifier: MIT' },
    },
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' },
  },
};

describe('buildVerifyPayload', () => {
  it('carries the compiler version reported by the build info', () => {
    assert.equal(buildVerifyPayload(BUILD_INFO).compilerVersion, '0.8.28');
  });

  it('sends the whole source set (a partial input would rebuild the wrong contract)', () => {
    const payload = buildVerifyPayload(BUILD_INFO);
    assert.deepEqual(Object.keys(payload.stdJsonInput.sources), [
      'contracts/CryptoDuelsVault.sol',
      'contracts/GameResolver.sol',
    ]);
  });

  it('sends the compilation settings verbatim (they decide the bytecode)', () => {
    const payload = buildVerifyPayload(BUILD_INFO);
    assert.deepEqual(payload.stdJsonInput.settings, {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'cancun',
    });
  });

  it('declares Solidity and pins the verified contract identifier', () => {
    const payload = buildVerifyPayload(BUILD_INFO);
    assert.equal(payload.stdJsonInput.language, 'Solidity');
    assert.equal(payload.contractIdentifier, CONTRACT_IDENTIFIER);
    assert.equal(payload.contractIdentifier, 'contracts/CryptoDuelsVault.sol:CryptoDuelsVault');
  });

  it('does not mutate the build info it is given', () => {
    const before = JSON.stringify(BUILD_INFO);
    buildVerifyPayload(BUILD_INFO);
    assert.equal(JSON.stringify(BUILD_INFO), before);
  });
});
