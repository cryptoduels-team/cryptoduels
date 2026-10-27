/**
 * MockWalletShellInner tests — composition root that wraps children in
 * MockWalletProvider and mounts a ConnectWalletModal driven by the context.
 *
 * Coverage targets:
 *  - assertMockMode invoked at module load (production-leak guard regression).
 *  - Renders children inside MockWalletProvider (context is available).
 *  - ConnectWalletModal is mounted but closed initially (open=false → returns null).
 *  - openConnectModal flips the modal visible.
 *  - Modal onOpenChange(false) calls closeConnectModal.
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { mock } from '@wagmi/connectors';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createConfig, http, WagmiProvider } from 'wagmi';
import { hardhat } from 'wagmi/chains';
import { makeQueryClient } from '@/shared/lib/query-client';

const testQueryClient = makeQueryClient({
  defaultOptions: { queries: { retry: false } },
});

const testWagmiConfig = createConfig({
  chains: [hardhat],
  transports: { [hardhat.id]: http() },
  ssr: true,
  connectors: [mock({ accounts: ['0x0000000000000000000000000000000000000000'] })],
});

// === vi.hoisted + vi.mock: captured props BEFORE vi.mock, vi.mock BEFORE import ===

// NOTE (anti-slop cleanup): `@shared/lib/env` is not mocked here any more, so no
// assertMockMode spy is captured — only the modal props the vi.mock below needs.
const { capturedModalProps } = vi.hoisted(() => ({
  capturedModalProps: { onOpenChange: null as ((open: boolean) => void) | null },
}));

vi.mock('@/wallet/connect/ConnectWalletModal', () => ({
  ConnectWalletModal: ({
    open,
    onOpenChange,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onConnect: () => Promise<void>;
    isConnecting: boolean;
  }) => {
    capturedModalProps.onOpenChange = onOpenChange;
    return open ? <div data-testid="mock-modal">Modal abierto</div> : null;
  },
}));

// Now import — vi.mock is active for ConnectWalletModal; the env guard runs for real.
import { useWallet } from '@/wallet/context/MockWalletProvider';
import { MockWalletShellInner } from '@/wallet/context/MockWalletShellInner';

// Wrapper: MockWalletShellInner internally provides WagmiProvider + MockWalletProvider,
// so we only need QueryClient for wagmi internals.
function testWrapper({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={testWagmiConfig}>
      <QueryClientProvider client={testQueryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}

describe('MockWalletShellInner — production-leak guard regression', () => {
  it('MWSI.1 — importing outside mock mode throws the SECURITY guard', async () => {
    // The guard keeps fake wallet state out of production. Proving a spy was
    // called only proved the call existed; this proves the import fails.
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
    vi.resetModules();

    // The message that matters is the refusal itself: outside mock mode the module
    // graph cannot load fake state. Which fixture in the chain fires first is an
    // implementation detail of the import order.
    await expect(import('@/wallet/context/MockWalletShellInner')).rejects.toThrow(
      /\[SECURITY\] Mock code executed outside mock mode: \S+/,
    );

    vi.unstubAllEnvs();
    vi.resetModules();
  });
});

describe('MockWalletShellInner — composition', () => {
  it('MWSI.2 — renders children inside the MockWalletProvider context', () => {
    function Probe() {
      const ctx = useWallet();
      return <span data-testid="probe">{ctx.isConnected ? 'yes' : 'no'}</span>;
    }
    render(
      <MockWalletShellInner>
        <Probe />
      </MockWalletShellInner>,
      { wrapper: testWrapper },
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('no');
  });

  it('MWSI.3 — ConnectWalletModal mounted but closed initially (open=false → mocked modal NOT rendered)', () => {
    render(
      <MockWalletShellInner>
        <span>app</span>
      </MockWalletShellInner>,
      { wrapper: testWrapper },
    );
    expect(screen.queryByTestId('mock-modal')).not.toBeInTheDocument();
  });

  it('MWSI.4 — openConnectModal() flips the modal visible (mocked modal appears)', () => {
    function ProbeWithOpener() {
      const ctx = useWallet();
      return (
        <button type="button" onClick={ctx.openConnectModal}>
          open
        </button>
      );
    }
    render(
      <MockWalletShellInner>
        <ProbeWithOpener />
      </MockWalletShellInner>,
      { wrapper: testWrapper },
    );

    act(() => {
      screen.getByRole('button', { name: 'open' }).click();
    });

    expect(screen.getByTestId('mock-modal')).toBeInTheDocument();
  });

  it('MWSI.5 — modal onOpenChange(false): closes the modal (closeConnectModal path)', () => {
    function ProbeWithOpener() {
      const ctx = useWallet();
      return (
        <button type="button" onClick={ctx.openConnectModal}>
          open
        </button>
      );
    }
    render(
      <MockWalletShellInner>
        <ProbeWithOpener />
      </MockWalletShellInner>,
      { wrapper: testWrapper },
    );
    act(() => {
      screen.getByRole('button', { name: 'open' }).click();
    });
    expect(screen.getByTestId('mock-modal')).toBeInTheDocument();

    act(() => {
      capturedModalProps.onOpenChange?.(false);
    });
    expect(screen.queryByTestId('mock-modal')).not.toBeInTheDocument();
  });

  it('MWSI.6 — modal onOpenChange(true): NO-OP guard (closeConnectModal NOT called, modal stays open)', () => {
    function ProbeWithOpener() {
      const ctx = useWallet();
      return (
        <button type="button" onClick={ctx.openConnectModal}>
          open
        </button>
      );
    }
    render(
      <MockWalletShellInner>
        <ProbeWithOpener />
      </MockWalletShellInner>,
      { wrapper: testWrapper },
    );
    act(() => {
      screen.getByRole('button', { name: 'open' }).click();
    });
    expect(screen.getByTestId('mock-modal')).toBeInTheDocument();

    act(() => {
      capturedModalProps.onOpenChange?.(true);
    });
    expect(screen.getByTestId('mock-modal')).toBeInTheDocument();
  });
});
