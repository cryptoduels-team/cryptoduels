/**
 * LobbyContent search gate (lobby-one-button) — "Buscar oponente" SIGNS the
 * on-chain queue entry and navigates only after the receipt confirms. The
 * QueueSection card is gone from the lobby (S6); the entry write lives inside
 * handleSearch.
 *
 * Mocks live in `lobby-content-harness` and register when it is imported, so
 * that import must come before the component modules.
 */

// biome-ignore-all assist/source/organizeImports: the harness registers vi.mock calls at module scope, so it must be imported before the component modules; sorting by specifier would put @/ paths first and defeat the mocks.

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { describe, expect, it, vi } from 'vitest';

import {
  enterSpy,
  mockRouter,
  mockSearchParamGet,
  setEnterQueueScripts,
  setQueueEntryData,
  setQueueEntryReadState,
  setWalletOverrides,
  WalletWrapper,
} from './lobby-content-harness';

import { LobbyContentBody } from '@/lobby/ui/LobbyContentInner';
import type { WalletContextValue } from '@/wallet/context/WalletContext';

const CONNECTED: Partial<WalletContextValue> = {
  isConnected: true,
  openConnectModal: vi.fn(),
  address: '0xabc',
  isConnecting: false,
};

// The TxStatusNotice alert only renders once the write machine leaves 'idle',
// which happens AFTER enter() resolves — so waiting for it is the
// post-completion fact that makes the no-push assertions below meaningful.
async function waitForWriteSettled(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
}

describe('LobbyContent — search signs and navigates (lobby-one-button)', () => {
  it('LC.31 — click "Buscar oponente" SIGNS enterQueue exactly once and navigates on confirmed', async () => {
    setWalletOverrides(CONNECTED);
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    setEnterQueueScripts({ mode: 'confirm' });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    // The write fired and the receipt confirmed: navigation happened, and the
    // signature was exactly one call (gameType=instant→0, tierId=1).
    await waitFor(() => {
      expect(enterSpy).toHaveBeenCalledTimes(1);
    });
    expect(enterSpy).toHaveBeenCalledWith(0, 1);
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
    });
  });

  it('LC.32 — REJECTED signature: no navigation, alert appears AFTER the click, write resolves to failed', async () => {
    setWalletOverrides(CONNECTED);
    mockSearchParamGet.mockReturnValue('1');
    setEnterQueueScripts({ mode: 'reject' });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const button = screen.getByRole('button', { name: 'Buscar oponente' });
    // Before the click no write has run and no alert is rendered (the mock
    // step is 'idle' until enter() is invoked — production-faithful).
    expect(enterSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(button);
    // Wait for the post-completion fact — the mapped failure alert appearing
    // AFTER the click — so the no-push assertion below is not a vacuous
    // first-tick check that precedes the async continuation (JD-A-1).
    await waitForWriteSettled();
    await waitFor(() => {
      expect(enterSpy).toHaveBeenCalledTimes(1);
    });
    // The outcome resolved 'failed', not 'confirmed': no navigation.
    await waitFor(() => {
      expect(mockRouter.push).not.toHaveBeenCalled();
    });
  });

  it('LC.33 — pre-existing live entry: navigate DIRECTLY, no second signature (S5 reuse)', async () => {
    setWalletOverrides(CONNECTED);
    setQueueEntryData([1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 300n, 1, 0]);
    mockSearchParamGet.mockReturnValue('1');
    setEnterQueueScripts({ mode: 'confirm' });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    await waitFor(() => {
      // Straight to /matchmaking with the live entry — no enterQueue write.
      expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
    });
    expect(enterSpy).not.toHaveBeenCalled();
  });

  it('LC.31b — previous sent write: door stays shut, no second signature (JD-B-1)', async () => {
    setWalletOverrides(CONNECTED);
    mockSearchParamGet.mockReturnValue('1');
    setEnterQueueScripts({ mode: 'sent' });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // First click: the write leaves the wallet but the receipt never verifies —
    // the machine lands in 'sent' (status notice, no retry).
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    await waitFor(() => {
      expect(screen.getByText(/transacción enviada/i)).toBeInTheDocument();
    });
    expect(enterSpy).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
    // Second click on the re-enabled CTA: the 'sent' door guard refuses the
    // retry — a second enterQueue would revert AlreadyQueued if the first
    // write confirmed on-chain while its receipt was being fetched.
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    await waitFor(() => {
      expect(enterSpy).toHaveBeenCalledTimes(1);
    });
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('LC.33b — entry read FAILED: fail forward to /matchmaking, NO signing (JD-A-5)', async () => {
    setWalletOverrides(CONNECTED);
    setQueueEntryReadState('error');
    mockSearchParamGet.mockReturnValue('1');
    setEnterQueueScripts({ mode: 'confirm' });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    await waitFor(() => {
      // The read could not confirm the entry state: navigate without signing —
      // /matchmaking owns the entry-gated error screen, and a second signature
      // would revert AlreadyQueued if the player holds a live entry.
      expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
    });
    expect(enterSpy).not.toHaveBeenCalled();
  });

  it('LC.34 — not connected: click opens the connect modal, no write, no push', () => {
    const openConnectModal = vi.fn();
    setWalletOverrides({ isConnected: false, openConnectModal, address: null });
    mockSearchParamGet.mockReturnValue('1');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Conectar billetera' }));
    expect(openConnectModal).toHaveBeenCalled();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  // Pins LobbyContentInner branch: disabled={isConnected && (!canSearch || entryLoading)}
  it('LC.35 — in-flight entry read (entryLoading): "Buscar oponente" disabled', () => {
    setWalletOverrides(CONNECTED);
    setQueueEntryReadState('pending');
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('button', { name: 'Buscar oponente' })).toBeDisabled();
  });

  it('LC.36 — tier not selected: button disabled regardless of wallet', () => {
    setWalletOverrides(CONNECTED);
    mockSearchParamGet.mockReturnValue(null);
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('button', { name: 'Buscar oponente' })).toBeDisabled();
  });
});
