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

// The upgrade script is the operational path that will FIX a live Vault whose
// vrfCoordinator is already the phantom (as discovered on-chain 2026-08-23 for
// 0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e). Unlike the deploy script, it MUST
// reference the phantom in order to detect "still phantom" before upgrading, so
// a naive "contains (lowercased)" guard would be wrong. These tests pin the
// CORRECT direction: upgrade target is the canonical coordinator, and the
// phantom is only ever a diagnosis constant, never the implementation target.
describe('scripts/upgrade-vault-v7-vrf-coordinator-fix.ts — upgrade direction guard', () => {
  const upgradeScript = readFileSync(
    resolve(
      import.meta.dirname ?? '.',
      '../scripts/upgrade-vault-v7-vrf-coordinator-fix.ts',
    ),
    'utf-8',
  );

  const CORRECT = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';

  it('targets the canonical Saigon coordinator as the NEW implementation argument', () => {
    const target = CORRECT.toLowerCase();
    // The v7 script must bake the canonical address into the new implementation's
    // constructor via deployment args (VRF_COORDINATOR_CORRECT).
    assert.ok(
      upgradeScript.includes('VRF_COORDINATOR_CORRECT'),
      'upgrade script must define VRF_COORDINATOR_CORRECT',
    );
    assert.ok(
      upgradeScript.toLowerCase().includes(target),
      `upgrade script must encode the canonical Saigon coordinator (${target})`,
    );
  });

it('never upgrades the proxy to the phantom implementation address', () => {
    const phantom = '0xa155c6e5d0a5e6b6885a80279177dd5aea099743';
    // The upgrade executes through writeContract({functionName:'upgradeToAndCall'}),
    // not a literal 'upgradeToAndCall(' call — so a match() against the bare
    // function name captures the ABI declaration and inspects nothing real.
    // Assert structurally instead: every invocation must (1) supply the new
    // implementation as the `newImplAddress` variable (never a hardcoded literal),
    // and (2) never reference the phantom address within the call arguments.
    // Filter to writeContract sites (not comments) by anchoring on `args:`.
    //
    // Using a single anchored regex instead of matchAll+filter avoids the
    // fragility of scanning an arbitrary span for the args: keyword. The pattern
    // captures functionName and args in the same match, so the guard is scoped
    // to the exact invocation (engram daily-review fix).
    const invocations = [
      ...upgradeScript.matchAll(
        /functionName:\s*['"](upgradeToAndCall|upgradeTo)['"][\s\S]{0,600}args:\s*(\[.*?\])/gs,
      ),
    ];
    assert.ok(
      invocations.length >= 1,
      'upgrade script must contain a writeContract({functionName:"upgradeToAndCall"}) call',
    );
    for (const inv of invocations) {
      assert.ok(
        inv[0].includes('newImplAddress'),
        'upgradeToAndCall call must pass its new target via the newImplAddress variable — never hardcode the implementation address',
      );
      assert.ok(
        !inv[0].toLowerCase().includes(phantom.toLowerCase()),
        'upgradeToAndCall call must never reference the phantom address',
      );
      // Guard against hardcoded 40-hex implementation addresses.
      // The regex strips the variable name before checking so we don't false
      // positive on `newImplAddress` containing hex-like substrings.
      const stripped = inv[0].replace(/newImplAddress/g, '');
      assert.ok(
        !/[0-9a-fA-F]{40}/.test(stripped),
        'upgradeToAndCall must not hardcode a raw 40-hex implementation address in its arguments',
      );
    }
  });

  it('constructor args reference the canonical coordinator constant, never phantom', () => {
    // The deployment path (constructor args) must reference the canonical
    // coordinator constant — otherwise the immutable bytecode would bake a
    // wrong address in.
    const deployCall = upgradeScript.match(
      /encodeDeployData[\s\S]{0,500}?args:\s*\[([^\]]*)\]/,
    );
    assert.ok(deployCall, 'encodeDeployData call with args must exist');
    assert.ok(
      deployCall[1].includes('VRF_COORDINATOR_CORRECT'),
      'encodeDeployData constructor args must reference VRF_COORDINATOR_CORRECT',
    );
    assert.ok(
      !deployCall[1].toUpperCase().includes('PHANTOM'),
      'encodeDeployData constructor args must not reference the phantom constant',
    );
  });

  it('VRF_COORDINATOR_CORRECT constant equals the canonical Saigon coordinator', () => {
    // The constant itself must equal the canonical address — a changed constant
    // value would silently bake the wrong coordinator into bytecode.
    const constDef = upgradeScript.match(
      /VRF_COORDINATOR_CORRECT\s*:\s*Address\s*=\s*'(0x[0-9a-fA-F]{40})'/,
    );
    assert.ok(constDef, 'VRF_COORDINATOR_CORRECT constant must be defined');
    assert.equal(
      constDef[1].toLowerCase(),
      CORRECT.toLowerCase(),
      'VRF_COORDINATOR_CORRECT constant value must be the canonical Saigon coordinator',
    );
  });
});
