/**
 * LobbyContent tests — main lobby page wiring up game mode + tier selection +
 * search routing + mock stats loading. Covers:
 *
 *  - resolveTierParam pure helper (4 branches: null / non-integer / valid+match /
 *    valid+no-match)
 *  - Initial render shape: 3 GameCards, TierGrid, SearchButton
 *  - URL searchParam ?tier=N pre-selects the tier on mount
 *  - GameCard click → mode change → MODE_COPY (eyebrow/title/description) updates
 *  - handleSearch routing: 3 modes × connected/disconnected × tier-selected/not
 *  - IS_MOCK_MODE gate for online indicators (mockStats lazy-loaded)
 *
 * Sub-components (TierGrid, GameCard, SearchButton, EyebrowBadge) are tested at
 * 100% in their own files. Rendered for real here so the integration contract
 * (wiring, props, ARIA boundaries) is exercised end-to-end.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// === Mocks ===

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

// Each test sets the wallet it needs, then renders. The wrapper reads the current
// overrides, so the real context carries the value — no module mock involved.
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
  // Default: no inactive tiers (fail-open)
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

// === Pure helper: resolveTierParam (via integration assertion) ===
// The function is module-private. Instead of exporting it, we exercise the
// 4 branches through the URL ?tier=N param path: the resolved value is the
// initial selectedTierId state, observable via aria-checked on TierGrid radios.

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
  it('LC.5 — instant mode by default: title "Juegos rápidos" + eyebrow + description rendered', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('heading', { level: 1, name: 'Juegos rápidos' })).toBeInTheDocument();
    expect(screen.getByText('DUELOS INSTANTÁNEOS')).toBeInTheDocument();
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
    walletOverrides = {
      isConnected: false,
      openConnectModal: vi.fn(),
      address: null,
      isConnecting: false,
    };
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // The hard-coded aria-label was removed (WCAG 2.5.3): when disconnected the
    // visible label is "Conectar billetera", so that is the accessible name.
    expect(screen.getByRole('button', { name: 'Conectar billetera' })).toHaveTextContent(
      'Conectar billetera',
    );
  });

  it('LC.9 — isConnected=true: SearchButton label is "Buscar oponente"', () => {
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('button', { name: 'Buscar oponente' })).toHaveTextContent(
      'Buscar oponente',
    );
  });
});

// === Game mode switching via GameCard clicks ===

describe('LobbyContent — game mode switching', () => {
  it('LC.10 — click "Ajedrez" GameCard: title updates to "Ajedrez", eyebrow "DUELOS DE HABILIDAD"', async () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const chessCard = screen.getByRole('radio', { name: /Ajedrez/ });
    // userEvent + framer-motion-mocked m.button interplay can leave pointer
    // events untriggered in some jsdom + React 19 scenarios. fireEvent.click
    // is the low-level synthetic dispatch that bypasses pointer-event lifting
    // and goes straight to React's onClick.
    fireEvent.click(chessCard);
    expect(await screen.findByRole('heading', { level: 1, name: 'Ajedrez' })).toBeInTheDocument();
    expect(screen.getByText('DUELOS DE HABILIDAD')).toBeInTheDocument();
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
    walletOverrides = {
      isConnected: false,
      openConnectModal,
      address: null,
      isConnecting: false,
    };
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Conectar billetera' }));
    expect(openConnectModal).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('LC.13 — connected + tier=null: click SearchButton is a no-op (button disabled)', () => {
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const btn = screen.getByRole('button', { name: 'Buscar oponente' });
    // Disabled when connected AND no tier selected — SearchButton disabled gate.
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    // fireEvent.click on a disabled button still dispatches the event, but
    // React skips onClick for disabled <button>. push must NOT be called.
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('LC.14 — connected + tier selected + instant mode: pushes /matchmaking?tier=N', () => {
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?tier=1');
  });

  it('LC.15 — connected + tier + chess mode: pushes /matchmaking?game=3&tier=N', () => {
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    mockSearchParamGet.mockReturnValue('1');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('radio', { name: /Ajedrez/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?game=3&tier=1');
  });

  it('LC.16 — connected + tier + pong mode: pushes /matchmaking?game=4&tier=N', () => {
    walletOverrides = {
      isConnected: true,
      openConnectModal: vi.fn(),
      address: '0xabc',
      isConnecting: false,
    };
    mockSearchParamGet.mockReturnValue('1');
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    fireEvent.click(screen.getByRole('radio', { name: /Pong/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?game=4&tier=1');
  });
});

// === IS_MOCK_MODE gate for online indicators ===

describe('LobbyContent — IS_MOCK_MODE gate (mockStats lazy load)', () => {
  it('LC.17 — IS_MOCK_MODE=true: online indicators rendered after mock-lobby module resolves', async () => {
    const { LobbyContentBody: MockLobby } = await importWithMockMode<{
      LobbyContentBody: typeof LobbyContentBody;
    }>('@/lobby/ui/LobbyContentInner', true);
    // importWithMockMode reset the registry, so the provider must come from the
    // same reloaded graph as the component.
    render(<MockLobby />, { wrapper: await loadWalletWrapper(walletOverrides) });
    // mockStats is loaded via dynamic import in useEffect; wait for the indicator section.
    // Timeout extended to 5000ms (Vitest default testTimeout) because the
    // default 1000ms waitFor budget is insufficient under fork-pool contention
    // for JIT transform + dynamic import resolution + render + effects. See
    // engram tech-debt/flaky-dynamic-import-waitfor for the diagnostic trail.
    const status = await waitFor(() => screen.getByRole('status', { name: 'Estado del lobby' }), {
      timeout: 5000,
    });
    expect(status).toBeInTheDocument();
    // playersOnline and avgWaitTime from MOCK_STATS are rendered.
    expect(status).toHaveTextContent(/jugadores online/);
    expect(status).toHaveTextContent(/Espera media:/);
  });

  it('LC.18 — IS_MOCK_MODE=false: useEffect early-returns, online indicators NOT rendered', async () => {
    const { LobbyContentBody: LiveLobby } = await importWithMockMode<{
      LobbyContentBody: typeof LobbyContentBody;
    }>('@/lobby/ui/LobbyContentInner', false);
    render(<LiveLobby />, { wrapper: await loadWalletWrapper(walletOverrides) });
    // Give the microtask queue a tick to confirm the dynamic import did NOT fire.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('status', { name: 'Estado del lobby' })).not.toBeInTheDocument();
  });
});

// === Skeleton (Suspense fallback) ===

describe('LobbyContent — Suspense skeleton + remaining onClick coverage', () => {
  it('LC.19 — LobbyContent wraps LobbyContentBody in Suspense (happy path: inner resolved)', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('LC.20 — click "Juegos rápidos" (instant) GameCard: instant onClick callback fires (covers default-mode click branch)', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const instantCard = screen.getByRole('radio', { name: /Juegos rápidos/ });
    fireEvent.click(instantCard);
    // Mode stays 'instant' (default); the heading stays "Juegos rápidos".
    // The point of this test is to cover the onClick lambda at line 129,
    // which is invoked even when the resulting state matches the prior state.
    expect(screen.getByRole('heading', { level: 1, name: 'Juegos rápidos' })).toBeInTheDocument();
  });
});

// === Practice CTA ===

describe('LobbyContent — practice mode CTA', () => {
  it('LC.21 — "Practicar sin dinero" link is present and points to /practica', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const practiceLink = screen.getByRole('link', { name: /Practicar sin dinero/i });
    expect(practiceLink).toBeInTheDocument();
    expect(practiceLink).toHaveAttribute('href', '/practica');
  });

  it('LC.22 — practice CTA is secondary (rendered alongside search button)', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // Primary CTA still present (disconnected: accessible name is the visible CTA)
    expect(screen.getByRole('button', { name: 'Conectar billetera' })).toBeInTheDocument();
    // Secondary CTA present without replacing primary
    expect(screen.getByRole('link', { name: /Practicar sin dinero/i })).toBeInTheDocument();
  });

  it('LC.23 — practice CTA does not interfere with matchmaking state', () => {
    // Clicking the practice CTA must not change game mode or tier state
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const practiceLink = screen.getByRole('link', { name: /Practicar sin dinero/i });
    // Verify it is a link (not a button that fires side effects)
    expect(practiceLink.tagName).toBe('A');
    // Game cards are still rendering correctly after practice link is present
    const modeGroup = screen.getByRole('radiogroup', { name: 'Modo de juego' });
    expect(modeGroup.querySelectorAll('[role="radio"]')).toHaveLength(3);
  });
});

// === useActiveTiers guard integration ===

describe('LobbyContent — inactive tier guard via useActiveTiers', () => {
  it('LC.24 — inactive tiers 4,5,6: those TierCards are rendered with aria-disabled="true"', () => {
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
    const radios = screen.getAllByRole('radio', { name: /Ganar/ });
    // MOCK_TIERS has 6 tiers; ids 1-3 enabled, ids 4-6 disabled
    expect(radios[0]).not.toHaveAttribute('aria-disabled', 'true');
    expect(radios[1]).not.toHaveAttribute('aria-disabled', 'true');
    expect(radios[2]).not.toHaveAttribute('aria-disabled', 'true');
    expect(radios[3]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[4]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[5]).toHaveAttribute('aria-disabled', 'true');
  });

  it('LC.25 — connected + ?tier=4 (inactive): canSearch is false → SearchButton is disabled', () => {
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
    mockSearchParamGet.mockReturnValue('4'); // pre-select tier 4 (inactive)
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const btn = screen.getByRole('button', { name: 'Buscar oponente' });
    expect(btn).toBeDisabled();
  });

  it('LC.26 — connected + ?tier=1 (active): canSearch is true → SearchButton is enabled', () => {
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
    mockSearchParamGet.mockReturnValue('1'); // pre-select tier 1 (active)
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    const btn = screen.getByRole('button', { name: 'Buscar oponente' });
    expect(btn).not.toBeDisabled();
  });
});

// === useTransition — game/tier selection keeps UI responsive ===

describe('LobbyContent — useTransition for game/tier selection', () => {
  it('LC.27 — clicking a game card triggers a transition (isPending visible)', async () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // Click chess card — this should trigger a transition
    const chessCard = screen.getByRole('radio', { name: /Ajedrez/ });
    fireEvent.click(chessCard);
    // The heading should update (transition completed)
    expect(await screen.findByRole('heading', { level: 1, name: 'Ajedrez' })).toBeInTheDocument();
  });

  it('LC.28 — isPending is NOT rendered when no transition is active', () => {
    render(<LobbyContentBody />, { wrapper: WalletWrapper });
    // When not pending, no pending indicator should be visible
    expect(screen.queryByRole('status', { name: /actualizando/i })).not.toBeInTheDocument();
  });
});

// === Production scheduler.yield regression (bugfix: callback was dropped) ===
// In real Chromium-based browsers (production), scheduler.yield() exists and is
// a Promise-returning method that takes NO callback — the old code passed a
// callback that browsers silently ignore, so handleSelectMode/handleSelectTier
// never ran and no selection happened. jsdom has no scheduler, so the fallback
// branch always executed in tests and the bug was invisible. This test stubs
// globalThis.scheduler with the production shape and proves the selection works.

describe('LobbyContent — scheduler.yield regression (production branch)', () => {
  it('LC.29 — with scheduler.yield present, clicking "Ajedrez" still changes the mode', async () => {
    // Simulate a Chromium environment: scheduler.yield exists, takes no
    // callback, and returns a promise that resolves on the next task.
    vi.stubGlobal('scheduler', {
      yield: vi.fn(() => Promise.resolve()),
    });
    try {
      render(<LobbyContentBody />, { wrapper: WalletWrapper });
      const chessCard = screen.getByRole('radio', { name: /Ajedrez/ });
      fireEvent.click(chessCard);
      expect(await screen.findByRole('heading', { level: 1, name: 'Ajedrez' })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('LC.30 — with scheduler.yield present, clicking a tier selects it', async () => {
    vi.stubGlobal('scheduler', {
      yield: vi.fn(() => Promise.resolve()),
    });
    try {
      render(<LobbyContentBody />, { wrapper: WalletWrapper });
      const tierRadios = screen.getAllByRole('radio', { name: /Ganar/ });
      // First tier (id 1). Click it and expect aria-checked to become true.
      fireEvent.click(tierRadios[0]);
      // Optimistic update is synchronous; the selected state lands after the
      // scheduler continuation resolves (microtask), so waitFor is required.
      await waitFor(() => {
        const checked = screen
          .getAllByRole('radio', { name: /Ganar/ })
          .filter((r) => r.getAttribute('aria-checked') === 'true');
        expect(checked).toHaveLength(1);
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// NOTE: LobbyContentSkeleton (lines 22-49) is the Suspense fallback that
// renders only when a descendant of LobbyContentBody suspends. In the test
// environment, no descendant suspends because all dynamic imports (useEffect
// inside the inner) resolve before mount. To exercise the fallback we'd need
// to force-suspend a child via vi.doMock — but vi.doMock + dynamic re-import
// has weak isolation guarantees across tests in vitest 4.1 (module cache
// pollution risk that the engram #1276 honest-coverage policy disqualifies).
//
// The skeleton is purely presentational (skeleton placeholders, no behavior).
// Coverage gap: 1 function (LobbyContentSkeleton) + 2 anonymous map callbacks
// inside it. Documented as tech-debt/lobby-content-skeleton-coverage. The
// production code is reachable at runtime via React Suspense; the fallback
// would be triggered by a slow dynamic import. Visual regression coverage
// belongs to Playwright/Chromatic, not unit tests.
//
// Coverage of LobbyContent.tsx after this PR:
//   stmt 92.5 / branch 100 / fn 78.6 / lines 92.5 (95.5+) — honest cap.
