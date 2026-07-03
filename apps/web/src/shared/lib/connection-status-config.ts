/** WebSocket connection state UI config — maps state to Spanish labels, color, pulse. */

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
}

export type ConnectionStatusRecord = Record<
  ConnectionState,
  ConnectionStatusConfig
>;

const DEFAULT_CONFIG: ConnectionStatusRecord = {
  connecting: { label: 'Conectando...', color: 'text-yellow-400', pulse: true },
  authenticating: { label: 'Autenticando...', color: 'text-yellow-400', pulse: true },
  connected: { label: 'Conectado', color: 'text-green-400', pulse: false },
  reconnecting: { label: 'Reconectando...', color: 'text-orange-400', pulse: true },
  disconnected: { label: 'Desconectado', color: 'text-red-400', pulse: false },
};

export function createConnectionStatusConfig(
  overrides?: Partial<ConnectionStatusRecord>,
): ConnectionStatusRecord {
  if (!overrides) return { ...DEFAULT_CONFIG };
  const result = { ...DEFAULT_CONFIG };
  for (const key of Object.keys(overrides) as ConnectionState[]) {
    result[key] = { ...result[key], ...overrides[key] };
  }
  return result;
}
