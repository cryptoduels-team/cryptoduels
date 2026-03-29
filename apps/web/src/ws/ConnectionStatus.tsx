'use client';

import { useWsContext } from '@/ws/WebSocketProvider';
import type { WsConnectionState } from '@/ws/hooks/useWebSocket';

const STATUS_CONFIG: Record<WsConnectionState, { label: string; className: string }> = {
  connecting: { label: 'Conectando...', className: 'text-yellow-400' },
  authenticating: { label: 'Autenticando...', className: 'text-yellow-400' },
  connected: { label: 'Conectado', className: 'text-green-400' },
  reconnecting: { label: 'Reconectando...', className: 'text-orange-400' },
  disconnected: { label: 'Desconectado', className: 'text-red-400' },
};

/**
 * Inline connection status indicator.
 * Shows the current WS connection state with a colored dot and label.
 */
export function ConnectionStatus() {
  const { state } = useWsContext();
  const { label, className } = STATUS_CONFIG[state];

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${className}`}
      aria-live="polite"
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${state === 'connected' ? 'bg-green-400' : state === 'disconnected' ? 'bg-red-400' : 'bg-yellow-400 animate-pulse'}`}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}
