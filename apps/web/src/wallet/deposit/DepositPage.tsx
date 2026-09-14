'use client';

import dynamic from 'next/dynamic';

/**
 * Client-only boundary.
 *
 * DepositPage reads the wallet, and those hooks require a provider that does not exist
 * during a server render: in mock mode the wallet is replaced by a fake context,
 * so the server pass throws WagmiProviderNotFoundError and the error boundary
 * swallows the page — HTTP 200 with "Algo salió mal" and no content. Loading the
 * body through this boundary keeps the hooks on the client, where the provider is
 * mounted. The logic lives in DepositPageInner.
 */
const DepositPageInner = dynamic(
  () => import('./DepositPageInner').then((m) => m.DepositPageInner),
  {
    ssr: false,
  },
);

export function DepositPage() {
  return <DepositPageInner />;
}
