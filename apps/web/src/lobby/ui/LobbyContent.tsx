'use client';

import dynamic from 'next/dynamic';

import { LobbyTicker } from './LobbyTicker';

/**
 * Client-only boundary.
 *
 * LobbyContent reads the wallet, and those hooks require a provider that does not exist
 * during a server render: in mock mode the wallet is replaced by a fake context,
 * so the server pass throws WagmiProviderNotFoundError and the error boundary
 * swallows the page — HTTP 200 with "Algo salió mal" and no content. Loading the
 * body through this boundary keeps the hooks on the client, where the provider is
 * mounted. The logic lives in LobbyContentInner.
 */
const LobbyContentInner = dynamic(
  () => import('./LobbyContentInner').then((m) => m.LobbyContentBody),
  {
    ssr: false,
  },
);

export function LobbyContent() {
  return (
    <>
      {/* Frame order: nav (64) → ticker (34) → body. The ticker renders only
          when the worker reports real counters (HANDOFF-v2 §6.7). */}
      <LobbyTicker />
      <LobbyContentInner />
    </>
  );
}
