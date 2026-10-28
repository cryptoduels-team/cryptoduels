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

/**
 * LobbyContent — the three-band composition from frame 01:
 *   1. Nav (64px) — StickyFloatingNav handles the 64px nav bar
 *   2. Ticker (34px) — LobbyTicker renders only when real counters exist
 *   3. Body — LobbyContentInner
 */
export function LobbyContent() {
  return (
    <>
      {/* Nav is handled by StickyFloatingNav in AppShell (64px, padding [0,64]) */}
      {/* Ticker — 34px, renders only when real counters exist (HANDOFF-v2 §6.7) */}
      <LobbyTicker />
      {/* Body — full lobby content */}
      <LobbyContentInner />
    </>
  );
}
