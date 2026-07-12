/**
 * Tests para `validateAddressConfig` — validación de coherencia entre el chain
 * ID y las direcciones canónicas.
 *
 * Por qué este test existe (AGENTS.md): "typo mainnet vs Saigon = fund loss".
 * Un dev configura `NEXT_PUBLIC_CHAIN_ID=2020` (mainnet) pero deja el
 * `NEXT_PUBLIC_USDC_ADDRESS` apuntando al USDC de Saigon. La app arranca, lee
 * balances de un USDC equivocado, y los depósitos van a contratos que no son
 * los de mainnet. Esta función detecta esa configuración inconsistente al
 * arrancar el módulo y rompe ruidosamente para forzar al dev a corregir antes
 * de que un usuario pierda dinero.
 *
 * La función es pura (recibe config como argumento, no lee env vars). El
 * módulo `addresses.ts` la invoca al cargar con los env vars resueltos.
 */

import { describe, expect, it } from 'vitest';
import { validateAddressConfig } from './addresses';

const MAINNET_USDC = '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc' as const;
const SAIGON_USDC = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77' as const;
const SAIGON_VAULT = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e' as const;
const SAIGON_GAME_RESOLVER = '0x660fc36b4851ed888ab69beeb6c81e3e436a6a8c' as const;

describe('validateAddressConfig', () => {
  describe('happy paths', () => {
    it('VAL-1: mainnet config with mainnet USDC passes', () => {
      const result = validateAddressConfig({
        chainId: 2020,
        usdc: MAINNET_USDC,
        vault: '',
      });
      expect(result.ok).toBe(true);
    });

    it('VAL-2: saigon config with saigon USDC + saigon vault passes', () => {
      const result = validateAddressConfig({
        chainId: 202601,
        usdc: SAIGON_USDC,
        vault: SAIGON_VAULT,
      });
      expect(result.ok).toBe(true);
    });

    it('VAL-3: empty addresses are OK (not yet deployed / mock mode)', () => {
      const result = validateAddressConfig({
        chainId: 202601,
        usdc: '',
        vault: '',
      });
      expect(result.ok).toBe(true);
    });
  });

  describe('cross-chain typo detection (fund-loss prevention)', () => {
    it('VAL-4: mainnet CHAIN_ID with saigon USDC fails fast', () => {
      const result = validateAddressConfig({
        chainId: 2020,
        usdc: SAIGON_USDC,
        vault: '',
      });
      expect(result.ok).toBe(false);
      if (result.ok === true) throw new Error('unreachable');
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toMatch(/USDC.*does not match.*chainId 2020/i);
    });

    it('VAL-5: saigon CHAIN_ID with mainnet USDC fails fast', () => {
      const result = validateAddressConfig({
        chainId: 202601,
        usdc: MAINNET_USDC,
        vault: '',
      });
      expect(result.ok).toBe(false);
      if (result.ok === true) throw new Error('unreachable');
      expect(result.errors[0]).toMatch(/USDC.*does not match.*chainId 202601/i);
    });

    it('VAL-6: saigon CHAIN_ID with saigon USDC but a totally unrelated vault — vault check is non-fatal warning, does not block boot', () => {
      // The SSOT only knows the saigon vault. If a dev configures a custom
      // vault address (e.g., a fork), we don't have ground truth — so we
      // accept it. The test exists to document the policy explicitly.
      const customVault = '0x1234567890123456789012345678901234567890' as const;
      const result = validateAddressConfig({
        chainId: 202601,
        usdc: SAIGON_USDC,
        vault: customVault,
      });
      expect(result.ok).toBe(true);
    });
  });

  describe('shape validation', () => {
    it('VAL-7: malformed USDC (not 0x + 40 hex) fails', () => {
      const result = validateAddressConfig({
        chainId: 2020,
        usdc: '0xZZZ' as `0x${string}`,
        vault: '',
      });
      expect(result.ok).toBe(false);
    });

    it('VAL-8: malformed vault fails', () => {
      const result = validateAddressConfig({
        chainId: 202601,
        usdc: SAIGON_USDC,
        vault: 'not-an-address' as `0x${string}`,
      });
      expect(result.ok).toBe(false);
    });
  });

  describe('unknown chainId', () => {
    it('VAL-9: chainId not in {2020, 202601} fails with explicit error', () => {
      const result = validateAddressConfig({
        chainId: 1, // Ethereum mainnet — wrong network entirely
        usdc: MAINNET_USDC,
        vault: '',
      });
      expect(result.ok).toBe(false);
      if (result.ok === true) throw new Error('unreachable');
      expect(result.errors[0]).toMatch(/unsupported chainId/i);
    });
  });
});

describe('SSOT shape (packages/shared)', () => {
  it('SSOT-1: ADDRESSES.mainnet.vault is undefined or a valid address (not empty string cast)', async () => {
    const { ADDRESSES } = await import('@cryptoduels/shared/src/constants/addresses.js');
    const v = ADDRESSES.mainnet.vault;
    // Either truly undefined (pending deploy) or a real address — never `''`.
    if (v !== undefined) {
      expect(v).toMatch(/^0x[a-fA-F0-9]{40}$/);
    }
    expect(v as unknown).not.toBe('');
  });

  it('SSOT-2: ADDRESSES.mainnet.gameResolver is undefined or a valid address', async () => {
    const { ADDRESSES } = await import('@cryptoduels/shared/src/constants/addresses.js');
    const r = ADDRESSES.mainnet.gameResolver;
    if (r !== undefined) {
      expect(r).toMatch(/^0x[a-fA-F0-9]{40}$/);
    }
    expect(r as unknown).not.toBe('');
  });

  it('SSOT-3: saigon vault and gameResolver are real addresses (already deployed)', async () => {
    const { ADDRESSES } = await import('@cryptoduels/shared/src/constants/addresses.js');
    expect(ADDRESSES.saigon.vault).toMatch(/^0x[a-fA-F0-9]{40}$/);
    expect(ADDRESSES.saigon.gameResolver).toMatch(/^0x[a-fA-F0-9]{40}$/);
  });
});

// Suppress unused warning for SAIGON_GAME_RESOLVER — kept for future tests.
void SAIGON_GAME_RESOLVER;
