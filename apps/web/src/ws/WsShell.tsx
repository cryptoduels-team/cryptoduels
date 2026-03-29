'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { IS_MOCK_MODE } from '@/shared/lib/env';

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
 * WsShell — conditionally wraps children with WebSocketProvider.
 *
 * Only active when:
 * 1. NOT in mock mode
 * 2. NEXT_PUBLIC_WS_URL is configured
 *
 * In mock mode: passthrough (children render unwrapped).
 */
export function WsShell({ children }: { children: ReactNode }) {
  const wsUrl = process.env.NEXT_PUBLIC_WS_URL ?? '';

  if (IS_MOCK_MODE || !wsUrl) {
    return <>{children}</>;
  }

  return <WebSocketProviderInner>{children}</WebSocketProviderInner>;
}
