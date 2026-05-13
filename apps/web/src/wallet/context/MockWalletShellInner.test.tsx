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

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

// === Mock assertMockMode + capture ConnectWalletModal props BEFORE importing the SUT ===
const { mockAssertMockMode, capturedModalProps } = vi.hoisted(() => ({
  mockAssertMockMode: vi.fn(),
  capturedModalProps: { onOpenChange: null as ((open: boolean) => void) | null },
}));

vi.mock('@/shared/lib/env', () => ({
  assertMockMode: mockAssertMockMode,
  IS_MOCK_MODE: true,
}));

// Mock ConnectWalletModal to capture the `onOpenChange` callback so we can
// invoke it directly with both `true` and `false` to cover BOTH branches of
// the inline guard `(open) => { if (!open) closeConnectModal() }`. Without
// this mock, Radix never emits onOpenChange(true) in normal UI flow (open is
// controlled), so the `open=true` branch is unreachable from a user test.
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

// eslint-disable-next-line import/order — SUT after mocks.
import { MockWalletShellInner } from '@/wallet/context/MockWalletShellInner';
import { useWallet } from '@/wallet/context/MockWalletProvider';

describe('MockWalletShellInner — production-leak guard regression', () => {
  it('MWSI.1 — assertMockMode("MockWalletShellInner") is invoked at module load', () => {
    const callArgs = mockAssertMockMode.mock.calls.map((c) => c[0]);
    expect(callArgs).toContain('MockWalletShellInner');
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
    );
    // Probe rendered AND context is the disconnected initial state — proves
    // both the children pass-through and the provider wiring.
    expect(screen.getByTestId('probe')).toHaveTextContent('no');
  });

  it('MWSI.3 — ConnectWalletModal mounted but closed initially (open=false → mocked modal NOT rendered)', () => {
    render(
      <MockWalletShellInner>
        <span>app</span>
      </MockWalletShellInner>,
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
    );
    act(() => {
      screen.getByRole('button', { name: 'open' }).click();
    });
    expect(screen.getByTestId('mock-modal')).toBeInTheDocument();

    // Invoke the captured onOpenChange directly with `false` — this fires
    // the `if (!open) closeConnectModal()` branch (the close path).
    act(() => {
      capturedModalProps.onOpenChange?.(false);
    });
    expect(screen.queryByTestId('mock-modal')).not.toBeInTheDocument();
  });

  it('MWSI.6 — modal onOpenChange(true): NO-OP guard (closeConnectModal NOT called, modal stays open)', () => {
    // Covers the truthy branch of `if (!open) closeConnectModal()`. Radix
    // never emits onOpenChange(true) in normal UI flow (open is controlled
    // by isConnectModalOpen), but the defensive guard handles the case
    // anyway. Invoking the captured callback directly proves the contract:
    // an `open=true` event is intentionally ignored so the controlled
    // state in MockWalletProvider remains the single source of truth.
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
    );
    act(() => {
      screen.getByRole('button', { name: 'open' }).click();
    });
    expect(screen.getByTestId('mock-modal')).toBeInTheDocument();

    // Invoke captured onOpenChange with `true` — guard short-circuits.
    act(() => {
      capturedModalProps.onOpenChange?.(true);
    });
    // Modal is still open because the guard did NOT call closeConnectModal.
    expect(screen.getByTestId('mock-modal')).toBeInTheDocument();
  });
});
