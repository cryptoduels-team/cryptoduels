import { describe, expect, it } from 'vitest';
import {
  createToastPromiseConfig,
  type ToastAction,
  type ToastOperation,
} from './toast-promise-config';

describe('createToastPromiseConfig', () => {
  it('returns config with loading, success, and error keys', () => {
    const config = createToastPromiseConfig('deposit');
    expect(config.loading).toEqual(expect.objectContaining({ title: expect.any(String) }));
    expect(config.success).toEqual(expect.objectContaining({ title: expect.any(String) }));
    expect(config.error).toEqual(expect.objectContaining({ title: expect.any(String) }));
  });

  it('uses Spanish labels for deposit operation', () => {
    const config = createToastPromiseConfig('deposit');
    expect(config.loading.title).toContain('Depósito');
    expect(config.success.title).toContain('Depósito');
    expect(config.error.title).toContain('Depósito');
  });

  it('uses Spanish labels for withdraw operation', () => {
    const config = createToastPromiseConfig('withdraw');
    expect(config.loading.title).toContain('Retiro');
    expect(config.success.title).toContain('Retiro');
    expect(config.error.title).toContain('Retiro');
  });

  it('uses Spanish labels for approve operation', () => {
    const config = createToastPromiseConfig('approve');
    expect(config.loading.title).toContain('Aprobación');
    expect(config.success.title).toContain('Aprobación');
    expect(config.error.title).toContain('Aprobación');
  });

  it('uses Spanish labels for duel-entry operation', () => {
    const config = createToastPromiseConfig('duel-entry');
    expect(config.loading.title).toContain('Duelo');
    expect(config.success.title).toContain('Duelo');
  });

  it('falls back to generic labels for unknown operation', () => {
    const config = createToastPromiseConfig('custom-op' as ToastOperation);
    expect(config.loading.title).toBe('Procesando...');
    expect(config.success.title).toBe('Completado');
    expect(config.error.title).toBe('Error');
  });

  it('merges custom overrides', () => {
    const config = createToastPromiseConfig('deposit', {
      loading: { title: 'Custom loading' },
    });
    expect(config.loading.title).toBe('Custom loading');
    expect(config.success.title).toContain('Depósito');
  });

  it('duel-entry error title contains Duelo', () => {
    const config = createToastPromiseConfig('duel-entry');
    expect(config.error.title).toContain('Duelo');
  });

  it('matchmaking operation uses Spanish labels', () => {
    const config = createToastPromiseConfig('matchmaking');
    expect(config.loading.title).toContain('Buscando');
    expect(config.success.title).toContain('oponente');
  });

  it('merges description overrides without losing base title', () => {
    const config = createToastPromiseConfig('deposit', {
      error: { description: 'Saldo insuficiente.' },
    });
    expect(config.error.title).toContain('Depósito');
    expect(config.error.description).toBe('Saldo insuficiente.');
  });

  it('supports action button config', () => {
    const action: ToastAction = {
      label: 'Reintentar',
      onClick: () => {},
    };
    const config = createToastPromiseConfig('deposit', { action });
    expect(config.action).toEqual(
      expect.objectContaining({ label: 'Reintentar', onClick: expect.any(Function) }),
    );
  });

  it('action is undefined when not provided', () => {
    const config = createToastPromiseConfig('deposit');
    expect(config.action).toBeUndefined();
  });

  it('error override can provide custom message per call', () => {
    const config = createToastPromiseConfig('withdraw', {
      error: { title: 'Retiro fallido', description: 'Fondo insuficiente en la cuenta.' },
    });
    expect(config.error.title).toBe('Retiro fallido');
    expect(config.error.description).toBe('Fondo insuficiente en la cuenta.');
  });

  it('loading description override works', () => {
    const config = createToastPromiseConfig('deposit', {
      loading: { title: 'Depositando USDC...', description: 'Espera un momento.' },
    });
    expect(config.loading.title).toBe('Depositando USDC...');
    expect(config.loading.description).toBe('Espera un momento.');
  });
});
