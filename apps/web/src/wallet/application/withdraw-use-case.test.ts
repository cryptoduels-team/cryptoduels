import { describe, expect, it } from 'vitest';
import { preflightGuard } from './withdraw-use-case';

/** The error a rejected preflight carries, or null when it passed. */
function error(result: { ok: true } | { ok: false; error: string }): string | null {
  return result.ok ? null : result.error;
}

const base = {
  address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`,
  publicClient: {},
  vaultAddress: '0x00000000000000000000000000000000000000bb' as `0x${string}`,
};

describe('preflightGuard (withdraw)', () => {
  it('WD-P1 — passes when every precondition holds, and hands back what it proved', () => {
    const result = preflightGuard(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.address).toBe(base.address);
    expect(result.vaultAddress).toBe(base.vaultAddress);
    expect(result.publicClient).toBe(base.publicClient);
  });

  it('WD-P2 — stops when the wallet is not connected', () => {
    expect(error(preflightGuard({ ...base, address: undefined }))).toBe('Billetera no conectada');
  });

  it('WD-P3 — stops when there is no RPC client', () => {
    expect(error(preflightGuard({ ...base, publicClient: undefined }))).toBe(
      'Error de conexión con la red. Recarga la página e intenta de nuevo.',
    );
  });

  it('WD-P4 — stops when the vault address is missing', () => {
    expect(error(preflightGuard({ ...base, vaultAddress: undefined }))).toBe(
      'Configuración incompleta: dirección del Vault no configurada',
    );
  });

  it('WD-P5 — reports the wallet before the client, because it comes first', () => {
    expect(error(preflightGuard({ ...base, address: undefined, publicClient: undefined }))).toBe(
      'Billetera no conectada',
    );
  });
});
