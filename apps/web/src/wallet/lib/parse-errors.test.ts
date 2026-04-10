import { describe, expect, it } from 'vitest';
import { parseWithdrawError, parseWriteError } from './parse-errors';

describe('parseWriteError', () => {
  it('PE.1: returns cancellation message on User rejected', () => {
    const err = new Error('User rejected the request');
    expect(parseWriteError(err)).toBe('Transacción cancelada por el usuario');
  });

  it('PE.2: extracts revert reason when present', () => {
    const err = new Error('Transaction reverted\nreason: ERC20: transfer amount exceeds balance\n');
    expect(parseWriteError(err)).toBe('Contrato rechazó: ERC20: transfer amount exceeds balance');
  });

  it('PE.3: returns generic revert message when no reason match', () => {
    const err = new Error('execution reverted');
    expect(parseWriteError(err)).toBe('Transacción revertida');
  });

  it('PE.4: returns vault balance message on InsufficientBalance', () => {
    const err = new Error('InsufficientBalance()');
    expect(parseWriteError(err)).toBe('Saldo USDC insuficiente en el vault');
  });

  it('PE.5: returns active duel message on PlayerInDuel', () => {
    const err = new Error('PlayerInDuel()');
    expect(parseWriteError(err)).toBe('Ya tienes un duelo activo');
  });

  it('PE.6: returns gas message on insufficient funds', () => {
    const err = new Error('insufficient funds for gas');
    expect(parseWriteError(err)).toBe('RON insuficiente para gas');
  });

  it('PE.7: returns unknown error for non-Error inputs', () => {
    expect(parseWriteError('some string')).toBe('Error desconocido. Intenta nuevamente.');
    expect(parseWriteError(null)).toBe('Error desconocido. Intenta nuevamente.');
  });
});

describe('parseWithdrawError', () => {
  it('PE.1: returns cancellation message on user rejected', () => {
    const err = new Error('user rejected the request');
    expect(parseWithdrawError(err)).toBe('Transacción cancelada por el usuario');
  });

  it('PE.3: returns contract revert message on reverted', () => {
    const err = new Error('execution reverted');
    expect(parseWithdrawError(err)).toBe('Transacción revertida por el contrato');
  });

  it('PE.4: returns vault balance message on InsufficientBalance', () => {
    const err = new Error('InsufficientBalance()');
    expect(parseWithdrawError(err)).toBe('Saldo insuficiente en el vault');
  });

  it('PE.6: returns gas message on insufficient funds', () => {
    const err = new Error('insufficient funds for gas');
    expect(parseWithdrawError(err)).toBe('RON insuficiente para gas');
  });

  it('PE.7: returns unknown error for non-Error inputs', () => {
    expect(parseWithdrawError(null)).toBe('Error desconocido. Intenta nuevamente.');
    expect(parseWithdrawError(undefined)).toBe('Error desconocido. Intenta nuevamente.');
  });
});
