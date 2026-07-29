/**
 * Web3WalletBridge tests — production bridge using Tanto Widget modal + wagmi.
 * Covers:
 *   - Populates WalletContext: address, isConnected, balance, escrow defaults
 *   - connect() with `show` available: opens Tanto modal
 *   - connect() without `show`, falls through to connectors[0] connectAsync
 *   - connect() without `show` AND empty connectors: throws "No wallet connector available"
 *   - useEffect logs structured diagnostic when isConnected && balanceError
 *   - useEffect does NOT log when isConnected=false or balanceError=null
 *   - openConnectModal === show, closeConnectModal === hide, isConnectModalOpen === open
 *   - Safe defaults wrap show/hide when TantoProvider hasn't initialized
 *   - disconnect wired
 */

import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { use } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockUseAccount,
  mockUseDisconnect,
  mockUseConnect,
  mockUsePlayerBalance,
  mockUseTantoModal,
} = vi.hoisted(() => ({
  mockUseAccount: vi.fn(),
  mockUseDisconnect: vi.fn(),
  mockUseConnect: vi.fn(),
  mockUsePlayerBalance: vi.fn(),
  mockUseTantoModal: vi.fn(),
}));

vi.mock('wagmi', () => ({
  useAccount: () => mockUseAccount(),
  useDisconnect: () => mockUseDisconnect(),
  useConnect: () => mockUseConnect(),
}));

vi.mock('@sky-mavis/tanto-widget', () => ({
  useTantoModal: () => mockUseTantoModal(),
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  usePlayerBalance: (address: unknown) => mockUsePlayerBalance(address),
}));

import { WalletContext, type WalletContextValue } from '@/wallet/context/WalletContext';

import { Web3WalletBridge } from '@/wallet/providers/Web3WalletBridge';

function ContextProbe({ onValue }: { onValue: (v: WalletContextValue | null) => void }) {
  const ctx = use(WalletContext);
  onValue(ctx);
  return <div data-testid="probe" />;
}

