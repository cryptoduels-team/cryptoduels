/** Sileo toast promise config factory for common CryptoDuels operations. */

export type ToastOperation = 'deposit' | 'withdraw' | 'approve' | 'duel-entry';

export interface ToastConfig {
  loading: { title: string; description?: string };
  success: { title: string; description?: string };
  error: { title: string; description?: string };
}

const OPERATION_LABELS: Record<ToastOperation, { noun: string; action: string }> = {
  deposit: { noun: 'Depósito', action: 'depositando' },
  withdraw: { noun: 'Retiro', action: 'retirando' },
  approve: { noun: 'Aprobación', action: 'aprobando' },
  'duel-entry': { noun: 'Duelo', action: 'entrando al duelo' },
} as const;

const GENERIC_CONFIG: ToastConfig = {
  loading: { title: 'Procesando...' },
  success: { title: 'Completado' },
  error: { title: 'Error' },
};

export function createToastPromiseConfig(
  operation: ToastOperation,
  overrides?: Partial<ToastConfig>,
): ToastConfig {
  const labels = OPERATION_LABELS[operation];
  if (!labels) {
    return { ...GENERIC_CONFIG, ...overrides };
  }
  const base: ToastConfig = {
    loading: { title: `${labels.noun} en proceso` },
    success: { title: `${labels.noun} confirmado` },
    error: { title: `${labels.noun} fallido`, description: 'Inténtalo de nuevo.' },
  };
  if (!overrides) return base;
  return {
    loading: { ...base.loading, ...overrides.loading },
    success: { ...base.success, ...overrides.success },
    error: { ...base.error, ...overrides.error },
  };
}
