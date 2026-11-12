/**
 * ADR-0033 S3 — the QA auto-fulfil flag must never fire against a real oracle.
 *
 * `fulfillPending()` only exists on a mock/local coordinator. The canonical Ronin
 * coordinators (mainnet and Saigon) do not have it. Production shipped with
 * `VRF_AUTO_FULFILL_QA=true` and `TESTNET_VRF_ADDRESS` pointing at the canonical
 * Saigon coordinator — the exact trap `docs/runbooks/vrf-coordinator-mismatch.md`
 * documents. Comparing the configured address against the canonical list makes the
 * trap impossible regardless of what the environment says, without deleting the QA
 * path the bot uses against a mock coordinator.
 */
import { describe, expect, it } from 'vitest';
import { resolveVrfAutoFulfillQa } from './vrf-auto-fulfill.js';

const CANONICAL_SAIGON = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
const MOCK = '0x1111111111111111111111111111111111111111';
const CANONICAL = [CANONICAL_SAIGON];

describe('resolveVrfAutoFulfillQa', () => {
  it('refuses to auto-fulfil against the canonical coordinator even when the flag is on', () => {
    expect(resolveVrfAutoFulfillQa(true, CANONICAL_SAIGON, CANONICAL)).toBe(false);
  });

  it('compares case-insensitively, so a checksummed address cannot slip through', () => {
    expect(
      resolveVrfAutoFulfillQa(true, '0xA60C1E07FA030E4B49EB54950ADB298AB94DD312', CANONICAL),
    ).toBe(false);
  });

  it('allows auto-fulfil against a QA/mock coordinator when the flag is on', () => {
    expect(resolveVrfAutoFulfillQa(true, MOCK, CANONICAL)).toBe(true);
  });

  it('stays off when the flag is off, whatever the coordinator is', () => {
    expect(resolveVrfAutoFulfillQa(false, MOCK, CANONICAL)).toBe(false);
  });

  it('stays off when no coordinator is configured — there is nothing to fulfil', () => {
    expect(resolveVrfAutoFulfillQa(true, '', CANONICAL)).toBe(false);
  });
});
