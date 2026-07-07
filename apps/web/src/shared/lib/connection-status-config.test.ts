import { describe, it, expect } from 'vitest';
import {
  createConnectionStatusConfig,
  formatReconnectLabel,
  type ConnectionState,
  type ConnectionStatusVariant,
} from './connection-status-config';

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
      expect(config[state].ariaLabel).toBeTypeOf('string');
      expect(config[state].variant).toBeTypeOf('string');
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

  it('assigns correct variants per state', () => {
    const config = createConnectionStatusConfig();
    expect(config.connecting.variant).toBe('neutral');
    expect(config.authenticating.variant).toBe('neutral');
    expect(config.connected.variant).toBe('success');
    expect(config.reconnecting.variant).toBe('warning');
    expect(config.disconnected.variant).toBe('danger');
  });

  it('merges custom overrides with defaults', () => {
    const config = createConnectionStatusConfig({
      connected: { label: 'En línea' },
    });
    expect(config.connected.label).toBe('En línea');
    expect(config.connected.color).toBeTypeOf('string');
    expect(config.connected.variant).toBe('success');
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
    for (const state of [
      'connecting',
      'authenticating',
      'connected',
      'reconnecting',
      'disconnected',
    ] as const) {
      expect(config[state].ariaLabel).toBeTypeOf('string');
      expect(config[state].ariaLabel.length).toBeGreaterThan(0);
    }
  });

  it('default config is frozen — immutable', () => {
    const config = createConnectionStatusConfig();
    expect(() => {
      (config.connected as any).label = 'Hacked';
    }).toThrow();
  });
});

describe('formatReconnectLabel', () => {
  it('adds attempt number when attempt > 0', () => {
    expect(formatReconnectLabel(1)).toBe('Reconectando... (intento 1)');
    expect(formatReconnectLabel(2)).toBe('Reconectando... (intento 2)');
    expect(formatReconnectLabel(5)).toBe('Reconectando... (intento 5)');
  });

  it('returns base label when attempt is 0', () => {
    expect(formatReconnectLabel(0)).toBe('Reconectando...');
  });

  it('uses custom base label', () => {
    expect(formatReconnectLabel(1, 'Volviendo...')).toBe(
      'Volviendo... (intento 1)',
    );
  });
});
