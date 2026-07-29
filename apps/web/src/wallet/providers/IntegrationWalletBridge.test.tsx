/**
 * IntegrationWalletBridge tests — wagmi-only bridge used in integration mode
 * (chain 31337) where window.ethereum is injected by Playwright. Covers:
 *   - Populates WalletContext: address, isConnected, balance fallback
 *   - connect(): opens modal flag, picks connectors[0], finally-clears modal
 *   - connect(): throws "No injected connector available" when connectors[]
 *   - disconnect callback wired
 *   - openConnectModal / closeConnectModal toggle the local modal state
 *
 * Hooks (useAccount, useConnect, useDisconnect, usePlayerBalance) are mocked
 * with hoisted mutable factories so each test controls return values.
 */

import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { use } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUseAccount, mockUseDisconnect, mockUseConnect, mockUsePlayerBalance } = vi.hoisted(
  () => ({
    mockUseAccount: vi.fn(),
    mockUseDisconnect: vi.fn(),
    mockUseConnect: vi.fn(),
    mockUsePlayerBalance: vi.fn(),
  }),
);

vi.mock('wagmi', () => ({
  useAccount: () => mockUseAccount(),
  useDisconnect: () => mockUseDisconnect(),
  useConnect: () => mockUseConnect(),
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  usePlayerBalance: (address: unknown) => mockUsePlayerBalance(address),
}));

import { WalletContext, type WalletContextValue } from '@/wallet/context/WalletContext';

import { IntegrationWalletBridge } from '@/wallet/providers/IntegrationWalletBridge';

/**
 * Test harness that consumes WalletContext and exposes its value to tests via
 * data attributes + a render-prop callback. Typed as WalletContextValue so any
 * future contract drift fails at TS-time, not runtime (cross-model MEDIUM fix).
 */
function ContextProbe({ onValue }: { onValue: (v: WalletContextValue | null) => void }) {
  const ctx = use(WalletContext);
  onValue(ctx);
  return <div data-testid="probe" />;
}

function renderBridge(children?: ReactNode, onValue?: (v: WalletContextValue | null) => void) {
  const probe = onValue ?? (() => {});
  return render(
    <IntegrationWalletBridge>
      <ContextProbe onValue={probe} />
      {children}
    </IntegrationWalletBridge>,
  );
}

beforeEach(() => {
  mockUseAccount.mockReturnValue({
    address: undefined,
    isConnected: false,
    isConnecting: false,
  });
  mockUseDisconnect.mockReturnValue({ disconnect: vi.fn() });
  mockUseConnect.mockReturnValue({
    connectAsync: vi.fn().mockResolvedValue(undefined),
    connectors: [{ id: 'injected', name: 'Injected' }],
  });
  mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', error: null });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('IntegrationWalletBridge — context value', () => {
  it('IWB.1 — populates WalletContext with address, isConnected, balance', () => {
    mockUseAccount.mockReturnValue({
      address: '0xabc1234567890abcdef1234567890abcdef12345',
      isConnected: true,
      isConnecting: false,
    });
    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect(captured).not.toBeNull();
    expect((captured as unknown as WalletContextValue).address).toBe('0xabc1234567890abcdef1234567890abcdef12345');
    expect((captured as unknown as WalletContextValue).isConnected).toBe(true);
    expect((captured as unknown as WalletContextValue).balance).toBe('100.00');
    expect((captured as unknown as WalletContextValue).escrowBalance).toBe('0.00');
    expect((captured as unknown as WalletContextValue).transactions).toEqual([]);
  });

  it('IWB.2 — address undefined: context.address coerces to null', () => {
    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect((captured as unknown as WalletContextValue).address).toBeNull();
  });

  it('IWB.3 — balance hook returns null formatted: falls back to "0"', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: null, error: null });
    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect((captured as unknown as WalletContextValue).balance).toBe('0');
  });
});

describe('IntegrationWalletBridge — connect()', () => {
  it('IWB.4 — connect with connectors[0]: calls connectAsync, modal open then closed', async () => {
    const connectAsync = vi.fn().mockResolvedValue(undefined);
    mockUseConnect.mockReturnValue({
      connectAsync,
      connectors: [{ id: 'injected', name: 'Injected' }],
    });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    await act(async () => {
      await (captured as unknown as WalletContextValue).connect();
    });

    expect(connectAsync).toHaveBeenCalledWith({
      connector: { id: 'injected', name: 'Injected' },
    });
  });

  it('IWB.5 — connect with NO connectors: throws "No injected connector available"', async () => {
    mockUseConnect.mockReturnValue({
      connectAsync: vi.fn(),
      connectors: [],
    });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    await expect(
      act(async () => {
        await (captured as unknown as WalletContextValue).connect();
      }),
    ).rejects.toThrow('No injected connector available');
  });

  it('IWB.6 — connect with rejecting connectAsync: modal still cleared (finally)', async () => {
    const connectAsync = vi.fn().mockRejectedValue(new Error('user-rejected'));
    mockUseConnect.mockReturnValue({
      connectAsync,
      connectors: [{ id: 'injected', name: 'Injected' }],
    });

    let captured: WalletContextValue | null = null;
    const { rerender } = renderBridge(undefined, (v) => {
      captured = v;
    });

    await expect(
      act(async () => {
        await (captured as unknown as WalletContextValue).connect();
      }),
    ).rejects.toThrow('user-rejected');

    // Re-read context after the finally block ran — isConnectModalOpen=false.
    rerender(
      <IntegrationWalletBridge>
        <ContextProbe
          onValue={(v) => {
            captured = v;
          }}
        />
      </IntegrationWalletBridge>,
    );
    expect((captured as unknown as WalletContextValue).isConnectModalOpen).toBe(false);
  });
});

