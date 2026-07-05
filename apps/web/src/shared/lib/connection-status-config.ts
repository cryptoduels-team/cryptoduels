/** WebSocket connection state UI config — maps state to Spanish labels, color, pulse, ariaLabel. */

export type ConnectionState =
  | 'connecting'
  | 'authenticating'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface ConnectionStatusConfig {
  label: string;
  color: string;
  pulse: boolean;
  ariaLabel: string;
}

export type ConnectionStatusRecord = Record<
  ConnectionState,
  ConnectionStatusConfig
>;

const DEFAULT_CONFIG: ConnectionStatusRecord = Object.freeze({
  connecting: Object.freeze({ label: 'Conectando...', color: 'text-yellow-400', pulse: true, ariaLabel: 'Conectando al servidor' }),
  authenticating: Object.freeze({ label: 'Autenticando...', color: 'text-yellow-400', pulse: true, ariaLabel: 'Autenticando sesión' }),
  connected: Object.freeze({ label: 'Conectado', color: 'text-green-400', pulse: false, ariaLabel: 'Conectado al servidor' }),
  reconnecting: Object.freeze({ label: 'Reconectando...', color: 'text-orange-400', pulse: true, ariaLabel: 'Reconectando al servidor' }),
  disconnected: Object.freeze({ label: 'Desconectado', color: 'text-red-400', pulse: false, ariaLabel: 'Desconectado del servidor' }),
});

export type ConnectionStatusOverrides = Partial<
  Record<ConnectionState, Partial<ConnectionStatusConfig>>
>;

export function createConnectionStatusConfig(
  overrides?: ConnectionStatusOverrides,
): ConnectionStatusRecord {
  if (!overrides) return { ...DEFAULT_CONFIG };
  const result = { ...DEFAULT_CONFIG };
  for (const key of Object.keys(overrides) as ConnectionState[]) {
    result[key] = Object.freeze({ ...result[key], ...overrides[key] });
  }
  return Object.freeze(result);
}
