/**
 * MockWalletProvider tests — fake wallet context for local/dev/mock-mode runs.
 * Provides the same shape as the production Web3Provider's WalletContext but
 * with simulated state transitions (timeouts, fixed mock data).
 *
 * Coverage targets:
 *  - assertMockMode is invoked at module load (production-leak guard regression).
 *  - Initial state (disconnected: balance '0.00', empty transactions).
 *  - connect() — async with 1.5s timeout, transitions isConnecting → isConnected,
 *    sets MOCK_ADDRESS / balance / transactions, closes the connect modal.
 *  - disconnect() — clears address + isConnected (balance falls back to '0.00').
 *  - openConnectModal / closeConnectModal — boolean toggle.
 *  - useWallet re-export is the same hook exposed via @/wallet/context/WalletContext.
 */

import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// === Mock assertMockMode BEFORE importing the SUT ===
const { mockAssertMockMode } = vi.hoisted(() => ({ mockAssertMockMode: vi.fn() }));
vi.mock('@/shared/lib/env', () => ({
  assertMockMode: mockAssertMockMode,
  IS_MOCK_MODE: true,
}));

import { useWallet } from '@/wallet/context/WalletContext';
// eslint-disable-next-line import/order — SUT must be imported AFTER the vi.mock.
import { MockWalletProvider, useWallet as useWalletReexport } from '@/wallet/context/MockWalletProvider';
import { MOCK_TRANSACTIONS } from '@/wallet/data/mock-transactions';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function wrapper({ children }: { children: ReactNode }) {
  return <MockWalletProvider>{children}</MockWalletProvider>;
}

describe('MockWalletProvider — production-leak guard regression', () => {
  it('MWP.1 — assertMockMode("MockWalletProvider") is invoked at module load', () => {
    // The call happens at the top-level of the file when imported, so by the
    // time this test executes, the spy must have at least one call with the
    // expected argument. Other modules may also call assertMockMode at their
    // own load — we assert on the specific call by argument.
    const callArgs = mockAssertMockMode.mock.calls.map((c) => c[0]);
    expect(callArgs).toContain('MockWalletProvider');
  });
});

describe('MockWalletProvider — initial state', () => {
  it('MWP.2 — renders children', () => {
    render(
      <MockWalletProvider>
        <div data-testid="child">hello</div>
      </MockWalletProvider>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('hello');
  });

  it('MWP.3 — initial state: disconnected, address=null, balance="0.00", transactions=[]', () => {
    const { result } = renderHook(() => useWallet(), { wrapper });
    expect(result.current.isConnected).toBe(false);
    expect(result.current.address).toBeNull();
    expect(result.current.balance).toBe('0.00');
    expect(result.current.escrowBalance).toBe('0.00');
    expect(result.current.transactions).toEqual([]);
    expect(result.current.isConnecting).toBe(false);
    expect(result.current.isConnectModalOpen).toBe(false);
  });
});

describe('MockWalletProvider — connect flow', () => {
  it('MWP.4 — connect() resolves after timer: isConnected=true, address=MOCK_ADDRESS, balance=MOCK_BALANCE', async () => {
    const { result } = renderHook(() => useWallet(), { wrapper });

    // Kick off connect — it returns a promise that resolves after setTimeout(1500).
    let connectPromise: Promise<void>;
    act(() => {
      connectPromise = result.current.connect();
    });

    // After kicking off but BEFORE the timer advances, isConnecting is true.
    expect(result.current.isConnecting).toBe(true);
    expect(result.current.isConnected).toBe(false);

    // Advance the simulated 1500ms delay AND await the resolved promise.
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await connectPromise;
    });

    expect(result.current.isConnecting).toBe(false);
    expect(result.current.isConnected).toBe(true);
    expect(result.current.address).toMatch(/^0x[\da-fA-F]{40}$/);
    expect(result.current.balance).toBe('250.00');
  });

  it('MWP.5 — connect() exposes MOCK_TRANSACTIONS once connected', async () => {
    const { result } = renderHook(() => useWallet(), { wrapper });
    let p: Promise<void>;
    act(() => {
      p = result.current.connect();
    });
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await p;
    });
    expect(result.current.transactions).toBe(MOCK_TRANSACTIONS);
    expect(result.current.transactions.length).toBeGreaterThan(0);
  });

  it('MWP.6 — connect() closes the connect modal on success', async () => {
    const { result } = renderHook(() => useWallet(), { wrapper });
    act(() => {
      result.current.openConnectModal();
    });
    expect(result.current.isConnectModalOpen).toBe(true);

    let p: Promise<void>;
    act(() => {
      p = result.current.connect();
    });
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await p;
    });
    expect(result.current.isConnectModalOpen).toBe(false);
  });
});

describe('MockWalletProvider — disconnect flow', () => {
  it('MWP.7 — disconnect() after connect: isConnected=false, address=null, balance falls back to "0.00"', async () => {
    const { result } = renderHook(() => useWallet(), { wrapper });
    let p: Promise<void>;
    act(() => {
      p = result.current.connect();
    });
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await p;
    });

    act(() => {
      result.current.disconnect();
    });
    expect(result.current.isConnected).toBe(false);
    expect(result.current.address).toBeNull();
    // balance is computed from isConnected — falls back to '0.00'.
    expect(result.current.balance).toBe('0.00');
    expect(result.current.transactions).toEqual([]);
  });
});

describe('MockWalletProvider — modal open/close', () => {
  it('MWP.8 — openConnectModal() flips isConnectModalOpen=true', () => {
    const { result } = renderHook(() => useWallet(), { wrapper });
    act(() => {
      result.current.openConnectModal();
    });
    expect(result.current.isConnectModalOpen).toBe(true);
  });

  it('MWP.9 — closeConnectModal() flips isConnectModalOpen=false', () => {
    const { result } = renderHook(() => useWallet(), { wrapper });
    act(() => {
      result.current.openConnectModal();
    });
    expect(result.current.isConnectModalOpen).toBe(true);
    act(() => {
      result.current.closeConnectModal();
    });
    expect(result.current.isConnectModalOpen).toBe(false);
  });
});

describe('MockWalletProvider — useWallet re-export contract', () => {
  it('MWP.10 — useWallet re-exported from MockWalletProvider is the same hook as WalletContext.useWallet', () => {
    // Both imports resolve to the canonical hook — the re-export is a
    // convenience for MockWalletShellInner which already imports from
    // MockWalletProvider. Asserting identity prevents accidental divergence.
    expect(useWalletReexport).toBe(useWallet);
  });
});
