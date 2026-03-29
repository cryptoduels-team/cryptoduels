'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { IS_MOCK_MODE } from '@/shared/lib/env';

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
 * WalletShell — root wallet provider wrapper.
 *
 * In mock mode: renders MockWalletProvider + ConnectWalletModal.
 * In production (no mock): passthrough — children render unwrapped.
 * When the real Tanto/Wagmi provider is added, it will replace the
 * passthrough branch.
 */
export function WalletShell({ children }: { children: ReactNode }) {
  if (!IS_MOCK_MODE) {
    // Production: passthrough until Tanto/Wagmi provider is integrated
    return <>{children}</>;
  }

  return <MockWalletShellInner>{children}</MockWalletShellInner>;
}
