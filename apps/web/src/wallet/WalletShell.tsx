'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { WalletErrorBoundary } from '@/wallet/error';

/**
 * MockWalletShellInner — loaded only when NEXT_PUBLIC_MOCK_MODE=true.
 *
 * Uses next/dynamic so that MockWalletProvider (which calls assertMockMode at
 * module scope) is never imported in production builds. Without this, the
 * static import triggers the security guard and crashes the root layout on
 * Vercel where NEXT_PUBLIC_MOCK_MODE is unset.
 */
const MockWalletShellInner = dynamic(
  () => import('@/wallet/context/MockWalletShellInner').then((m) => m.MockWalletShellInner),
  { ssr: true },
);

/**
 * Web3ShellInner — loaded when NOT in mock mode.
 *
 * Uses next/dynamic to code-split the entire Wagmi + Tanto Widget bundle.
 * In mock mode this module is never downloaded.
 */
const Web3ShellInner = dynamic(
  () => import('@/wallet/providers/Web3Provider').then((m) => m.Web3Provider),
  { ssr: false },
);

/**
 * WalletShell — root wallet provider wrapper.
 *
 * In mock mode: renders MockWalletProvider + ConnectWalletModal.
 * In real mode: renders Web3Provider (Wagmi + TantoProvider).
 *
 * Both branches are code-split via next/dynamic so the unused path
 * is never downloaded in client bundles.
 */
export function WalletShell({ children }: { children: ReactNode }) {
  if (IS_MOCK_MODE) {
    return <MockWalletShellInner>{children}</MockWalletShellInner>;
  }

  // A wallet-provider crash (config build, connector init) must not take the
  // whole route tree down — the fund routes promised this boundary (R2-M2). The
  // optional Saigon fallback env no longer throws: it fails soft (JD-W-1806).
  return (
    <WalletErrorBoundary>
      <Web3ShellInner>{children}</Web3ShellInner>
    </WalletErrorBoundary>
  );
}
