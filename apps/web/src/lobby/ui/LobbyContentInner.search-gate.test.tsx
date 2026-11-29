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
  mockRouter,
  mockSearchParamGet,
  setQueueEntryData,
  setQueueEntryReadState,
  setWalletOverrides,
  setEnterQueueScripts,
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

describe('LobbyContent — search signs and navigates (lobby-one-button)', () => {
  it('LC.31 — click "Buscar oponente" SIGNS enterQueue (no pre-existing entry needed)', async () => {
    setWalletOverrides(CONNECTED);
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    setEnterQueueScripts({ mode: 'confirm' });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    // The write fired (signing → confirmed): navigation happened.
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
    });
  });

  it('LC.32 — REJECTED signature: no navigation, error visible, hangs in the lobby', async () => {
    setWalletOverrides(CONNECTED);
    mockSearchParamGet.mockReturnValue('1');
    setEnterQueueScripts({ mode: 'reject' });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    await waitFor(() => {
      // The mapped revert/user-reject lands where the player can see it.
      expect(mockRouter.push).not.toHaveBeenCalled();
    });
    // The lobby does NOT navigate away on a failed write: the player stays
    // put with the error visible (TxStatusNotice).
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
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
