/**
 * Deploy network guard — the non-bypassable half of the deploy safety net.
 *
 * `deploy:saigon` / `deploy:mainnet` run `scripts/preflight-deploy.ts`, but a
 * direct `hardhat deploy --network X` skips it. This guard runs inside the
 * scripts, so these refusals cannot be bypassed.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertDeployableBytecode,
  assertDeployableEnvironment,
  EIP170_RUNTIME_LIMIT_BYTES,
  RONIN_MAINNET_CHAIN_ID,
  SAIGON_CHAIN_ID,
} from '../rocketh/deploy-guard.js';

function env(chainId: number, fork?: unknown) {
  return { network: { chain: { id: chainId }, fork } };
}

describe('assertDeployableEnvironment', () => {
  it('allows Saigon without any confirmation', () => {
    assert.doesNotThrow(() => assertDeployableEnvironment(env(SAIGON_CHAIN_ID), {}));
  });

  it('allows chain 2020 only with CONFIRM_MAINNET_DEPLOY=true', () => {
    assert.doesNotThrow(() =>
      assertDeployableEnvironment(env(RONIN_MAINNET_CHAIN_ID), {
        CONFIRM_MAINNET_DEPLOY: 'true',
      }),
    );
  });

  it('refuses chain 2020 without the explicit confirmation (real funds)', () => {
    for (const value of [undefined, 'false', 'TRUE', '1']) {
      assert.throws(
        () =>
          assertDeployableEnvironment(env(RONIN_MAINNET_CHAIN_ID), {
            CONFIRM_MAINNET_DEPLOY: value,
          }),
        /CONFIRM_MAINNET_DEPLOY/,
      );
    }
  });

  it('refuses a fork even on Saigon (a fork must not write records)', () => {
    assert.throws(
      () => assertDeployableEnvironment(env(SAIGON_CHAIN_ID, { networkName: 'saigon' }), {}),
      /FORK/,
    );
  });

  it('refuses any other chain id', () => {
    for (const id of [1, 31_337, 0]) {
      assert.throws(() => assertDeployableEnvironment(env(id), {}), /refusing chain/);
    }
  });
});

/**
 * EIP-170 size guard — the failure it replaces was an opaque RPC error after
 * gas estimation (`CreateContractSizeLimit`), on a build that only looked too
 * big because the artifact was stale. The guard must name the size and the fix.
 */
describe('assertDeployableBytecode', () => {
  const ofSize = (bytes: number) => `0x${'00'.repeat(bytes)}`;

  it('allows bytecode exactly at the EIP-170 limit', () => {
    assert.doesNotThrow(() =>
      assertDeployableBytecode(ofSize(EIP170_RUNTIME_LIMIT_BYTES), 'CryptoDuelsVault'),
    );
  });

  it('allows real vault-sized bytecode (21,739 bytes) with room to spare', () => {
    assert.doesNotThrow(() => assertDeployableBytecode(ofSize(21_739), 'CryptoDuelsVault'));
  });

  it('refuses one byte over the limit and names both sizes', () => {
    assert.throws(
      () => assertDeployableBytecode(ofSize(EIP170_RUNTIME_LIMIT_BYTES + 1), 'CryptoDuelsVault'),
      /CryptoDuelsVault runtime bytecode is 24577 bytes.*24576/s,
    );
  });

  it('names the stale artifact of 2026-10-18 (25,129 bytes) as the failure it prevents', () => {
    assert.throws(() => assertDeployableBytecode(ofSize(25_129), 'CryptoDuelsVault'), /viaIR/);
  });

  it('refuses an empty artifact instead of deploying nothing', () => {
    for (const empty of ['0x', '', undefined]) {
      assert.throws(() => assertDeployableBytecode(empty, 'GameResolver'), /no runtime bytecode/);
    }
  });
});
