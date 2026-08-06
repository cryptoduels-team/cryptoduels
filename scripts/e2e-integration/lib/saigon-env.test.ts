/**
 * Unit tests for the Saigon env contract.
 *
 * Run: `pnpm exec tsx --test scripts/e2e-integration/lib/saigon-env.test.ts`
 *
 * Guards the env-parity invariants that the matchmaking fix depends on
 * (SIWE_DOMAINS, the diagnostics) and the security invariant (no private keys).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { buildSaigonEnvLines, type SaigonEnvParams } from './saigon-env';

const PARAMS: SaigonEnvParams = {
  repoRoot: resolve(import.meta.dirname, '..', '..', '..'),
  vaultAddress: '0xVAULT',
  usdcAddress: '0xUSDC',
  resolverAddress: '0xRESOLVER',
  operatorAddress: '0xOPERATOR',
  playerAAddress: '0xPLAYERA',
  playerBAddress: '0xPLAYERB',
  vrfAddress: '0xVRF',
  rpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
  chainId: 202601,
  workerPort: 8080,
  bridgePortA: 8911,
  bridgePortB: 8912,
};

test('includes SIWE_DOMAINS=localhost:3000 — the matchmaking unblock', () => {
  assert.ok(buildSaigonEnvLines(PARAMS).includes('SIWE_DOMAINS=localhost:3000'));
});

test('includes the SIWE + worker-log diagnostics', () => {
  const lines = buildSaigonEnvLines(PARAMS);
  assert.ok(lines.includes('SIWE_VERBOSE_AUTH_LOG=true'));
  const logLine = lines.find((l) => l.startsWith('WORKER_LOG_FILE='));
  assert.ok(logLine, 'WORKER_LOG_FILE must be present');
  // Forward slashes + inside the worker cwd (logger.ts containment invariant).
  assert.ok(logLine.endsWith('apps/worker/.worker-diag.log'));
  assert.equal(logLine.includes('\\'), false);
});

test('includes the worker chain config keyed off the params', () => {
  const lines = buildSaigonEnvLines(PARAMS);
  for (const expected of [
    'PORT=8080',
    'CHAIN_ID=202601',
    'RONIN_RPC_URL=https://saigon-testnet.roninchain.com/rpc',
    'VAULT_ADDRESS=0xVAULT',
    'USDC_ADDRESS=0xUSDC',
    'VRF_ADDRESS=0xVRF',
    'NODE_ENV=test',
    'WALLET_BRIDGE_PORT_A=8911',
    'WALLET_BRIDGE_PORT_B=8912',
  ]) {
    assert.ok(lines.includes(expected), `missing: ${expected}`);
  }
});

test('NEVER assigns a private key value (security invariant)', () => {
  // Inspect assignment lines only — comments may legitimately *mention*
  // OPERATOR_PRIVATE_KEY to document that it is passed via spawn env, not file.
  const assignments = buildSaigonEnvLines(PARAMS).filter(
    (l) => !l.startsWith('#') && l.includes('='),
  );
  for (const line of assignments) {
    const [key, value = ''] = line.split('=');
    assert.equal(key.includes('PRIVATE_KEY'), false, `private-key env assigned: ${line}`);
    assert.equal(/0x[a-fA-F0-9]{64}/.test(value), false, `64-hex secret value in: ${line}`);
  }
});
