'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { MockWebSocketProvider } from '@/ws/MockWebSocketProvider';

/**
 * WebSocketProvider — loaded only when NOT in mock mode and WS URL is configured.
 *
 * Code-split to avoid loading the WS hook + siwe in mock/dev builds.
 */
const WebSocketProviderInner = dynamic(
  () => import('@/ws/WebSocketProvider').then((m) => m.WebSocketProvider),
  { ssr: false },
);

/**
 * WsShell — conditionally wraps children with the WebSocket context.
 *
 * - Mock mode: MockWebSocketProvider supplies the context with inert defaults.
 *   Duel pages call useWsContext at render time, and a bare passthrough made
 *   SSR throw (`useWsContext must be used inside WebSocketProvider`), turning
 *   every duel route into a 500 page.
 * - No WS URL: passthrough, children render unwrapped.
 * - Otherwise: the real provider (client-only, code-split).
 */
export function WsShell({ children }: { children: ReactNode }) {
  const wsUrl = process.env.NEXT_PUBLIC_WS_URL ?? '';

  if (IS_MOCK_MODE) {
    return <MockWebSocketProvider>{children}</MockWebSocketProvider>;
  }

  if (!wsUrl) {
    return <>{children}</>;
  }

  return <WebSocketProviderInner>{children}</WebSocketProviderInner>;
}
