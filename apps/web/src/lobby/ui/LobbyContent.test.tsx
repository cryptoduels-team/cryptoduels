/**
 * LobbyContent tests — main lobby page wiring up tier selection +
 * search routing + mock stats loading.
 *
 * After L6: InstantPanel is decorative only (no game cards, no CTA).
 * The SearchButton is in the tier rail. The SkillSelector has its own
 * CTA for chess/pong navigation.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRouter, mockSearchParamGet, mockUseActiveTiers } = vi.hoisted(() => ({
  mockRouter: { push: vi.fn() },
  mockSearchParamGet: vi.fn(),
  mockUseActiveTiers: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => ({ get: mockSearchParamGet }),
}));

vi.mock('@/lobby/hooks/useActiveTiers', () => ({
  useActiveTiers: (...args: unknown[]) => mockUseActiveTiers(...args),
}));

vi.mock('wagmi', () => ({
  usePublicClient: () => null,
  useAccount: () => ({ address: null, isConnected: false }),
  useWriteContract: () => ({}),
}));

import { LobbyContentBody } from '@/lobby/ui/LobbyContentInner';
import { loadWalletWrapper, makeWalletValue } from '@/test/wallet-context';
import type { WalletContextValue } from '@/wallet/context/WalletContext';
import { WalletContext } from '@/wallet/context/WalletContext';

let walletOverrides: Partial<WalletContextValue> = {};

function WalletWrapper({ children }: { children: ReactNode }) {
  return (
    <WalletContext.Provider value={makeWalletValue(walletOverrides)}>
      {children}
    </WalletContext.Provider>
  );
}

import { importWithMockMode, resetMockMode } from '@/test/mock-mode';

beforeEach(() => {
  mockRouter.push.mockReset();
  walletOverrides = {
    isConnected: false,
    openConnectModal: vi.fn(),
    address: null,
    isConnecting: false,
  };
  mockSearchParamGet.mockReturnValue(null);
  mockUseActiveTiers.mockReturnValue({
    inactiveTierIds: new Set<number>(),
    isLoading: false,
    error: null,
  });
});

afterEach(() => {
  vi.clearAllMocks();
  resetMockMode();
});

// === Pure helper: resolveTierParam ===

describe('LobbyContent — resolveTierParam', () => {
  it('LC.1 — searchParam null: NO tier pre-selected', () => {
    mockSearchParamGet.mockReturnValue(null);
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    screen.getAllByRole('radio', { name: /Ganas/ }).forEach((r) => {
      expect(r).toHaveAttribute('aria-checked', 'false');
    });
  });

  it('LC.2 — searchParam "abc" (non-integer): falls back to null', () => {
    mockSearchParamGet.mockReturnValue('abc');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    screen.getAllByRole('radio', { name: /Ganas/ }).forEach((r) => {
      expect(r).toHaveAttribute('aria-checked', 'false');
    });
  });

  it('LC.3 — valid integer matching a tier: that tier is pre-selected', () => {
    mockSearchParamGet.mockReturnValue('1');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const radios = screen.getAllByRole('radio', { name: /Ganas/ });
    const checked = radios.filter((r) => r.getAttribute('aria-checked') === 'true');
    expect(checked).toHaveLength(1);
  });

  it('LC.4 — integer NOT in MOCK_TIERS: falls back to null', () => {
    mockSearchParamGet.mockReturnValue('9999');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    screen.getAllByRole('radio', { name: /Ganas/ }).forEach((r) => {
      expect(r).toHaveAttribute('aria-checked', 'false');
    });
  });
});

// === Initial render contract ===

describe('LobbyContent — initial render', () => {
  it('LC.5 — renders LobbyHead with eyebrow + h1 + subtitle', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elige tu entrada.' }),
    ).toBeInTheDocument();
    expect(screen.getByText('ARENA · TEMPORADA 01')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Un rival real, un bote en escrow y un resultado que puedes verificar. Sin casa, sin trampa.',
      ),
    ).toBeInTheDocument();
  });

  it('LC.6 — renders TierRail radiogroup with 6 cards', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const railGroup = screen.getByRole('radiogroup', { name: /tarifa de entrada/i });
    expect(railGroup.querySelectorAll('[role="radio"]')).toHaveLength(6);
  });

  it('LC.7 — renders InstantPanel with title "Modo instantáneo"', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('heading', { level: 2, name: 'Modo instantáneo' })).toBeInTheDocument();
  });

  it('LC.8 — InstantPanel renders three decorative game chips (no buttons)', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // Chips are <div> elements with role="img", not buttons
    const imgLabels = screen.getAllByRole('img');
    // Three instant games only (Cara o cruz, Dados, Mayor o menor)
    expect(imgLabels.some((el) => el.getAttribute('aria-label') === 'Cara o cruz')).toBe(true);
    expect(imgLabels.some((el) => el.getAttribute('aria-label') === 'Dados')).toBe(true);
    expect(imgLabels.some((el) => el.getAttribute('aria-label') === 'Mayor o menor')).toBe(true);
  });

  it('LC.9 — SkillSelector renders with radio options for Ajedrez/Pong', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('radio', { name: /ajedrez/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /pong/i })).toBeInTheDocument();
  });
});

// === handleSearch routing logic ===

function getCta(screen: typeof import('@testing-library/react').screen): HTMLElement {
  return screen.getByRole('button', { name: /Buscar duelo/ });
}

describe('LobbyContent — handleSearch routing', () => {
  it('LC.10 — !isConnected: click SearchButton calls openConnectModal', () => {
    const openConnectModal = vi.fn();
    walletOverrides = {
      isConnected: false,
      openConnectModal,
      address: null,
      isConnecting: false,
    };
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const cta = getCta(screen);
    fireEvent.click(cta);
    expect(openConnectModal).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('LC.11 — connected + tier=null: SearchButton disabled', () => {
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const cta = getCta(screen);
    expect(cta).toBeDisabled();
    fireEvent.click(cta);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('LC.12 — connected + tier selected: pushes /matchmaking?tier=N', () => {
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    mockSearchParamGet.mockReturnValue('1');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const cta = getCta(screen);
    fireEvent.click(cta);
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
  });

  it('LC.13 — SkillSelector CTA pushes /matchmaking?game=N&tier=N', () => {
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // Select a tier first
    const tierRadios = screen.getAllByRole('radio', { name: /Ganas/ });
    fireEvent.click(tierRadios[0]);
    // Select Ajedrez in skill selector
    const chessRadio = screen.getByRole('radio', { name: /ajedrez/i });
    fireEvent.click(chessRadio);
    // CTA appears
    const skillCta = screen.getByRole('button', { name: /Buscar duelo · Ajedrez/ });
    fireEvent.click(skillCta);
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?game=3&tier=1');
  });
});

// === IS_MOCK_MODE gate ===

describe('LobbyContent — IS_MOCK_MODE gate', () => {
  it('LC.14 — IS_MOCK_MODE=true: session stats rendered', async () => {
    const { LobbyContentBody: MockLobby } = await importWithMockMode<{
      LobbyContentBody: typeof LobbyContentBody;
    }>('@/lobby/ui/LobbyContentInner', true);
    render(<MockLobby />, { wrapper: await loadWalletWrapper(walletOverrides) });
    await waitFor(() => screen.getByText('12'), { timeout: 5000 });
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('LC.15 — IS_MOCK_MODE=false: session stats NOT rendered', async () => {
    const { LobbyContentBody: LiveLobby } = await importWithMockMode<{
      LobbyContentBody: typeof LobbyContentBody;
    }>('@/lobby/ui/LobbyContentInner', false);
    render(<LiveLobby />, { wrapper: await loadWalletWrapper(walletOverrides) });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('GANADAS')).not.toBeInTheDocument();
  });
});

// === Practice CTA ===

describe('LobbyContent — practice mode CTA', () => {
  it('LC.16 — "Practicar sin dinero" link points to /practica', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const practiceLink = screen.getByRole('link', { name: /Practicar sin dinero/i });
    expect(practiceLink).toBeInTheDocument();
    expect(practiceLink).toHaveAttribute('href', '/practica');
  });
});

// === LiveDuelPanel — no data by default ===

describe('LobbyContent — LiveDuelPanel data contract', () => {
  it('LC.17 — no duels data: LiveDuelPanel renders no rows', async () => {
    const { LobbyContentBody: MockLobby } = await importWithMockMode<{
      LobbyContentBody: typeof LobbyContentBody;
    }>('@/lobby/ui/LobbyContentInner', true);
    render(<MockLobby />, { wrapper: await loadWalletWrapper(walletOverrides) });
    await waitFor(() => screen.getByText('12'), { timeout: 5000 });
    expect(screen.queryByRole('list', { name: 'Duelos en vivo' })).not.toBeInTheDocument();
  });
});

// === useActiveTiers guard ===

describe('LobbyContent — inactive tier guard via useActiveTiers', () => {
  it('LC.18 — inactive tiers 4,5,6: aria-disabled="true"', () => {
    mockUseActiveTiers.mockReturnValue({
      inactiveTierIds: new Set([4, 5, 6]),
      isLoading: false,
      error: null,
    });
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const radios = screen.getAllByRole('radio', { name: /Ganas/ });
    expect(radios[3]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[4]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[5]).toHaveAttribute('aria-disabled', 'true');
  });

  it('LC.19 — connected + ?tier=4 (inactive): CTA disabled', () => {
    mockUseActiveTiers.mockReturnValue({
      inactiveTierIds: new Set([4, 5, 6]),
      isLoading: false,
      error: null,
    });
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    mockSearchParamGet.mockReturnValue('4');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const cta = getCta(screen);
    expect(cta).toBeDisabled();
  });
});

// === scheduler.yield regression ===

describe('LobbyContent — scheduler.yield regression', () => {
  it('LC.20 — with scheduler.yield, clicking a tier selects it', async () => {
    vi.stubGlobal('scheduler', {
      yield: vi.fn(() => Promise.resolve()),
    });
    try {
      render(<LobbyContentBody />, { wrapper: WalletWrapper });
      const tierRadios = screen.getAllByRole('radio', { name: /Ganas/ });
      fireEvent.click(tierRadios[0]);
      await waitFor(() => {
        const checked = screen
          .getAllByRole('radio', { name: /Ganas/ })
          .filter((r) => r.getAttribute('aria-checked') === 'true');
        expect(checked).toHaveLength(1);
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('LobbyContent — frame 01 body geometry', () => {
  it('LC.21 — gap 22 and padding [36, 64] as the frame demands', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // Frame 01 Body: gap 22, padding 36 vertical and 64 horizontal. jsdom
    // does no layout, so the classes that carry the contract are what a
    // change has to keep (spec S6: geometry, not copy).
    expect(screen.getByRole('main')).toHaveClass('gap-5.5', 'py-9', 'lg:px-16');
  });
});
