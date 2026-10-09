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
import {
  evaluateDeployPreflight,
  TARGET_CHAIN_ID,
  verifyRpcChainId,
} from '../scripts/deploy-preflight.lib.js';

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

/** Minimal Response-shaped stub: only `ok`, `status` and `json()` are read. */
function rpcResponse(payload: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => payload,
  } as unknown as Response;
}

describe('verifyRpcChainId', () => {
  const URL = 'https://rpc.example';

  it('passes when the RPC reports the expected chain id (hex)', async () => {
    const fetchImpl = (async () => rpcResponse({ result: '0x3' })) as unknown as typeof fetch;
    assert.deepEqual(await verifyRpcChainId(URL, 3, fetchImpl), { ok: true });
  });

  it('refuses when the RPC reports a different chain (hex 2020 vs 202601)', async () => {
    const fetchImpl = (async () => rpcResponse({ result: '0x7e4' })) as unknown as typeof fetch;
    const result = await verifyRpcChainId(URL, 202_601, fetchImpl);
    assert.equal(result.ok, false);
  });

  it('refuses on a non-2xx response', async () => {
    const fetchImpl = (async () => rpcResponse({}, false, 502)) as unknown as typeof fetch;
    const result = await verifyRpcChainId(URL, 3, fetchImpl);
    assert.equal(result.ok, false);
  });

  it('refuses when the response carries no result', async () => {
    const fetchImpl = (async () =>
      rpcResponse({ error: { message: 'rate limited' } })) as unknown as typeof fetch;
    const result = await verifyRpcChainId(URL, 3, fetchImpl);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.reason, /rate limited/);
  });

  it('refuses an unparseable chain id', async () => {
    const fetchImpl = (async () => rpcResponse({ result: 'not-a-hex' })) as unknown as typeof fetch;
    assert.equal((await verifyRpcChainId(URL, 3, fetchImpl)).ok, false);
  });

  it('fails closed when the RPC is unreachable', async () => {
    const fetchImpl = (async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    const result = await verifyRpcChainId(URL, 3, fetchImpl);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.reason, /could not reach/);
  });

  it('sends an abort signal so a hung RPC cannot hang the preflight', async () => {
    let seen: RequestInit | undefined;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      seen = init;
      return rpcResponse({ result: '0x3' });
    }) as unknown as typeof fetch;
    await verifyRpcChainId(URL, 3, fetchImpl, 50);
    assert.ok(seen?.signal instanceof AbortSignal, 'fetch must receive an AbortSignal');
  });

  it('refuses when the request is aborted by the timeout (TimeoutError)', async () => {
    const fetchImpl = (async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    }) as unknown as typeof fetch;
    const result = await verifyRpcChainId(URL, 3, fetchImpl, 50);
    assert.equal(result.ok, false);
  });
});
