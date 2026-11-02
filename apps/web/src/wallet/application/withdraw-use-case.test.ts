import { describe, expect, it } from 'vitest';
import { preflightGuard } from './withdraw-use-case';

describe('withdraw-use-case', () => {
  // ── preflightGuard ──────────────────────────────────────────────────────

  describe('preflightGuard', () => {
    const base = {
      address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`,
      publicClient: {},
      vaultAddress: '0xVAULT' as `0x${string}`,
    };

    it('returns null when all preconditions are met', () => {
      expect(preflightGuard(base)).toBeNull();
    });

    it('returns error when address is missing', () => {
      const facts = { ...base, address: undefined };
      expect(preflightGuard(facts)).toBe('Billetera no conectada');
    });

    it('returns error when publicClient is missing', () => {
      const facts = { ...base, publicClient: undefined };
      expect(preflightGuard(facts)).toBe(
        'Error de conexión con la red. Recarga la página e intenta de nuevo.',
      );
    });

    it('returns error when VAULT_ADDRESS is missing', () => {
      const facts = { ...base, vaultAddress: undefined };
      expect(preflightGuard(facts)).toBe(
        'Configuración incompleta: dirección Vault no configurada',
      );
    });

    it('checks address before client (short-circuit order)', () => {
      const facts = { ...base, address: undefined, publicClient: undefined };
      expect(preflightGuard(facts)).toBe('Billetera no conectada');
    });
  });
});
