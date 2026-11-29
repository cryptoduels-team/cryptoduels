/**
 * LobbyContent search gate (ADR-0036 T5, S2/S3) — "Buscar oponente" requires a
 * live on-chain queue entry: the QueueSection on this same page is the single
 * door to /matchmaking.
 *
 * Mocks live in `lobby-content-harness` and register when it is imported, so
 * that import must come before the component modules.
 */

// biome-ignore-all assist/source/organizeImports: the harness registers vi.mock calls at module scope, so it must be imported before the component modules; sorting by specifier would put @/ paths first and defeat the mocks.

import { fireEvent, render, screen } from '@testing-library/react';

import { describe, expect, it, vi } from 'vitest';

import {
  mockRouter,
  mockSearchParamGet,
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

describe('LobbyContent — search gate (ADR-0036 T5 single door)', () => {
  it('LC.31 — no live entry: click "Buscar oponente" does NOT push and shows the queue hint', () => {
    setWalletOverrides(CONNECTED);
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Entra en la cola primero para buscar oponente.',
    );
  });

  it('LC.32 — live entry: click "Buscar oponente" pushes /matchmaking?tier=1 and no hint', () => {
    setWalletOverrides(CONNECTED);
    // Active entry: amount > 0 and expires ~5 min from now (tier 1, instant).
    setQueueEntryData([1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 300n, 1, 0]);
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // Pins LobbyContentInner branch: disabled={isConnected && (!canSearch || entryLoading)}
  it('LC.33 — in-flight entry read (entryLoading): "Buscar oponente" disabled, no queue hint', () => {
    setWalletOverrides(CONNECTED);
    setQueueEntryReadState('pending');
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('button', { name: 'Buscar oponente' })).toBeDisabled();
    expect(screen.queryByText('Entra en la cola primero para buscar oponente.')).toBeNull();
  });

  // Pins LobbyContentInner branch: noLiveEntry requires !entryError — a failed read fails forward
  it('LC.34 — failed entry read (entryError): fail-forward, button enabled, no queue hint', () => {
    setWalletOverrides(CONNECTED);
    setQueueEntryReadState('error');
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // Fail-forward: click still pushes /matchmaking; that page owns its own error screen.
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
    expect(screen.queryByText('Entra en la cola primero para buscar oponente.')).toBeNull();
  });

  // Root-cause probe for e2e 03: does the optimistic tier selection reset while
  // the waiting card mounts? VERDICT (jsdom, 2026-11-29): it SURVIVES — after
  // the "Esperando rival…" card mounts, the live tier-1 radio is
  // aria-checked="true" and "Buscar oponente" stays enabled, so the e2e 03
  // "tier state resets on waiting-card mount" premise is REFUTED as a state
  // defect in this tree; the e2e failure most likely comes from the real
  // environment (motion/Suspense/layout). Harness caveat that shapes the
  // assertion: the global motion mock (src/test/__mocks__/motion.tsx) returns a
  // NEW component on every `m.button` access, so React remounts the tier
  // button on every re-render — an element reference captured before the click
  // is a detached stale node (aria-checked frozen at "false") even though the
  // re-rendered radio is "true". The assertion therefore re-queries the live
  // radio by role+name after the waiting card mounts. Sensitivity: a real
  // state reset (selectedTierId → null) would re-render the radio unchecked
  // AND disable "Buscar oponente", so both assertions would fail on the live
  // node.
  it('LC.35 — tier selection survives the waiting-card mount (e2e 03 probe)', async () => {
    setWalletOverrides(CONNECTED);
    // Active entry: amount > 0 and expires ~5 min from now (same shape as LC.32).
    setQueueEntryData([1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 300n, 1, 0]);
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const tier1Radio = screen.getByRole('radio', { name: /1\.00/ });
    // Precondition: no ?tier= pre-selection — the player picks the tier.
    expect(tier1Radio).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(tier1Radio);
    // The waiting card appears once the parsed entry is active.
    const waiting = await screen.findByRole('article', { name: 'Esperando rival…' });
    expect(waiting).toBeVisible();
    // Re-query the live radio: the pre-click node was remounted by the motion
    // mock on the selection re-render (see the pin above).
    const liveTier1Radio = screen.getByRole('radio', { name: /1\.00/ });
    expect(liveTier1Radio).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Buscar oponente' })).toBeEnabled();
  });
});
