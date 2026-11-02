import { describe, expect, it } from 'vitest';
import { computeNextDepositStep, preflightGuard } from './deposit-use-case';

/** The error a rejected preflight carries, or null when it passed. */
function error(result: { ok: true } | { ok: false; error: string }): string | null {
  return result.ok ? null : result.error;
}

const base = {
  address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`,
  publicClient: {},
  usdcAddress: '0x00000000000000000000000000000000000000aa' as `0x${string}`,
  vaultAddress: '0x00000000000000000000000000000000000000bb' as `0x${string}`,
  usdcBalance: 10_000_000n,
  amount: 5_000_000n,
};

describe('preflightGuard (deposit)', () => {
  it('DP-P1 — passes when every precondition holds, and hands back what it proved', () => {
    const result = preflightGuard(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.address).toBe(base.address);
    expect(result.vaultAddress).toBe(base.vaultAddress);
    expect(result.usdcAddress).toBe(base.usdcAddress);
  });

  it('DP-P2 — stops when the wallet is not connected', () => {
    expect(error(preflightGuard({ ...base, address: undefined }))).toBe('Billetera no conectada');
  });

  it('DP-P3 — stops when there is no RPC client', () => {
    expect(error(preflightGuard({ ...base, publicClient: undefined }))).toBe(
      'Error de conexión con la red. Recarga la página e intenta de nuevo.',
    );
  });

  it('DP-P4 — stops when the USDC address is missing, and says so', () => {
    expect(error(preflightGuard({ ...base, usdcAddress: undefined }))).toBe(
      'Configuración incompleta: dirección del USDC no configurada',
    );
  });

  it('DP-P5 — stops when the vault address is missing, naming the vault', () => {
    expect(error(preflightGuard({ ...base, vaultAddress: undefined }))).toBe(
      'Configuración incompleta: dirección del Vault no configurada',
    );
  });

  it('DP-P6 — stops when the balance does not cover the amount', () => {
    expect(error(preflightGuard({ ...base, amount: 20_000_000n }))).toBe('Saldo USDC insuficiente');
  });

  it('DP-P7 — passes when the balance is exactly the amount', () => {
    expect(error(preflightGuard({ ...base, amount: 10_000_000n }))).toBeNull();
  });

  it('DP-P8 — passes when the balance is unknown: the chain is the authority', () => {
    expect(
      error(preflightGuard({ ...base, usdcBalance: undefined, amount: 20_000_000n })),
    ).toBeNull();
  });

  it('DP-P9 — reports the wallet before the balance, because it comes first', () => {
    expect(error(preflightGuard({ ...base, address: undefined, usdcBalance: 0n }))).toBe(
      'Billetera no conectada',
    );
  });
});

describe('computeNextDepositStep', () => {
  const amount = 5_000_000n;

  it('DP-S1 — an unknown allowance always needs an approval', () => {
    expect(computeNextDepositStep(undefined, amount)).toBe('approve');
  });

  it('DP-S2 — a zero allowance needs an approval', () => {
    expect(computeNextDepositStep(0n, amount)).toBe('approve');
  });

  it('DP-S3 — one unit short still needs an approval', () => {
    expect(computeNextDepositStep(4_999_999n, amount)).toBe('approve');
  });

  it('DP-S4 — an exact allowance is enough', () => {
    expect(computeNextDepositStep(amount, amount)).toBe('deposit');
  });

  it('DP-S5 — a larger allowance is enough', () => {
    expect(computeNextDepositStep(10_000_000n, amount)).toBe('deposit');
  });
});
