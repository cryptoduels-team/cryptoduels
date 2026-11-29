/**
 * LobbyContent — core wiring: tier resolution, initial render, game-mode
 * switching and search routing.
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
  setWalletOverrides,
  WalletWrapper,
} from './lobby-content-harness';

import { LobbyContentBody } from '@/lobby/ui/LobbyContentInner';

describe('LobbyContent — resolveTierParam (via ?tier URL load)', () => {
  it('LC.1 — searchParam null: NO tier pre-selected (selectedTierId=null)', () => {
    mockSearchParamGet.mockReturnValue(null);
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const radios = screen.getAllByRole('radio', { name: /Ganar/ });
    radios.forEach((r) => {
      expect(r).toHaveAttribute('aria-checked', 'false');
    });
  });

  it('LC.2 — searchParam "abc" (non-integer): falls back to null, no tier pre-selected', () => {
    mockSearchParamGet.mockReturnValue('abc');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const radios = screen.getAllByRole('radio', { name: /Ganar/ });
    radios.forEach((r) => {
      expect(r).toHaveAttribute('aria-checked', 'false');
    });
  });

  it('LC.3 — searchParam valid integer matching MOCK_TIERS[0].id: that tier is pre-selected', () => {
    // MOCK_TIERS imports lobby-types which exports MOCK_TIERS as a frozen array
    // with id starting at 1. Use id=1 to pre-select the first tier.
    mockSearchParamGet.mockReturnValue('1');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const radios = screen.getAllByRole('radio', { name: /Ganar/ });
    // Exactly one should be checked.
    const checked = radios.filter((r) => r.getAttribute('aria-checked') === 'true');
    expect(checked).toHaveLength(1);
  });

  it('LC.4 — searchParam integer NOT in MOCK_TIERS: falls back to null', () => {
    mockSearchParamGet.mockReturnValue('9999');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const radios = screen.getAllByRole('radio', { name: /Ganar/ });
    radios.forEach((r) => {
      expect(r).toHaveAttribute('aria-checked', 'false');
    });
  });
});

// === Initial render contract ===

describe('LobbyContent — initial render', () => {
  it('LC.5 — instant mode by default: title "Juegos rápidos" + description rendered, no kicker', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('heading', { level: 1, name: 'Juegos rápidos' })).toBeInTheDocument();
    expect(screen.queryByText('DUELOS INSTANTÁNEOS')).not.toBeInTheDocument();
    expect(
      screen.getByText('El juego se asigna al azar al emparejarte. Duelos P2P con USDC.'),
    ).toBeInTheDocument();
  });

  it('LC.6 — 3 GameCards rendered (Juegos rápidos / Ajedrez / Pong) inside the mode radiogroup', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const modeGroup = screen.getByRole('radiogroup', { name: 'Modo de juego' });
    const cards = modeGroup.querySelectorAll('[role="radio"]');
    expect(cards).toHaveLength(3);
  });

  it('LC.7 — TierGrid radiogroup labelled "Selecciona tu tarifa de entrada"', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(
      screen.getByRole('radiogroup', { name: 'Selecciona tu tarifa de entrada' }),
    ).toBeInTheDocument();
  });

  it('LC.8 — isConnected=false: SearchButton label is "Conectar billetera"', () => {
    setWalletOverrides({
      isConnected: false,
      openConnectModal: vi.fn(),
      address: null,
      isConnecting: false,
    });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // The hard-coded aria-label was removed (WCAG 2.5.3): when disconnected the
    // visible label is "Conectar billetera", so that is the accessible name.
    expect(screen.getByRole('button', { name: 'Conectar billetera' })).toHaveTextContent(
      'Conectar billetera',
    );
  });

  it('LC.9 — isConnected=true: SearchButton label is "Buscar oponente"', () => {
    setWalletOverrides({
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('button', { name: 'Buscar oponente' })).toHaveTextContent(
      'Buscar oponente',
    );
  });
});

// === Game mode switching via GameCard clicks ===

describe('LobbyContent — game mode switching', () => {
  it('LC.10 — click "Ajedrez" GameCard: title updates to "Ajedrez", no kicker re-renders', async () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const chessCard = screen.getByRole('radio', { name: /Ajedrez/ });
    // userEvent + framer-motion-mocked m.button interplay can leave pointer
    // events untriggered in some jsdom + React 19 scenarios. fireEvent.click
    // is the low-level synthetic dispatch that bypasses pointer-event lifting
    // and goes straight to React's onClick.
    fireEvent.click(chessCard);
    expect(await screen.findByRole('heading', { level: 1, name: 'Ajedrez' })).toBeInTheDocument();
    expect(screen.queryByText('DUELOS DE HABILIDAD')).not.toBeInTheDocument();
  });

  it('LC.11 — click "Pong" GameCard: title updates to "Pong"', async () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const pongCard = screen.getByRole('radio', { name: /Pong/ });
    fireEvent.click(pongCard);
    expect(await screen.findByRole('heading', { level: 1, name: 'Pong' })).toBeInTheDocument();
  });
});

// === handleSearch routing logic (via fireEvent.click — userEvent+framer-motion
// mock interplay in this integration context leaves pointer events untriggered) ===

describe('LobbyContent — handleSearch routing', () => {
  it('LC.12 — !isConnected: click SearchButton calls openConnectModal, NO router.push', () => {
    const openConnectModal = vi.fn();
    setWalletOverrides({
      isConnected: false,
      openConnectModal,
      address: null,
      isConnecting: false,
    });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Conectar billetera' }));
    expect(openConnectModal).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('LC.13 — connected + tier=null: click SearchButton is a no-op (button disabled)', () => {
    setWalletOverrides({
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    });
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const btn = screen.getByRole('button', { name: 'Buscar oponente' });
    // Disabled when connected AND no tier selected — SearchButton disabled gate.
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    // fireEvent.click on a disabled button still dispatches the event, but
    // React skips onClick for disabled <button>. push must NOT be called.
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('LC.14 — connected + tier selected + live entry + instant mode: pushes /matchmaking?tier=N', () => {
    setWalletOverrides({
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    });
    // ADR-0036 T5: the search gate only opens with a live on-chain entry.
    setQueueEntryData([1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 300n, 1, 0]);
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
  });

  it('LC.15 — connected + tier + live entry + chess mode: pushes /matchmaking?game=3&tier=N', () => {
    setWalletOverrides({
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    });
    setQueueEntryData([1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 300n, 1, 3]);
    mockSearchParamGet.mockReturnValue('1');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('radio', { name: /Ajedrez/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?game=3&tier=1');
  });

  it('LC.16 — connected + tier + live entry + pong mode: pushes /matchmaking?game=4&tier=N', () => {
    setWalletOverrides({
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    });
    setQueueEntryData([1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 300n, 1, 4]);
    mockSearchParamGet.mockReturnValue('1');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('radio', { name: /Pong/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?game=4&tier=1');
  });
});

// === IS_MOCK_MODE gate for online indicators ===
