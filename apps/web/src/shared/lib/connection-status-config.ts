/** WebSocket connection state UI config — maps state to Spanish labels, color, pulse, variant. */

export type ConnectionState =
  | 'connecting'
  | 'authenticating'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export type ConnectionStatusVariant = 'success' | 'warning' | 'danger' | 'neutral';

export interface ConnectionStatusConfig {
  label: string;
  color: string;
  pulse: boolean;
  ariaLabel: string;
  variant: ConnectionStatusVariant;
}

export type ConnectionStatusRecord = Record<
  ConnectionState,
  ConnectionStatusConfig
>;

const VARIANT_MAP: Record<ConnectionState, ConnectionStatusVariant> = {
  connecting: 'neutral',
  authenticating: 'neutral',
  connected: 'success',
  reconnecting: 'warning',
  disconnected: 'danger',
} as const;

const DEFAULT_CONFIG: ConnectionStatusRecord = Object.freeze({
  connecting: Object.freeze({
    label: 'Conectando...',
    color: 'text-yellow-400',
    pulse: true,
    ariaLabel: 'Conectando al servidor',
    variant: 'neutral',
  }),
  authenticating: Object.freeze({
    label: 'Autenticando...',
    color: 'text-yellow-400',
    pulse: true,
    ariaLabel: 'Autenticando sesión',
    variant: 'neutral',
  }),
  connected: Object.freeze({
    label: 'Conectado',
    color: 'text-green-400',
    pulse: false,
    ariaLabel: 'Conectado al servidor',
    variant: 'success',
  }),
  reconnecting: Object.freeze({
    label: 'Reconectando...',
    color: 'text-orange-400',
    pulse: true,
    ariaLabel: 'Reconectando al servidor',
    variant: 'warning',
  }),
  disconnected: Object.freeze({
    label: 'Desconectado',
    color: 'text-red-400',
    pulse: false,
    ariaLabel: 'Desconectado del servidor',
    variant: 'danger',
  }),
});

export function createConnectionStatusConfig(
  overrides?: Partial<
    Record<ConnectionState, Partial<ConnectionStatusConfig>>
  >,
): ConnectionStatusRecord {
  if (!overrides) return { ...DEFAULT_CONFIG };
  const result = { ...DEFAULT_CONFIG };
  for (const key of Object.keys(overrides) as ConnectionState[]) {
    result[key] = Object.freeze({ ...result[key], ...overrides[key] });
  }
  return Object.freeze(result);
}

/** Format a reconnecting label with attempt count. */
export function formatReconnectLabel(
  attempt: number,
  baseLabel: string = 'Reconectando...',
): string {
  return attempt > 0
    ? `${baseLabel} (intento ${attempt})`
    : baseLabel;
}
