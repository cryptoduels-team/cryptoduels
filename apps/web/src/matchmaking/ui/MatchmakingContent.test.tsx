/**
 * MatchmakingContent tests — top-level matchmaking router selecting between
 * MockMatchmakingContent (IS_MOCK_MODE=true) and LiveMatchmakingContent
 * (dynamic-imported in live mode).
 *
 * Mock-mode flow is timer-driven: searching (5s) → found → countdown (3s) →
 * push to /duel. Tests use vi.useFakeTimers + act to advance through the
 * state machine deterministically. fireEvent.click pattern (engram #1290) for
 * framer-motion-mocked buttons.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// === Mocks (hoisted) ===

vi.mock('@/shared/hooks/useBatchRnsNames', () => ({
  useBatchRnsNames: vi.fn(({ addresses }) =>
    addresses.map((addr: string) => ({
      address: addr,
      name: null,
      isLoading: false,
      isError: false,
    })),
  ),
  formatRnsDisplay: vi.fn(
    (result: { name: string | null; address: string }) =>
      result.name || `${result.address.slice(0, 6)}...${result.address.slice(-4)}`,
  ),
}));

const { mockRouter, mockSearchParamGet } = vi.hoisted(() => ({
  mockRouter: { push: vi.fn(), replace: vi.fn() },
  mockSearchParamGet: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => ({ get: mockSearchParamGet }),
}));

// next/dynamic mock for LiveMatchmakingContent — returns a stub that renders
// observable text so we can assert the live-mode branch without pulling
// LiveMatchmaking's WebSocket code.
vi.mock('next/dynamic', () => ({
  default: () =>
    function LiveStub() {
      return <div data-testid="live-mm-stub">Live mode</div>;
    },
}));

// Mock cryptoRandomInt to make the random instant-game pick deterministic.
vi.mock('@/shared/lib/random', () => ({
  cryptoRandomInt: vi.fn(() => 0),
}));

// Mock generateRandomKeyHex for deterministic duel URL
vi.mock('@/matchmaking/lib/build-duel-url', () => ({
  generateRandomKeyHex: vi.fn(() => 'abcd1234'),
}));

// useRnsNameForAddress calls tanto-widget → wagmi which needs WagmiProvider.
vi.mock('@/wallet/hooks/useRnsNameForAddress', () => ({
  useRnsNameForAddress: () => ({ data: undefined, isLoading: false }),
}));

import type { MatchmakingContentInner as InnerType } from '@/matchmaking/ui/MatchmakingContentInner';
import { loadWalletWrapper } from '@/test/wallet-context';
import type { WalletContextValue } from '@/wallet/context/WalletContext';

// The suite used to fake useWallet; it now supplies the real context, so the
// component's fallback paths run against the same seam production fills.
let walletOverrides: Partial<WalletContextValue> = {};

let WalletWrapper: Awaited<ReturnType<typeof loadWalletWrapper>>;

import { importWithMockMode, resetMockMode } from '@/test/mock-mode';

let MatchmakingContentInner: typeof InnerType;

/** The component bound to the real IS_MOCK_MODE branch for the given env. */
async function loadMatchmakingContent(mockMode: boolean) {
  ({ MatchmakingContentInner } = await importWithMockMode<{
    MatchmakingContentInner: typeof InnerType;
  }>('@/matchmaking/ui/MatchmakingContentInner', mockMode));
  // importWithMockMode reset the registry: the component now imports a fresh
  // WalletContext, so the provider has to come from that same graph.
  WalletWrapper = await loadWalletWrapper(() => walletOverrides);
}

beforeEach(async () => {
  walletOverrides = {};
  // Load with real timers: a previous test may have left fake ones installed, and
  // the dynamic import inside the loader would then never resolve.
  vi.useRealTimers();
  // Reloading a module graph is the expensive part of this suite. Under the
  // full-suite fork pool it can exceed the 10s default, so the budget is stated
  // here rather than left to luck.
  await loadMatchmakingContent(true);
  mockRouter.push.mockReset();
  mockRouter.replace.mockReset();
  walletOverrides = {
    address: '0xabc1234567890abcdef1234567890abcdef12345',
    balance: '100.00',
    isConnected: true,
    isConnecting: false,
  };
  mockSearchParamGet.mockReturnValue(null);
  vi.useFakeTimers({ shouldAdvanceTime: false });
}, 20_000);

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  resetMockMode();
});

describe('MatchmakingContent — tierId validation', () => {
  it('MMC.1 — tierId=null (no ?tier param): useMountEffect calls replace("/lobby"), DOM returns null', async () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? null : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    // useMountEffect fires synchronously after mount; replace is invoked
    // before the early return short-circuits the render.
    expect(mockRouter.replace).toHaveBeenCalledWith('/lobby');
    // The inner component returns null when tierId is null; no nav rendered.
    expect(
      screen.queryByRole('navigation', { name: 'Navegación matchmaking' }),
    ).not.toBeInTheDocument();
  });
});

