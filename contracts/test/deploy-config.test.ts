/**
 * Deploy script regression tests — guards against silent edits to the VRF
 * coordinator address (root cause of PR #137 incident: someone changed
 * `0xa60c1e07...` to a phantom address, breaking every chance-game duel on
 * Saigon for ~42 days until it was caught in May 2026).
 *
 * The Hardhat test suite uses MockVRFCoordinator, so these tests are the
 * only line of defense against a config drift in `002_deploy_vault.ts`
 * before it reaches a real-chain deploy.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';

// Official VRF coordinators per docs.roninchain.com/developers/tools/vrf
// (verified 2026-05-17 via on-chain estimateRequestRandomFee returning non-zero).
const OFFICIAL_VRF_COORDINATORS: Record<number, string> = {
  2020: '0x16a62a921e7fec5bf867ff5c805b662db757b778', // Ronin mainnet
  202601: '0xa60c1e07fa030e4b49eb54950adb298ab94dd312', // Saigon testnet
};

describe('deploy/002_deploy_vault.ts — VRF coordinator config', () => {
  const deployScript = readFileSync(
    resolve(import.meta.dirname ?? '.', '../deploy/002_deploy_vault.ts'),
    'utf-8',
  );

  // Extract the VRF_COORDINATOR record body specifically (not USDC or other maps).
  const vrfRecordMatch = deployScript.match(
    /VRF_COORDINATOR:\s*Record<number,\s*string>\s*=\s*\{([\s\S]*?)\}/,
  );
  assert.ok(vrfRecordMatch, 'VRF_COORDINATOR record not found in deploy script');
  const vrfBlock = vrfRecordMatch[1];

  for (const [chainId, expected] of Object.entries(OFFICIAL_VRF_COORDINATORS)) {
    it(`chain ${chainId} maps to the canonical Ronin VRF coordinator ${expected}`, () => {
      const pattern = new RegExp(`${chainId}\\s*:\\s*['"]([0-9a-fA-Fx]+)['"]`);
      const match = vrfBlock.match(pattern);
      assert.ok(match, `VRF_COORDINATOR entry for chain ${chainId} not found`);
      const actual = match[1].toLowerCase();
      assert.equal(
        actual,
        expected.toLowerCase(),
        `Chain ${chainId} coordinator must match the docs (https://docs.roninchain.com/developers/tools/vrf). ` +
          `Got ${actual}, expected ${expected}. ` +
          `If Ronin published a new coordinator, update the OFFICIAL_VRF_COORDINATORS map AND ` +
          `verify on-chain that estimateRequestRandomFee returns non-zero before deploying.`,
      );
    });
  }

  it('does NOT contain the phantom Saigon coordinator 0xa155c6e5... (PR #137 regression)', () => {
    const phantom = '0xa155c6e5d0a5e6b6885a80279177dd5aea099743';
    assert.ok(
      !deployScript.toLowerCase().includes(phantom.toLowerCase()),
      `Phantom coordinator ${phantom} reintroduced — this is the root cause of the May 2026 VRF outage. See engram architecture/vault-v7-vrf-coordinator-fix.`,
    );
  });
});
