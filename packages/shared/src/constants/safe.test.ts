import { describe, expect, it } from 'vitest';
import {
  RONIN_CONTRACT_NETWORKS,
  RONIN_CHAIN_IDS,
  SAFE_TX_SERVICE_URL,
  SAFE_UI_URL,
  type SafeChainId,
  type RoninSafeAddresses,
} from './safe';

describe('RONIN_CONTRACT_NETWORKS', () => {
  it('contains mainnet (2020) with v1.3.0 singleton addresses', () => {
    const mainnet = RONIN_CONTRACT_NETWORKS[2020];
    expect(mainnet).toBeDefined();

    // v1.3.0 canonical addresses per Safe registry
    expect(mainnet!.safeSingletonAddress.toLowerCase()).toBe(
      '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552'.toLowerCase(),
    );
    expect(mainnet!.safeProxyFactoryAddress.toLowerCase()).toBe(
      '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2'.toLowerCase(),
    );
    expect(mainnet!.multiSendAddress.toLowerCase()).toBe(
      '0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761'.toLowerCase(),
    );
    expect(mainnet!.multiSendCallOnlyAddress.toLowerCase()).toBe(
      '0x40A2aCCbd92BCA938b02010E17A5b8929b49130D'.toLowerCase(),
    );
    expect(mainnet!.fallbackHandlerAddress.toLowerCase()).toBe(
      '0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4'.toLowerCase(),
    );
    expect(mainnet!.signMessageLibAddress.toLowerCase()).toBe(
      '0xA65387F16B013cf2Af4605Ad8aA5ec25a2cbA3a2'.toLowerCase(),
    );
    expect(mainnet!.createCallAddress.toLowerCase()).toBe(
      '0x7cbB62EaA69F79e6873cD1ecB2392971036cFAa4'.toLowerCase(),
    );
  });

  it('contains all required Safe contract fields', () => {
    const mainnet = RONIN_CONTRACT_NETWORKS[2020];
    expect(mainnet).toBeDefined();
    expect(mainnet!.safeSingletonAddress).toBeTruthy();
    expect(mainnet!.safeProxyFactoryAddress).toBeTruthy();
    expect(mainnet!.multiSendAddress).toBeTruthy();
    expect(mainnet!.multiSendCallOnlyAddress).toBeTruthy();
    expect(mainnet!.fallbackHandlerAddress).toBeTruthy();
    expect(mainnet!.signMessageLibAddress).toBeTruthy();
    expect(mainnet!.createCallAddress).toBeTruthy();
  });
});

describe('RONIN_CHAIN_IDS', () => {
  it('includes mainnet (2020)', () => {
    expect(RONIN_CHAIN_IDS).toContain(2020);
  });

  it('includes Saigon testnet (202601)', () => {
    expect(RONIN_CHAIN_IDS).toContain(202601);
  });

  it('does NOT include legacy L1 Saigon chainId (2021)', () => {
    expect(RONIN_CHAIN_IDS).not.toContain(2021);
  });
});

describe('SafeChainId type', () => {
  it('only includes mainnet (2020) — Saigon has no canonical Safe', () => {
    // Compile-time guard: SafeChainId must be assignable to 2020
    const _safeChainId: SafeChainId = 2020;
    expect(_safeChainId).toBe(2020);
  });

  it('RONIN_CONTRACT_NETWORKS keys match SafeChainId', () => {
    const keys = Object.keys(RONIN_CONTRACT_NETWORKS).map(Number);
    expect(keys).toEqual([2020]);
  });
});

describe('Safe URLs', () => {
  it('TX service URL points to Ronin multisig service', () => {
    expect(SAFE_TX_SERVICE_URL).toContain('multisig.roninchain.com');
  });

  it('UI URL points to Den-operated Safe UI', () => {
    expect(SAFE_UI_URL).toContain('ronin.safe.onchainden.com');
  });
});
