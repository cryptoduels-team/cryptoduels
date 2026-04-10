'use client';

import { cn } from '@/shared/lib/cn';
import type { WsConnectionState } from '@/ws/hooks/useWebSocket';
import { useWsContext } from '@/ws/WebSocketProvider';

const STATUS_CONFIG: Record<
  WsConnectionState,
  { label: string; textClass: string; dotClass: string }
> = {
  connecting: {
    label: 'Conectando...',
    textClass: 'text-yellow-400',
    dotClass: 'bg-yellow-400 animate-pulse',
  },
  authenticating: {
    label: 'Autenticando...',
    textClass: 'text-yellow-400',
    dotClass: 'bg-yellow-400 animate-pulse',
  },
  connected: { label: 'Conectado', textClass: 'text-green-400', dotClass: 'bg-green-400' },
  reconnecting: {
    label: 'Reconectando...',
    textClass: 'text-orange-400',
    dotClass: 'bg-yellow-400 animate-pulse',
  },
  disconnected: { label: 'Desconectado', textClass: 'text-red-400', dotClass: 'bg-red-400' },
};

/**
 * Inline connection status indicator.
 * Shows the current WS connection state with a colored dot and label.
 */
export function ConnectionStatus() {
  const { state } = useWsContext();
  const { label, textClass, dotClass } = STATUS_CONFIG[state];

  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-xs font-medium', textClass)}
      aria-live="polite"
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', dotClass)} aria-hidden="true" />
      {label}
    </span>
  );
}
