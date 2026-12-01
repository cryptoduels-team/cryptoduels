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
  assertNoImplicitUpgrade,
  assertRecordedVaultIsControllable,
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

  it('allows a mid-range vault-sized artifact (21,739 bytes) with room to spare', () => {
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

describe('assertRecordedVaultIsControllable', () => {
  const deployer = '0x257cad0e46e98c155765060bed21df70ebb5d11e';
  const record = { address: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e' };

  it('does nothing on a fresh environment with no saved record', async () => {
    await assertRecordedVaultIsControllable({
      record: null,
      deployerAddress: deployer,
      deployerIsAdmin: () => Promise.reject(new Error('must not be called')),
      networkName: '202601',
    });
  });

  it('accepts a record where the deployer still holds DEFAULT_ADMIN_ROLE', async () => {
    await assertRecordedVaultIsControllable({
      record,
      deployerAddress: deployer,
      deployerIsAdmin: () => Promise.resolve(true),
      networkName: '202601',
    });
  });

  it('refuses a record where the deployer lost admin, naming the files to delete', async () => {
    await assert.rejects(
      assertRecordedVaultIsControllable({
        record,
        deployerAddress: deployer,
        deployerIsAdmin: () => Promise.resolve(false),
        networkName: '202601',
      }),
      (error: Error) => {
        assert.match(error.message, /DEFAULT_ADMIN_ROLE/);
        assert.match(error.message, /CryptoDuelsVault.json/);
        assert.match(error.message, /CryptoDuelsVault_Proxy.json/);
        return true;
      },
    );
  });

  it('refuses a record whose proxy cannot answer at all', async () => {
    await assert.rejects(
      assertRecordedVaultIsControllable({
        record,
        deployerAddress: deployer,
        deployerIsAdmin: () => Promise.reject(new Error('execution reverted')),
        networkName: '202601',
      }),
      (error: Error) => {
        assert.match(error.message, /not a controllable vault/);
        assert.match(error.message, /execution reverted/);
        return true;
      },
    );
  });

  it('names the signing account when it is not the admin', async () => {
    await assert.rejects(
      assertRecordedVaultIsControllable({
        record,
        deployerAddress: deployer,
        deployerIsAdmin: () => Promise.resolve(false),
        networkName: '202601',
      }),
      (error: Error) => {
        assert.match(error.message, new RegExp(deployer));
        return true;
      },
    );
  });
});

describe('assertNoImplicitUpgrade', () => {
  const record = { address: '0x657bc7d47bc5d1c172cc3c97177165b33d9c5145' };

  it('allows a fresh stack with no record', () => {
    assert.doesNotThrow(() =>
      assertNoImplicitUpgrade({ record: null, allowInPlaceUpgrade: false, networkName: '202601' }),
    );
  });

  it('refuses to upgrade a recorded proxy by accident', () => {
    assert.throws(
      () => assertNoImplicitUpgrade({ record, allowInPlaceUpgrade: false, networkName: '202601' }),
      (error: Error) => {
        assert.match(error.message, /would UPGRADE/);
        assert.match(error.message, /transaction underpriced/);
        assert.match(error.message, /ALLOW_IN_PLACE_UPGRADE=true/);
        return true;
      },
    );
  });

  it('allows the upgrade when the caller asks for it', () => {
    assert.doesNotThrow(() =>
      assertNoImplicitUpgrade({ record, allowInPlaceUpgrade: true, networkName: '202601' }),
    );
  });
});
