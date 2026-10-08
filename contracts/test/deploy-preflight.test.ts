/**
 * Deploy preflight — pure decision rules.
 *
 * The preflight runs before `hardhat deploy`, which signs real transactions.
 * These tests pin every refusal: an unknown target, a missing key, mainnet
 * without the explicit confirmation, and the chain-id mapping used to verify
 * the RPC. A regression here would silently remove a real-fund guard rail.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateDeployPreflight, TARGET_CHAIN_ID } from '../scripts/deploy-preflight.lib.js';

const KEY = { DEPLOYER_PRIVATE_KEY: `0x${'ab'.repeat(32)}` };

describe('evaluateDeployPreflight', () => {
  it('allows saigon with a deployer key and maps its chain id', () => {
    const result = evaluateDeployPreflight({ network: 'saigon', env: KEY });
    assert.deepEqual(result, { ok: true, target: 'saigon', chainId: 202_601 });
  });

  it('allows mainnet only with the explicit confirmation', () => {
    const result = evaluateDeployPreflight({
      network: 'mainnet',
      env: { ...KEY, CONFIRM_MAINNET_DEPLOY: 'true' },
    });
    assert.deepEqual(result, { ok: true, target: 'mainnet', chainId: 2_020 });
  });

  it('refuses an unknown or empty target (no default network for signing)', () => {
    for (const network of ['', 'hardhat', 'localhost', 'ronin', 'MAINNET']) {
      const result = evaluateDeployPreflight({ network, env: KEY });
      assert.equal(result.ok, false, `expected "${network}" to be refused`);
    }
  });

  it('refuses when the deployer key is missing', () => {
    const result = evaluateDeployPreflight({ network: 'saigon', env: {} });
    assert.equal(result.ok, false);
  });

  it('refuses mainnet without CONFIRM_MAINNET_DEPLOY=true', () => {
    for (const value of [undefined, 'false', 'TRUE', '1']) {
      const result = evaluateDeployPreflight({
        network: 'mainnet',
        env: { ...KEY, CONFIRM_MAINNET_DEPLOY: value },
      });
      assert.equal(result.ok, false, `expected confirmation "${value}" to be refused`);
    }
  });

  it('does not require the mainnet confirmation for saigon', () => {
    assert.equal(evaluateDeployPreflight({ network: 'saigon', env: KEY }).ok, true);
  });

  it('keeps the target chain ids canonical (Saigon 202601, Ronin mainnet 2020)', () => {
    assert.equal(TARGET_CHAIN_ID.saigon, 202_601);
    assert.equal(TARGET_CHAIN_ID.mainnet, 2_020);
  });
});
