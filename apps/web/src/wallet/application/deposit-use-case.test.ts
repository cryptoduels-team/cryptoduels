import { describe, expect, it } from 'vitest';
import { computeNextDepositStep, preflightGuard } from './deposit-use-case';

describe('deposit-use-case', () => {
  // ── preflightGuard ──────────────────────────────────────────────────────

  describe('preflightGuard', () => {
    const base = {
      address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`,
      publicClient: {},
      usdcAddress: '0xUSDC' as `0x${string}`,
      vaultAddress: '0xVAULT' as `0x${string}`,
      usdcBalance: 10_000_000n,
      amount: 5_000_000n,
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

    it('returns error when USDC_ADDRESS is missing', () => {
      const facts = { ...base, usdcAddress: undefined };
      expect(preflightGuard(facts)).toBe(
        'Configuración incompleta: dirección de contrato no configurada',
      );
    });

    it('returns error when VAULT_ADDRESS is missing', () => {
      const facts = { ...base, vaultAddress: undefined };
      expect(preflightGuard(facts)).toBe(
        'Configuración incompleta: dirección de contrato no configurada',
      );
    });

    it('returns error when USDC balance is insufficient', () => {
      const facts = { ...base, amount: 20_000_000n };
      expect(preflightGuard(facts)).toBe('Saldo USDC insuficiente');
    });

    it('passes when USDC balance is exactly equal to amount', () => {
      const facts = { ...base, amount: 10_000_000n };
      expect(preflightGuard(facts)).toBeNull();
    });

    it('passes when USDC balance is undefined (no pre-check)', () => {
      const facts = { ...base, usdcBalance: undefined, amount: 20_000_000n };
      expect(preflightGuard(facts)).toBeNull();
    });

    it('checks address before balance (short-circuit)', () => {
      const facts = { ...base, address: undefined, usdcBalance: 0n, amount: 5_000_000n };
      expect(preflightGuard(facts)).toBe('Billetera no conectada');
    });
  });

  // ── computeNextDepositStep ──────────────────────────────────────────────

  describe('computeNextDepositStep', () => {
    const amount = 5_000_000n;

    it('returns approve when allowance is undefined', () => {
      expect(computeNextDepositStep(undefined, amount)).toBe('approve');
    });

    it('returns approve when allowance is 0', () => {
      expect(computeNextDepositStep(0n, amount)).toBe('approve');
    });

    it('returns approve when allowance < amount', () => {
      expect(computeNextDepositStep(4_999_999n, amount)).toBe('approve');
    });

    it('returns deposit when allowance === amount', () => {
      expect(computeNextDepositStep(amount, amount)).toBe('deposit');
    });

    it('returns deposit when allowance > amount', () => {
      expect(computeNextDepositStep(10_000_000n, amount)).toBe('deposit');
    });
  });
});
