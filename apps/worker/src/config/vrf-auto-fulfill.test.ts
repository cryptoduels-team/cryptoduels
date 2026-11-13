/**
 * ADR-0033 S3 + ADR-0034 — the QA auto-fulfil flag must never fire against a
 * coordinator that does not expose `fulfillPending()`.
 *
 * `fulfillPending()` exists only on a mock coordinator. Ronin's production
 * coordinators do not have it, and neither does ours (ADR-0034). Production once
 * shipped `VRF_AUTO_FULFILL_QA=true` against the canonical Saigon coordinator —
 * the trap `docs/runbooks/vrf-coordinator-mismatch.md` documents.
 *
 * The policy is an allow-list, not a list of coordinators to avoid: the QA path
 * fires only for an address someone named on purpose. That way a coordinator we
 * have not seen yet is refused by default instead of inheriting permission.
 */
import { describe, expect, it } from 'vitest';
import { resolveVrfAutoFulfillQa } from './vrf-auto-fulfill.js';

const RONIN_SAIGON = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
const RONIN_MAINNET = '0x16a62a921e7fec5bf867ff5c805b662db757b778';
const MOCK = '0x1111111111111111111111111111111111111111';

describe('resolveVrfAutoFulfillQa', () => {
  it('refuses Ronin canonical coordinators even when the flag is on and they are not listed', () => {
    expect(resolveVrfAutoFulfillQa(true, RONIN_SAIGON, '')).toBe(false);
    expect(resolveVrfAutoFulfillQa(true, RONIN_MAINNET, MOCK)).toBe(false);
  });

  it('refuses our own coordinator: it has no fulfillPending() either (ADR-0034)', () => {
    // The coordinator this plan deploys is not Ronin's, so a deny-list of Ronin
    // addresses would have granted it permission. The allow-list refuses it.
    const ours = '0x2222222222222222222222222222222222222222';
    expect(resolveVrfAutoFulfillQa(true, ours, '')).toBe(false);
    expect(resolveVrfAutoFulfillQa(true, ours, MOCK)).toBe(false);
  });

  it('allows auto-fulfil only against a coordinator named in the allow-list', () => {
    expect(resolveVrfAutoFulfillQa(true, MOCK, MOCK)).toBe(true);
  });

  it('accepts a list in one env value, separated by commas or spaces', () => {
    const other = '0x3333333333333333333333333333333333333333';
    expect(resolveVrfAutoFulfillQa(true, MOCK, `${other}, ${MOCK}`)).toBe(true);
    expect(resolveVrfAutoFulfillQa(true, MOCK, `${other} ${MOCK}`)).toBe(true);
    expect(resolveVrfAutoFulfillQa(true, other, `${other}, ${MOCK}`)).toBe(true);
  });

  it('compares case-insensitively, so a checksummed address cannot slip through', () => {
    expect(
      resolveVrfAutoFulfillQa(true, '0xA60C1E07FA030E4B49EB54950ADB298AB94DD312', RONIN_SAIGON),
    ).toBe(true);
    // A stray `0X` prefix in an env var must still name the same coordinator
    // rather than silently never matching it.
    expect(resolveVrfAutoFulfillQa(true, MOCK, '0X1111111111111111111111111111111111111111')).toBe(
      true,
    );
  });

  it('stays off when the flag is off, whatever the coordinator is', () => {
    expect(resolveVrfAutoFulfillQa(false, MOCK, MOCK)).toBe(false);
  });

  it('stays off when no coordinator is configured — there is nothing to fulfil', () => {
    expect(resolveVrfAutoFulfillQa(true, '', MOCK)).toBe(false);
    expect(resolveVrfAutoFulfillQa(true, '   ', MOCK)).toBe(false);
  });

  it('ignores empty entries, so a stray comma cannot grant permission to everyone', () => {
    expect(resolveVrfAutoFulfillQa(true, MOCK, ' , ,')).toBe(false);
  });
});
