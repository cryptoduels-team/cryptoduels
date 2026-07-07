/** Sileo toast promise config factory for common CryptoDuels operations. */

export type ToastOperation =
  | 'deposit'
  | 'withdraw'
  | 'approve'
  | 'duel-entry'
  | 'matchmaking';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastConfig {
  loading: { title: string; description?: string };
  success: { title: string; description?: string };
  error: { title: string; description?: string };
  action?: ToastAction;
}

export type ToastConfigOverrides = {
  loading?: Partial<ToastConfig['loading']>;
  success?: Partial<ToastConfig['success']>;
  error?: Partial<ToastConfig['error']>;
  action?: ToastAction;
};

const OPERATION_LABELS: Record<
  ToastOperation,
  { noun: string; action: string }
> = Object.freeze({
  deposit: { noun: 'Depósito', action: 'depositando' },
  withdraw: { noun: 'Retiro', action: 'retirando' },
  approve: { noun: 'Aprobación', action: 'aprobando' },
  'duel-entry': { noun: 'Duelo', action: 'entrando al duelo' },
  matchmaking: { noun: 'Buscando oponente', action: 'buscando' },
});

const GENERIC_CONFIG: ToastConfig = Object.freeze({
  loading: { title: 'Procesando...' },
  success: { title: 'Completado' },
  error: { title: 'Error' },
});

function mergeConfig(
  base: ToastConfig,
  overrides: ToastConfigOverrides,
): ToastConfig {
  return {
    loading: {
      title: overrides.loading?.title ?? base.loading.title,
      description:
        overrides.loading?.description ?? base.loading.description,
    },
    success: {
      title: overrides.success?.title ?? base.success.title,
      description:
        overrides.success?.description ?? base.success.description,
    },
    error: {
      title: overrides.error?.title ?? base.error.title,
      description:
        overrides.error?.description ?? base.error.description,
    },
    action: overrides.action ?? base.action,
  };
}

export function createToastPromiseConfig(
  operation: ToastOperation,
  overrides?: ToastConfigOverrides,
): ToastConfig {
  const labels = OPERATION_LABELS[operation];
  if (!labels) {
    if (!overrides) return { ...GENERIC_CONFIG };
    return mergeConfig(GENERIC_CONFIG, overrides);
  }
  const base: ToastConfig = {
    loading: { title: `${labels.noun} en proceso` },
    success: { title: `${labels.noun} confirmado` },
    error: { title: `${labels.noun} fallido`, description: 'Inténtalo de nuevo.' },
    action: overrides?.action,
  };
  if (!overrides) return { ...base };
  return mergeConfig(base, overrides);
}