function renderBridge(children?: ReactNode, onValue?: (v: WalletContextValue | null) => void) {
  const probe = onValue ?? (() => {});
  return render(
    <Web3WalletBridge>
      <ContextProbe onValue={probe} />
      {children}
    </Web3WalletBridge>,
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
    connectors: [],
  });
  mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', error: null });
  mockUseTantoModal.mockReturnValue({
    open: false,
    show: vi.fn(),
    hide: vi.fn(),
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('Web3WalletBridge — context value', () => {
  it('W3B.1 — populates context with address, isConnected, balance, escrow defaults', () => {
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

  it('W3B.2 — address undefined: context.address coerces to null', () => {
    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect((captured as unknown as WalletContextValue).address).toBeNull();
  });

  it('W3B.3 — balance formatted null: falls back to "0"', () => {
    mockUsePlayerBalance.mockReturnValue({ formatted: null, error: null });
    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect((captured as unknown as WalletContextValue).balance).toBe('0');
  });
});

describe('Web3WalletBridge — connect() branches', () => {
  it('W3B.4 — connect with Tanto `show` available: opens Tanto modal, NO connectAsync', async () => {
    const show = vi.fn();
    const connectAsync = vi.fn().mockResolvedValue(undefined);
    mockUseTantoModal.mockReturnValue({ open: false, show, hide: vi.fn() });
    mockUseConnect.mockReturnValue({ connectAsync, connectors: [{ id: 'inj' }] });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    await act(async () => {
      await (captured as unknown as WalletContextValue).connect();
    });

    expect(show).toHaveBeenCalledTimes(1);
    expect(connectAsync).not.toHaveBeenCalled();
  });

  it('W3B.5 — connect without `show`: fallback to connectors[0] connectAsync', async () => {
    const connectAsync = vi.fn().mockResolvedValue(undefined);
    mockUseTantoModal.mockReturnValue({ open: false, show: undefined, hide: vi.fn() });
    mockUseConnect.mockReturnValue({
      connectAsync,
      connectors: [{ id: 'injected' }],
    });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    await act(async () => {
      await (captured as unknown as WalletContextValue).connect();
    });

    expect(connectAsync).toHaveBeenCalledWith({ connector: { id: 'injected' } });
  });

  it('W3B.6 — connect without `show` AND empty connectors: throws "No wallet connector available"', async () => {
    const connectAsync = vi.fn();
    mockUseTantoModal.mockReturnValue({ open: false, show: undefined, hide: vi.fn() });
    mockUseConnect.mockReturnValue({ connectAsync, connectors: [] });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    await expect(
      act(async () => {
        await (captured as unknown as WalletContextValue).connect();
      }),
    ).rejects.toThrow('No wallet connector available');
    expect(connectAsync).not.toHaveBeenCalled();
  });
});

describe('Web3WalletBridge — balanceError diagnostic logger', () => {
  it('W3B.7 — isConnected=true + balanceError: structured log emitted with prefix + context', () => {
    mockUseAccount.mockReturnValue({
      address: '0xabc',
      isConnected: true,
      isConnecting: false,
    });
    mockUsePlayerBalance.mockReturnValue({
      formatted: null,
      error: new Error('rpc-down'),
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderBridge();
    expect(consoleError).toHaveBeenCalledWith(
      '[Web3WalletBridge] balance-read-failed',
      expect.objectContaining({
        component: 'Web3WalletBridge',
        address: '0xabc',
        isConnected: true,
        message: 'rpc-down',
      }),
    );
    consoleError.mockRestore();
  });

  it('W3B.8 — isConnected=false + balanceError set: no log (effect gated by connection)', () => {
    mockUseAccount.mockReturnValue({
      address: undefined,
      isConnected: false,
      isConnecting: false,
    });
    mockUsePlayerBalance.mockReturnValue({
      formatted: null,
      error: new Error('rpc-down'),
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderBridge();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('W3B.9 — isConnected=true + balanceError null: no log', () => {
    mockUseAccount.mockReturnValue({
      address: '0xabc',
      isConnected: true,
      isConnecting: false,
    });
    mockUsePlayerBalance.mockReturnValue({ formatted: '100.00', error: null });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderBridge();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('W3B.9b — isConnected=true + balanceError + address=undefined: log uses null fallback (race window)', () => {
    // wagmi can briefly report isConnected=true before address is hydrated.
    // The diagnostic log must coerce undefined → null so observability sees the gap.
    mockUseAccount.mockReturnValue({
      address: undefined,
      isConnected: true,
      isConnecting: false,
    });
    mockUsePlayerBalance.mockReturnValue({
      formatted: null,
      error: new Error('rpc-down'),
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderBridge();
    expect(consoleError).toHaveBeenCalledWith(
      '[Web3WalletBridge] balance-read-failed',
      expect.objectContaining({
        component: 'Web3WalletBridge',
        address: null,
        isConnected: true,
        message: 'rpc-down',
      }),
    );
    consoleError.mockRestore();
  });
});

describe('Web3WalletBridge — modal API wiring', () => {
  it('W3B.10 — openConnectModal === show, closeConnectModal === hide, isConnectModalOpen === open', () => {
    const show = vi.fn();
    const hide = vi.fn();
    mockUseTantoModal.mockReturnValue({ open: true, show, hide });

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect((captured as unknown as WalletContextValue).openConnectModal).toBe(show);
    expect((captured as unknown as WalletContextValue).closeConnectModal).toBe(hide);
    expect((captured as unknown as WalletContextValue).isConnectModalOpen).toBe(true);
  });

  it('W3B.11 — show undefined: openConnectModal is a safe no-op that logs a diagnostic', () => {
    mockUseTantoModal.mockReturnValue({ open: false, show: undefined, hide: vi.fn() });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    // Must not throw TypeError — it's a wrapped no-op.
    expect(() => (captured as unknown as WalletContextValue).openConnectModal()).not.toThrow();
    expect(consoleError).toHaveBeenCalledWith(
      '[Web3WalletBridge] openConnectModal called before TantoProvider ready',
    );
    consoleError.mockRestore();
  });

  it('W3B.12 — hide undefined: closeConnectModal is a safe no-op that logs a diagnostic', () => {
    mockUseTantoModal.mockReturnValue({ open: false, show: vi.fn(), hide: undefined });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });

    expect(() => (captured as unknown as WalletContextValue).closeConnectModal()).not.toThrow();
    expect(consoleError).toHaveBeenCalledWith(
      '[Web3WalletBridge] closeConnectModal called before TantoProvider ready',
    );
    consoleError.mockRestore();
  });
});

describe('Web3WalletBridge — disconnect wiring', () => {
  it('W3B.13 — context.disconnect is the wagmi useDisconnect().disconnect fn', () => {
    const disconnect = vi.fn();
    mockUseDisconnect.mockReturnValue({ disconnect });
    let captured: WalletContextValue | null = null;
    renderBridge(undefined, (v) => {
      captured = v;
    });
    expect((captured as unknown as WalletContextValue).disconnect).toBe(disconnect);
  });
});

describe('Web3WalletBridge — children pass-through', () => {
  it('W3B.14 — children rendered inside WalletContext.Provider', () => {
    renderBridge(<span data-testid="child">app</span>);
    expect(screen.getByTestId('child')).toHaveTextContent('app');
  });
});
