import { describe, expect, it } from 'vitest';
import { ADDRESSES, type CanonicalChainAddresses, type RoninChainId } from './addresses';

const HEX_ADDRESS = /^0x[a-fA-F0-9]{40}$/;

describe('ADDRESSES — Ronin chain canonical addresses', () => {
  it('ADDR-Shape: exposes exactly mainnet + saigon entries', () => {
    expect(Object.keys(ADDRESSES).sort()).toEqual(['mainnet', 'saigon']);
  });

  it('ADDR-MainnetChainId: mainnet chainId is 2020 (Ronin L1)', () => {
    expect(ADDRESSES.mainnet.chainId).toBe(2020);
  });

  it('ADDR-SaigonChainId: saigon chainId is 202601 (post feb 2026 migration)', () => {
    expect(ADDRESSES.saigon.chainId).toBe(202601);
  });

  it('ADDR-UsdcAlwaysSet: every chain entry has a USDC address (chain bootstrap requirement)', () => {
    for (const chain of Object.values(ADDRESSES)) {
      expect(chain.usdc).toMatch(HEX_ADDRESS);
    }
  });

  it('ADDR-VrfAlwaysSet: every chain entry has a VRF address (chain bootstrap requirement)', () => {
    for (const chain of Object.values(ADDRESSES)) {
      expect(chain.vrf).toMatch(HEX_ADDRESS);
    }
  });

  it('ADDR-VaultShape: vault is `Address | undefined` (undefined until deployed)', () => {
    for (const chain of Object.values(ADDRESSES)) {
      if (chain.vault !== undefined) {
        expect(chain.vault).toMatch(HEX_ADDRESS);
      }
    }
  });

  it('ADDR-GameResolverShape: gameResolver is `Address | undefined` (undefined until deployed)', () => {
    for (const chain of Object.values(ADDRESSES)) {
      if (chain.gameResolver !== undefined) {
        expect(chain.gameResolver).toMatch(HEX_ADDRESS);
      }
    }
  });

  it('ADDR-SaigonDeployed: saigon has all four contracts set (testnet is fully live)', () => {
    expect(ADDRESSES.saigon.vault).toMatch(HEX_ADDRESS);
    expect(ADDRESSES.saigon.gameResolver).toMatch(HEX_ADDRESS);
  });

  it('ADDR-MainnetPending: mainnet vault + gameResolver are undefined (pre-deploy)', () => {
    // Lock the pre-deploy state — when mainnet ships, this assertion flips
    // intentionally and the PR that lands the addresses will update it.
    expect(ADDRESSES.mainnet.vault).toBeUndefined();
    expect(ADDRESSES.mainnet.gameResolver).toBeUndefined();
  });

  it('ADDR-Frozen: ADDRESSES root is frozen', () => {
    expect(Object.isFrozen(ADDRESSES)).toBe(true);
  });

  it('ADDR-FrozenDeep: mainnet and saigon entries are individually frozen', () => {
    expect(Object.isFrozen(ADDRESSES.mainnet)).toBe(true);
    expect(Object.isFrozen(ADDRESSES.saigon)).toBe(true);
  });

  it('ADDR-NoCrossContamination: mainnet usdc !== saigon usdc (different chains)', () => {
    expect(ADDRESSES.mainnet.usdc).not.toBe(ADDRESSES.saigon.usdc);
  });

  it('ADDR-TypeContract: RoninChainId union matches chainIds in registry', () => {
    // Compile-time contract: every chain's chainId must be a RoninChainId.
    // This assignment is a static guard — if it stops compiling, the type
    // and the data drifted apart and the build fails before runtime.
    const _mainnetChainId: RoninChainId = ADDRESSES.mainnet.chainId;
    const _saigonChainId: RoninChainId = ADDRESSES.saigon.chainId;
    const _shape: CanonicalChainAddresses = ADDRESSES.saigon;
    // Runtime mirror so the test is not dead under JS-only emit.
    expect([2020, 202601]).toContain(_mainnetChainId);
    expect([2020, 202601]).toContain(_saigonChainId);
    expect(_shape.chainId).toBe(202601);
  });
});