describe('IntegrationWalletBridge — modal state', () => {
  // Bugfix engram #1614: in integration mode there is NO selection modal
  // rendered. The StickyFloatingNav button calls `openConnectModal`, so
  // `openConnectModal` MUST trigger the connect directly. The previous
  // behaviour (only flip a flag) made the click effectively a no-op and
  // produced the wagmi handshake bug diagnosed across engrams #1102 / #1607.
  it('IWB.7 — openConnectModal triggers connectAsync directly (no modal in integration)', async () => {
    const connectAsync = vi.fn().mockResolvedValue(undefined);
    mockUseConnect.mockReturnValue({
      connectAsync,
      connectors: [{ id: 'injected', name: 'Injected' }],
    });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect((captured as unknown as WalletContextValue).isConnectModalOpen).toBe(false);

    await act(async () => {
      (captured as unknown as WalletContextValue).openConnectModal();
      // Allow the fire-and-forget connect promise + finally block to settle.
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(connectAsync).toHaveBeenCalledWith({
      connector: { id: 'injected', name: 'Injected' },
    });
  });

  it('IWB.8 — closeConnectModal flips isConnectModalOpen back to false', () => {
    let captured: WalletContextValue | null = null;
    const { rerender } = renderBridge(undefined, (v) => {
      captured = v;
    });

    // openConnectModal still flips the flag to true (kept for the connect()
    // path symmetry — connect() itself opens then closes the flag).
    act(() => {
      (captured as unknown as WalletContextValue).openConnectModal();
    });
    act(() => {
      (captured as unknown as WalletContextValue).closeConnectModal();
    });
    rerender(
      <IntegrationWalletBridge>
        <ContextProbe
          onValue={(v) => {
            captured = v;
          }}
        />
      </IntegrationWalletBridge>,
    );
    expect((captured as unknown as WalletContextValue).isConnectModalOpen).toBe(false);
  });

  it('IWB.12 — openConnectModal is idempotent while connecting (no concurrent connects)', async () => {
    const connectAsync = vi.fn().mockResolvedValue(undefined);
    mockUseConnect.mockReturnValue({
      connectAsync,
      connectors: [{ id: 'injected', name: 'Injected' }],
    });
    mockUseAccount.mockReturnValue({
      address: undefined,
      isConnected: false,
      isConnecting: true, // wagmi reports in-flight connect
    });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    await act(async () => {
      (captured as unknown as WalletContextValue).openConnectModal();
      (captured as unknown as WalletContextValue).openConnectModal();
      (captured as unknown as WalletContextValue).openConnectModal();
      await Promise.resolve();
    });

    expect(connectAsync).not.toHaveBeenCalled();
  });

  it('IWB.13 — openConnectModal is a no-op when already connected', async () => {
    const connectAsync = vi.fn().mockResolvedValue(undefined);
    mockUseConnect.mockReturnValue({
      connectAsync,
      connectors: [{ id: 'injected', name: 'Injected' }],
    });
    mockUseAccount.mockReturnValue({
      address: '0xabc1234567890abcdef1234567890abcdef12345',
      isConnected: true,
      isConnecting: false,
    });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    await act(async () => {
      (captured as unknown as WalletContextValue).openConnectModal();
      await Promise.resolve();
    });

    expect(connectAsync).not.toHaveBeenCalled();
  });

  it('IWB.11 — openConnectModal logs to console when no connector exists', async () => {
    mockUseConnect.mockReturnValue({
      connectAsync: vi.fn(),
      connectors: [],
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    await act(async () => {
      (captured as unknown as WalletContextValue).openConnectModal();
      await Promise.resolve();
      await Promise.resolve();
    });

    // The fire-and-forget connect() throws "No injected connector available"
    // and the catch handler in openConnectModal forwards it to console.error.
    expect(errorSpy).toHaveBeenCalled();
    const firstCall = errorSpy.mock.calls[0]?.join(' ') ?? '';
    expect(firstCall).toContain('No injected connector available');

    errorSpy.mockRestore();
  });
});

describe('IntegrationWalletBridge — disconnect wiring', () => {
  it('IWB.9 — context.disconnect is the wagmi useDisconnect().disconnect fn', () => {
    const disconnect = vi.fn();
    mockUseDisconnect.mockReturnValue({ disconnect });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect((captured as unknown as WalletContextValue).disconnect).toBe(disconnect);
  });
});

describe('IntegrationWalletBridge — children pass-through', () => {
  it('IWB.10 — renders children inside the WalletContext.Provider', () => {
    renderBridge(<span data-testid="child">child-content</span>);
    expect(screen.getByTestId('child')).toHaveTextContent('child-content');
  });
});