describe('MatchmakingContent — IS_MOCK_MODE=true searching phase', () => {
  it('MMC.2 — valid tier: renders MatchmakingNav + ContextPill + SearchingState with Arena', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    expect(screen.getByRole('navigation', { name: 'Navegación matchmaking' })).toBeInTheDocument();
    // Arena inside SearchingState: "Buscando oponente" label
    expect(screen.getByText('Buscando oponente')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Buscando rival…' })).toBeInTheDocument();
  });

  it('MMC.3 — searching phase: hideBalance=true (MatchmakingNav shows "En juego…")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    expect(screen.getByText('En juego…')).toBeInTheDocument();
  });

  it('MMC.4 — ContextPill uses default "Juego aleatorio" when no game preselected', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    expect(screen.getByText('Juego aleatorio')).toBeInTheDocument();
  });
});

describe('MatchmakingContent — skill game preselection', () => {
  it('MMC.5 — ?game=3 (chess, skill): assignedGameId initialized → ContextPill shows game name from start', () => {
    // game=3 is in SKILL_GAME_TYPES; isSkillGame=true → assignedGameId
    // initialized to 3 from the first render (not random).
    mockSearchParamGet.mockImplementation((key) => {
      if (key === 'tier') return '1';
      if (key === 'game') return '3';
      return null;
    });
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    // GAME_META[3].name should appear in the ContextPill — we look for ANY
    // game name that's not the "Juego aleatorio" fallback.
    expect(screen.queryByText('Juego aleatorio')).not.toBeInTheDocument();
  });

  it('MMC.5b — ?game=5 (PPT, retired): the start boundary drops the preselection', () => {
    // Retired games can never start a duel (docs/product/GAMES.md); the
    // matchmaking boundary filters them even when the URL carries the id.
    mockSearchParamGet.mockImplementation((key) => {
      if (key === 'tier') return '1';
      if (key === 'game') return '5';
      return null;
    });
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    // isSkillGame=false → assignedGameId stays null → instant queue decides.
    expect(screen.queryByText('Piedra, papel o tijera')).not.toBeInTheDocument();
  });
});

describe('MatchmakingContent — phase transition (searching → found)', () => {
  it('MMC.6 — advance MOCK_SEARCH_DURATION_MS (5s): phase transitions to "found", FoundState rendered', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    expect(screen.getByText('Buscando oponente')).toBeInTheDocument(); // initial state

    act(() => {
      vi.advanceTimersByTime(5_000);
    });

    expect(
      screen.getByRole('heading', { level: 2, name: 'Rival encontrado.' }),
    ).toBeInTheDocument();
    // SearchingState heading is gone.
    expect(screen.queryByText('Buscando rival…')).not.toBeInTheDocument();
  });
});

describe('MatchmakingContent — found phase countdown', () => {
  it('MMC.7 — countdown decrements with timer: 3 → 2 → 1 (assert via aria-label)', () => {
    // The countdown number is rendered inside a framer-motion m.span (split
    // node), so getByText with a regex won't match across the gap. Query
    // via the role=status aria-label which contains the full sentence.
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });

    act(() => {
      vi.advanceTimersByTime(5_000); // → found, countdown starts at COUNTDOWN_SECONDS (3)
    });
    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 3 segundos' }),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1_000); // 3 → 2
    });
    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 2 segundos' }),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1_000); // 2 → 1
    });
    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 1 segundos' }),
    ).toBeInTheDocument();
  });

  it('MMC.8 — countdown reaches 0: router.push("/duel?game=N&tier=N&k=...")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });

    act(() => {
      vi.advanceTimersByTime(5_000); // → found
      vi.advanceTimersByTime(3_000); // 3 → 0 → push
    });

    expect(mockRouter.push).toHaveBeenCalledWith(
      expect.stringMatching(/^\/duel\?game=\d+&tier=1&k=abcd1234$/),
    );
  });
});

describe('MatchmakingContent — IS_MOCK_MODE=false (live mode)', () => {
  it('MMC.9 — IS_MOCK_MODE=false: LiveMatchmakingContent (dynamic stub) rendered', async () => {
    await loadMatchmakingContent(false);
    mockSearchParamGet.mockReturnValue('1');
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('live-mm-stub')).toHaveTextContent('Live mode');
  });
});

describe('MatchmakingContent — fallback paths', () => {
  it('MMC.10 — useWallet returns no address: playerAddress falls back to MOCK_PLAYER_ADDRESS', () => {
    // Covers the `address ?? MOCK_PLAYER_ADDRESS` fallback branch.
    walletOverrides = {
      address: undefined,
      balance: '0.00',
      isConnected: false,
      isConnecting: false,
    };
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    // Page still renders — SearchingState with arena renders.
    expect(screen.getByText('Buscando oponente')).toBeInTheDocument();
  });

  it('MMC.11b — cancel button during searching phase: router.push("/lobby")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    // SearchingState renders a cancel button (m.button + framer-motion). Use
    // fireEvent.click per engram #1290 — userEvent fails with framer-motion mock.
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar búsqueda y volver al lobby' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });

  it('MMC.11 — invalid game param (?game=999): isSkillGame=false → assignedGameId stays null until found', () => {
    // game=999 is NOT a registered game; validateGameId returns null;
    // isSkillGame=false; assignedGameId initial = null.
    mockSearchParamGet.mockImplementation((key) => {
      if (key === 'tier') return '1';
      if (key === 'game') return '999';
      return null;
    });
    render(<MatchmakingContentInner />, { wrapper: WalletWrapper });
    // ContextPill shows the random-game fallback (no preselection).
    expect(screen.getByText('Juego aleatorio')).toBeInTheDocument();
  });
});
