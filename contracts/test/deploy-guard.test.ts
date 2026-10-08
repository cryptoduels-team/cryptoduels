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
  assertDeployableEnvironment,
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
