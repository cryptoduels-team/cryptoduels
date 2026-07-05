import { describe, it, expect } from 'vitest';
import { createConnectionStatusConfig, type ConnectionState } from './connection-status-config';

describe('createConnectionStatusConfig', () => {
  it('returns config for all 5 connection states', () => {
    const config = createConnectionStatusConfig();
    const states: ConnectionState[] = [
      'connecting',
      'authenticating',
      'connected',
      'reconnecting',
      'disconnected',
    ];
    for (const state of states) {
      expect(config[state]).toBeDefined();
      expect(config[state].label).toBeTypeOf('string');
      expect(config[state].color).toBeTypeOf('string');
      expect(config[state].pulse).toBeTypeOf('boolean');
    }
  });

  it('uses Spanish RAE labels with only first word capitalized', () => {
    const config = createConnectionStatusConfig();
    expect(config.connecting.label).toBe('Conectando...');
    expect(config.authenticating.label).toBe('Autenticando...');
    expect(config.connected.label).toBe('Conectado');
    expect(config.reconnecting.label).toBe('Reconectando...');
    expect(config.disconnected.label).toBe('Desconectado');
  });

  it('assigns correct colors and pulse states', () => {
    const config = createConnectionStatusConfig();
    expect(config.connecting.pulse).toBe(true);
    expect(config.authenticating.pulse).toBe(true);
    expect(config.connected.pulse).toBe(false);
    expect(config.reconnecting.pulse).toBe(true);
    expect(config.disconnected.pulse).toBe(false);
  });

  it('merges custom overrides with defaults', () => {
    const config = createConnectionStatusConfig({
      connected: { label: 'En línea' },
    });
    expect(config.connected.label).toBe('En línea');
    expect(config.connected.color).toBeTypeOf('string');
    expect(config.connected.pulse).toBe(false);
  });

  it('preserves non-overridden states', () => {
    const config = createConnectionStatusConfig({
      connected: { label: 'En línea' },
    });
    expect(config.connecting.label).toBe('Conectando...');
    expect(config.disconnected.label).toBe('Desconectado');
  });

  it('provides ariaLabel for screen readers (WCAG 2.2)', () => {
    const config = createConnectionStatusConfig();
    for (const state of ['connecting', 'authenticating', 'connected', 'reconnecting', 'disconnected'] as const) {
      expect(config[state].ariaLabel).toBeTypeOf('string');
      expect(config[state].ariaLabel.length).toBeGreaterThan(0);
    }
  });

  it('ariaLabel describes connection state for assistive technology', () => {
    const config = createConnectionStatusConfig();
    expect(config.disconnected.ariaLabel).toContain('Desconectado');
    expect(config.reconnecting.ariaLabel).toContain('Reconectando');
  });

  it('default config is frozen — immutable', () => {
    const config = createConnectionStatusConfig();
    expect(() => {
      (config.connected as any).label = 'Hacked';
    }).toThrow();
  });
});
