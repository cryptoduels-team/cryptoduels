'use client';

import dynamic from 'next/dynamic';

/**
 * Client-only boundary.
 *
 * WalletOverview reads the wallet, and those hooks require a provider that does not exist
 * during a server render: in mock mode the wallet is replaced by a fake context,
 * so the server pass throws WagmiProviderNotFoundError and the error boundary
 * swallows the page — HTTP 200 with "Algo salió mal" and no content. Loading the
 * body through this boundary keeps the hooks on the client, where the provider is
 * mounted. The logic lives in WalletOverviewInner.
 */
const WalletOverviewInner = dynamic(
  () => import('./WalletOverviewInner').then((m) => m.WalletOverviewInner),
  {
    ssr: false,
  },
);

export function WalletOverview() {
  return <WalletOverviewInner />;
}
