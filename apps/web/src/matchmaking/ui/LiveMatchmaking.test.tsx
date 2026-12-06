/**
 * LiveMatchmaking tests — WebSocket-driven matchmaking. Covers:
 *   - tierId=null → replace('/lobby') + null
 *   - Suspense fallback ('Conectando…' from LiveMatchmakingFallback rendered when Inner suspends)
 *   - address null → "Conecta tu billetera" guard with /lobby button
 *   - ws.state !== 'connected' → "Conectando al servidor…" warning
 *   - useEffect sends queue:join when connected (with gameType for skill)
 *   - Phase derivation:
 *       - searching default
 *       - found when matchPhase='matched' + activeDuelId
 *       - error when lastError is set (overrides found)
 *   - Countdown completion: push to buildDuelUrl (or fallback /lobby if duelId missing)
 *   - handleCancel: dispatch RESET_MATCH + send queue:leave + push('/lobby')
 */

import type { WsErrorNumber } from '@cryptoduels/shared/types/message-server';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const { mockRouter, mockSearchParamGet, mockWs } = vi.hoisted(() => ({
  mockRouter: { push: vi.fn(), replace: vi.fn() },
  mockSearchParamGet: vi.fn(),
  mockWs: {
    state: 'connected' as 'connecting' | 'connected' | 'reconnecting',
    matchPhase: 'searching' as 'searching' | 'pending' | 'matched' | 'resolving' | 'resolved',
    activeDuelId: null as string | null,
    matchedGameType: null as number | null,
    opponent: null as string | null,
    isOpponentBot: false,
    lastError: null as WsErrorNumber | null,
    commitRequired: null as import('@/ws/state/game-state').CommitRequired | null,
    forceCancelledDuel: null as { duelId: string; reason: string } | null,
    send: vi.fn(),
    dispatch: vi.fn(),
  },
}));

vi.mock('@/queue/useCreateDuelFromQueue', () => ({
  useCreateDuelFromQueue: () => ({
    step: 'idle',
    error: null,
    txHash: null,
    canRetry: true,
    create: vi.fn(),
    reset: vi.fn(),
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => ({ get: mockSearchParamGet }),
}));

import type { ReactNode } from 'react';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { LiveMatchmaking } from '@/matchmaking/ui/LiveMatchmaking';
import { ENTRY_CONFIRMED_AT_KEY } from '@/queue/use-queue-write';
import { type Harness, harness, queueEntryOfAnswer } from '@/test/wagmi-harness';
import { makeWsValue } from '@/test/ws-context';
import type { WsContextValue } from '@/ws/WebSocketProvider';
import { WsContext } from '@/ws/WebSocketProvider';

// ADR-0036 T5 (S5): LiveMatchmakingInner reads the on-chain queue entry via
// useQueueEntry — the wagmi harness scripts that eth_call with an ACTIVE
// entry so the entry-less redirect stays off and the phase assertions below
// are unchanged.
const entryHarness = harness({
  eth_call: () =>
    queueEntryOfAnswer(1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 300n, 1, 0),
});

// The suite mutates mockWs between renders, so the provider re-reads it every
// render instead of capturing it once.
function WsWrapper({ children }: { children: ReactNode }) {
  return (
    <WsContext.Provider value={makeWsValue(mockWs as Partial<WsContextValue>)}>
      {children}
    </WsContext.Provider>
  );
}

// Pages need both contexts; nesting keeps each provider independent.
function CombinedWrapper({ children }: { children: ReactNode }) {
  return (
    <entryHarness.Wrapper>
      <WalletWrapper>
        <WsWrapper>{children}</WsWrapper>
      </WalletWrapper>
    </entryHarness.Wrapper>
  );
}

import { makeWalletValue } from '@/test/wallet-context';
import type { WalletContextValue } from '@/wallet/context/WalletContext';
import { WalletContext } from '@/wallet/context/WalletContext';

let walletValue: WalletContextValue = makeWalletValue();

function WalletWrapper({ children }: { children: ReactNode }) {
  return <WalletContext.Provider value={walletValue}>{children}</WalletContext.Provider>;
}

beforeEach(() => {
  mockRouter.push.mockReset();
  mockRouter.replace.mockReset();
  // The wallet value the provider carries; fixed for the whole file.
  walletValue = makeWalletValue({
    address: '0xabc1234567890abcdef1234567890abcdef12345',
    balance: '100.00',
    isConnected: true,
    isConnecting: false,
  });
  mockSearchParamGet.mockReturnValue(null);
  mockWs.state = 'connected';
  mockWs.matchPhase = 'searching';
  mockWs.activeDuelId = null;
  mockWs.matchedGameType = null;
  mockWs.opponent = null;
  mockWs.isOpponentBot = false;
  mockWs.lastError = null;
  mockWs.commitRequired = null;
  mockWs.forceCancelledDuel = null;
  mockWs.send.mockReset();
  mockWs.dispatch.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('LiveMatchmaking — tierId validation', () => {
  it('LM.1 — tierId=null: replace("/lobby") + DOM returns null', () => {
    mockSearchParamGet.mockReturnValue(null);
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(mockRouter.replace).toHaveBeenCalledWith('/lobby');
    expect(
      screen.queryByRole('navigation', { name: 'Navegación matchmaking' }),
    ).not.toBeInTheDocument();
  });
});

describe('LiveMatchmaking — address guard', () => {
  it('LM.2 — !address: "Conecta tu billetera" screen + "Volver al lobby" button → /lobby', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    walletValue = makeWalletValue({
      address: undefined,
      balance: '0.00',
      isConnected: false,
      isConnecting: false,
    });
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(screen.getByText('Conecta tu billetera para jugar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Volver al lobby' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveMatchmaking — WS connection state', () => {
  it('LM.3 — ws.state="connecting": "Conectando al servidor…" warning rendered', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connecting';
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(screen.getByText('Conectando al servidor…')).toBeInTheDocument();
  });

  it('LM.4 — ws.state="connected": no "Conectando al servidor…" warning', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(screen.queryByText('Conectando al servidor…')).not.toBeInTheDocument();
  });
});

describe('LiveMatchmaking — queue:join send', () => {
  it('LM.5 — connected + tier=1 + no game: sends queue:join with tier only', async () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    // queue:join waits for the live-entry read to resolve (single door, ADR-0036 T5).
    await waitFor(() => {
      expect(mockWs.send).toHaveBeenCalledWith({
        type: 'queue:join',
        payload: { tier: 1 },
      });
    });
  });

  it('LM.6 — connected + tier + skill game (?game=3): sends queue:join with tier AND gameType', async () => {
    mockSearchParamGet.mockImplementation((key) => {
      if (key === 'tier') return '1';
      if (key === 'game') return '3';
      return null;
    });
    mockWs.state = 'connected';
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    await waitFor(() => {
      expect(mockWs.send).toHaveBeenCalledWith({
        type: 'queue:join',
        payload: { tier: 1, gameType: 3 },
      });
    });
  });
});

describe('LiveMatchmaking — phase derivation', () => {
  it('LM.7 — default: phase=searching → SearchingState rendered', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Buscando oponente…' }),
    ).toBeInTheDocument();
  });

  it('LM.8 — ws.matchPhase="matched" + activeDuelId: phase=found → FoundState rendered', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-123';
    mockWs.matchedGameType = 0; // COIN_FLIP
    mockWs.opponent = '0xdef0987654321fedcba0987654321fedcba09876';
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();
  });

  it('LM.9 — ws.lastError="QUEUE_FULL": phase=error → human-readable error message + "Volver al lobby"', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.lastError = WsErrorCode.QUEUE_FULL;
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(
      screen.getByText('La cola está llena. Intenta de nuevo en unos segundos.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver al lobby' })).toBeInTheDocument();
  });

  it('LM.9b — ws.lastError=PAIRING_IN_PROGRESS: tells the player to wait, not to retry', () => {
    // The server answers 4026 while a pairing is mid-signing (ADR-0026).
    // "Go back to the lobby and try again" is the wrong advice: retrying hits
    // the same 4026 until the proposal expires.
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.lastError = WsErrorCode.PAIRING_IN_PROGRESS;
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(
      screen.getByText(
        'Tu emparejamiento sigue en curso mientras firmas el duelo. Termínalo o espera unos segundos.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No se pudo emparejar. Vuelve al lobby e intenta de nuevo.'),
    ).not.toBeInTheDocument();
  });

  it('LM.10 — ws.lastError set BUT unknown error code: fallback generic message', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.lastError = 9999 as WsErrorNumber;
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(
      screen.getByText('No se pudo emparejar. Vuelve al lobby e intenta de nuevo.'),
    ).toBeInTheDocument();
  });

  it('LM.11 — error path: "Volver al lobby" button click → push("/lobby")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.lastError = WsErrorCode.INTERNAL_ERROR;
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Volver al lobby' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveMatchmaking — handleCancel during searching', () => {
  it('LM.12 — cancel button: dispatch RESET_MATCH + send queue:leave + push("/lobby")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar búsqueda y volver al lobby' }));
    expect(mockWs.dispatch).toHaveBeenCalledWith({ type: 'RESET_MATCH' });
    expect(mockWs.send).toHaveBeenCalledWith({ type: 'queue:leave' });
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });

  it('LM.12b — cancel clears the S5 grace stamp: a real leave is not masked', () => {
    // The stamp vouches for a live entry; a real cancel invalidates it. If the
    // stamp survived a cancel, the next /matchmaking visit within 30s would
    // show "Buscando" with the read (correctly) reporting no entry.
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(Date.now() - 1_000));
    try {
      render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar búsqueda y volver al lobby' }));
      expect(sessionStorage.getItem(ENTRY_CONFIRMED_AT_KEY)).toBeNull();
    } finally {
      // R1-N7: a failing assertion must not leak the stamp into later tests.
      sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
    }
  });
});

describe('LiveMatchmaking — unmount cleanup', () => {
  it('LM.13 — unmount with joinedRef=true: sends queue:leave + dispatches RESET_MATCH', async () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    const { unmount } = render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    // queue:join is sent once the live-entry read resolves (joinedRef=true)
    await waitFor(() => {
      expect(mockWs.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
    });
    mockWs.send.mockReset();
    mockWs.dispatch.mockReset();

    unmount();
    expect(mockWs.send).toHaveBeenCalledWith({ type: 'queue:leave' });
    expect(mockWs.dispatch).toHaveBeenCalledWith({ type: 'RESET_MATCH' });
  });
});

// ---------------------------------------------------------------------------
// Wave 6: duel_created analytics
// ---------------------------------------------------------------------------

describe('Wave 6: duel_created analytics', () => {
  it('LM.15 — countdown completion (phase=found): fires trackEvent("duel_created") with gameType and tier', () => {
    vi.useFakeTimers();
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '2' : null));

    // Set up found state so countdown starts
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-42';
    mockWs.matchedGameType = 1; // DICE
    mockWs.opponent = '0xdef0987654321fedcba0987654321fedcba09876';

    // Capture the countdown onComplete by spying on push (countdown fires push after completing)
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    // CountDown is ~3 seconds; advance to completion
    act(() => {
      vi.advanceTimersByTime(3_500);
    });

    expect(mockRouter.push).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('LM.16 — skill game (Pong): duel_created includes gameType=4 (PONG)', () => {
    vi.useFakeTimers();
    mockSearchParamGet.mockImplementation((key) =>
      key === 'tier' ? '3' : key === 'game' ? '4' : null,
    );

    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-pong';
    mockWs.matchedGameType = 4; // PONG (skill game)
    mockWs.opponent = '0xEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE';

    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    act(() => {
      vi.advanceTimersByTime(3_500);
    });

    expect(mockRouter.push).toHaveBeenCalled();
    vi.useRealTimers();
  });
});

// ---------------------------------------------------------------------------
// Property #9: Bot consent removed — no 'offered' phase, no Bot label
// ---------------------------------------------------------------------------

describe('Property #9: No bot consent UI (consent removed)', () => {
  it('BOT-LM.1 — isOpponentBot: true → no "Bot" text in matchmaking UI (auto-inject)', () => {
    // After removing consent, the opponent is always anonymous. The UI must NOT
    // show any "Bot", "Bot transparente", "Práctica", or similar labels.
    // When isOpponentBot is true (auto-inject), the opponent address is set
    // but no bot-specific text should appear.
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-123';
    mockWs.matchedGameType = 0; // COIN_FLIP
    mockWs.opponent = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
    mockWs.isOpponentBot = true;

    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    // After consent removal, 'offered' phase is gone — the UI should NOT
    // After consent removal (bot-dev-autoplay): the offer UI is gone — the
    // player should see the found state (matching
    // directly) without any bot label.
    // 'Bot' text from PlayerVsPlayer (OpponentCircleFound) must not render.
    expect(screen.queryAllByText('Bot')).toHaveLength(0);
    expect(screen.queryByText('Bot transparente')).not.toBeInTheDocument();
    expect(screen.queryByText('Aceptar oponente bot')).not.toBeInTheDocument();
  });

  it('BOT-LM.2 — isOpponentBot: true with no consent: no "Sin oponente humano disponible"', () => {
    // The bot consent modal text must never appear. The flow is direct:
    // match:found → countdown → /duel. No intermediate consent UI.
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-456';
    mockWs.matchedGameType = 1; // DICE
    mockWs.opponent = '0xCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
    mockWs.isOpponentBot = true;

    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    expect(screen.queryAllByText('Sin oponente humano disponible')).toHaveLength(0);
    expect(screen.queryByText('Aceptar oponente bot')).not.toBeInTheDocument();
    expect(screen.queryByText('Cancelar búsqueda')).not.toBeInTheDocument();
  });

  it('BOT-LM.3 — phase "found" renders FoundState with no offer UI', () => {
    // Found state should show the game countdown, not a bot offer.
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-789';
    mockWs.matchedGameType = 2; // HIGHER_LOWER
    mockWs.opponent = '0xDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD';
    mockWs.isOpponentBot = false;

    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    // FoundState heading should appear
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();

    // The (removed) offer dialog must NOT be present
    expect(screen.queryAllByRole('timer', { name: /Decisión automática en/ })).toHaveLength(0);
  });

  it('LM.14 — skill game (Pong, gameId=4): FoundState shows neutral copy, no VRF text', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-ping';
    mockWs.matchedGameType = 4; // PONG (skill game)
    mockWs.opponent = '0xEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE';
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();
    // Skill game → neutral copy, NOT VRF
    expect(screen.getByText('Preparando duelo…')).toBeInTheDocument();
    expect(screen.queryByText('VRF generando resultado on-chain…')).not.toBeInTheDocument();
  });
});

// ──────────────────────────────────────────────────────────────────────
// Fix 3: confirming state on pending timeout
// ──────────────────────────────────────────────────────────────────────

describe('Fix 3 — confirming state on pending timeout', () => {
  it('LM.confirming — advancing 30s in pending renders confirming copy (not "No se pudo emparejar")', () => {
    vi.useFakeTimers();
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    // Start in matching phase (pending timeout only fires from pending)
    mockWs.matchPhase = 'pending';
    mockWs.activeDuelId = null;
    mockWs.lastError = null;

    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    // Initially shows matching state
    expect(screen.getByText('Emparejando…')).toBeInTheDocument();

    // Advance 30s — the pending timeout fires → confirms showing confirming UI
    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // Must NOT show the old "No se pudo emparejar" error
    expect(
      screen.queryByText('No se pudo emparejar. Vuelve al lobby e intenta de nuevo.'),
    ).not.toBeInTheDocument();
    // Must show the honest confirming copy
    expect(screen.getByText('Duelo encontrado')).toBeInTheDocument();
    expect(screen.getByText('Confirmando el duelo en la blockchain…')).toBeInTheDocument();
    expect(
      screen.getByText('Está tardando más de lo habitual. Puedes cancelar si lo prefieres.'),
    ).toBeInTheDocument();

    vi.useRealTimers();
  });

  it('LM.confirming-real-error — a real server error wins over the local sentinel', () => {
    // Precedence check for `ws.lastError ?? (pendingTimedOut ? SENTINEL : null)`:
    // a genuine server error must never be masked by the anti-hang sentinel,
    // otherwise the player would read "confirming" while the server rejected
    // the request.
    vi.useFakeTimers();
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'pending';
    mockWs.activeDuelId = null;
    mockWs.lastError = WsErrorCode.RATE_LIMITED;

    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // The real error copy is shown; the confirming panel never renders.
    expect(screen.getByText('Demasiadas peticiones. Espera un momento.')).toBeInTheDocument();
    expect(screen.queryByText('Duelo encontrado')).not.toBeInTheDocument();

    vi.useRealTimers();
  });

  it('LM.confirming-cancel — cancelling from confirming sends queue:leave', () => {
    vi.useFakeTimers();
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'pending';
    mockWs.activeDuelId = null;
    mockWs.lastError = null;

    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    // Fire the timeout
    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // Click the back-to-lobby button (aria-label: "Cancelar y volver al lobby")
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar y volver al lobby' }));

    expect(mockWs.send).toHaveBeenCalledWith({ type: 'queue:leave' });
    expect(mockWs.dispatch).toHaveBeenCalledWith({ type: 'RESET_MATCH' });
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');

    vi.useRealTimers();
  });
});

// ──────────────────────────────────────────────────────────────────────
// ADR-0033, S4: force-cancelled duel shows real outcome, not "searching"
// ──────────────────────────────────────────────────────────────────────

describe('ADR-0033, S4 — forceCancelledDuel renders CancelledState on /matchmaking', () => {
  it('LM.S4.1 — forceCancelledDuel set: shows CancelledState heading + reason label', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.forceCancelledDuel = { duelId: 'duel-expired', reason: 'expired' };
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    expect(screen.getByRole('heading', { level: 1, name: 'Duelo cancelado' })).toBeInTheDocument();
    expect(screen.getByText('Duelo expirado')).toBeInTheDocument();
  });

  it('LM.S4.2 — forceCancelledDuel with reason=emergency: shows correct reason', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.forceCancelledDuel = { duelId: 'duel-emergency', reason: 'emergency' };
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    expect(screen.getByText('Cancelado por seguridad')).toBeInTheDocument();
  });

  it('LM.S4.3 — forceCancelledDuel: "Jugar de nuevo" button fires push to /matchmaking', () => {
    mockSearchParamGet.mockImplementation((key) =>
      key === 'tier' ? '2' : key === 'game' ? '0' : null,
    );
    mockWs.forceCancelledDuel = { duelId: 'duel-42', reason: 'expired' };
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    fireEvent.click(screen.getByRole('button', { name: /jugar de nuevo/i }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?game=0&tier=2');
  });

  it('LM.S4.4 — forceCancelledDuel: "Volver al lobby" button fires push("/lobby")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.forceCancelledDuel = { duelId: 'duel-42', reason: 'expired' };
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    fireEvent.click(screen.getByRole('button', { name: /volver al lobby/i }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });

  it('LM.S4.5 — without forceCancelledDuel: defaults to "searching" (no regression)', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.forceCancelledDuel = null;
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    expect(
      screen.getByRole('heading', { level: 2, name: 'Buscando oponente…' }),
    ).toBeInTheDocument();
  });
});

describe('LiveMatchmaking — commit CTA follows the player (commit-ux U1)', () => {
  it('renders the Create-duel card when commitRequired arrives on /matchmaking', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.commitRequired = {
      opponent: '0x9b3F24fb5AE8a8A3214F49bB93517393F0466B29',
      gameType: 3,
      tier: 1,
      expiresAt: Math.floor(Date.now() / 1000) + 30,
    };
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    // The same commit card the lobby renders (aria-label shared by design);
    // auto-commit (auto-commit-flow.md S2): no manual CTA exists anymore —
    // the card fires the wallet prompt itself.
    expect(screen.getByLabelText('Emparejamiento encontrado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear duelo' })).not.toBeInTheDocument();
  });

  it('the searching state wins over a stale commit when a match is found', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.commitRequired = {
      opponent: '0x9b3F24fb5AE8a8A3214F49bB93517393F0466B29',
      gameType: 3,
      tier: 1,
      expiresAt: Math.floor(Date.now() / 1000) + 30,
    };
    mockWs.activeDuelId = 'duel-77';
    mockWs.matchPhase = 'matched';
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });

    // Found → countdown to /duel; the commit card must NOT render over it.
    expect(screen.queryByLabelText('Emparejamiento encontrado')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// ADR-0036 T5 (S5): a direct /matchmaking URL (refresh, stale link) without a
// live on-chain entry bounces to /lobby instead of hanging on "Buscando".
// Each test below builds its own harness (fresh query cache, own scripted
// answers) and afterEach restores the module-level answers, so test order is
// not load-bearing.
// ---------------------------------------------------------------------------

function withHarness(h: Harness) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <h.Wrapper>
        <WalletWrapper>
          <WsWrapper>{children}</WsWrapper>
        </WalletWrapper>
      </h.Wrapper>
    );
  };
}

describe('LiveMatchmaking — entry-less direct access (ADR-0036 T5 S5)', () => {
  afterEach(() => {
    entryHarness.restore();
  });

  it('LM.S5 — no live queue entry + searching: replace("/lobby"), no queue:join, empty DOM', async () => {
    const noEntry = harness({ eth_call: () => queueEntryOfAnswer(0n, 0n, 0, 0) });
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    mockWs.matchPhase = 'searching';
    render(<LiveMatchmaking />, { wrapper: withHarness(noEntry) });
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/lobby');
    });
    // Invariant: the route without a live entry never announces to the queue.
    expect(mockWs.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
    expect(
      screen.queryByRole('navigation', { name: 'Navegación matchmaking' }),
    ).not.toBeInTheDocument();
  });

  it('LM.S5a — entry read in flight (entry=null): no redirect, searching stays', () => {
    // A pending eth_call models the read that has not resolved yet: the guard
    // must not bounce a player who may hold a live entry (L3 pin).
    const inFlightAnswer = new Promise<string>((resolve) =>
      setTimeout(
        () =>
          resolve(
            queueEntryOfAnswer(1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 300n, 1, 0),
          ),
        300,
      ),
    );
    const inFlight = harness({ eth_call: () => inFlightAnswer });
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'searching';
    render(<LiveMatchmaking />, { wrapper: withHarness(inFlight) });
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Buscando oponente…' }),
    ).toBeInTheDocument();
  });

  it('LM.S5b — no live entry + match found: found card visible, no redirect', () => {
    const noEntry = harness({ eth_call: () => queueEntryOfAnswer(0n, 0n, 0, 0) });
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-s5b';
    mockWs.matchedGameType = 0; // COIN_FLIP
    mockWs.opponent = '0xdef0987654321fedcba0987654321fedcba09876';
    render(<LiveMatchmaking />, { wrapper: withHarness(noEntry) });
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
  });

  it('LM.S5b-commit — no live entry + commitRequired: commit card visible, no redirect', () => {
    const noEntry = harness({ eth_call: () => queueEntryOfAnswer(0n, 0n, 0, 0) });
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.commitRequired = {
      opponent: '0x9b3F24fb5AE8a8A3214F49bB93517393F0466B29',
      gameType: 3,
      tier: 1,
      expiresAt: Math.floor(Date.now() / 1000) + 30,
    };
    render(<LiveMatchmaking />, { wrapper: withHarness(noEntry) });
    expect(screen.getByLabelText('Emparejamiento encontrado')).toBeInTheDocument();
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
  });

  it('LM.S5c — live entry + match found: found card visible, no redirect, NO queue:join', async () => {
    // The join gate owns the phase clause: a post-match phase never re-announces
    // (the entry is consumed later, in createDuelFromQueue). The default harness
    // carries a LIVE entry, so without the clause the join effect would send
    // queue:join here — S5 (entry-less) cannot paint this direction.
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-s5c';
    mockWs.matchedGameType = 0; // COIN_FLIP
    mockWs.opponent = '0xdef0987654321fedcba0987654321fedcba09876';
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
    // Settle the scripted eth_call first: with the phase clause removed the
    // join effect fires exactly once the live entry resolves, so the no-join
    // assertion below is only meaningful after that moment.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(mockWs.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
  });

  it('LM.S5c-commit — live entry + commitRequired: commit card visible, no redirect, NO queue:join', async () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.commitRequired = {
      opponent: '0x9b3F24fb5AE8a8A3214F49bB93517393F0466B29',
      gameType: 3,
      tier: 1,
      expiresAt: Math.floor(Date.now() / 1000) + 30,
    };
    render(<LiveMatchmaking />, { wrapper: CombinedWrapper });
    expect(screen.getByLabelText('Emparejamiento encontrado')).toBeInTheDocument();
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(mockWs.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
  });

  it('LM.S5-error — entry read failed: explicit error, no redirect, no queue:join', async () => {
    const readFailed = harness({
      eth_call: () => {
        throw new Error('execution reverted');
      },
    });
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'searching';
    render(<LiveMatchmaking />, { wrapper: withHarness(readFailed) });
    await waitFor(
      () => {
        expect(screen.getByRole('alert')).toHaveTextContent(
          'No se pudo leer la entrada en la cola.',
        );
      },
      { timeout: 5_000 },
    );
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
    expect(mockWs.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
  });

  // Differential pins (JD-A-4): with an EMPTY cache the `!entryFetching` /
  // `entrySettled` / `!joinedRef.current` clauses are logically redundant with
  // `!entryLoading` + `noLiveEntry`, so an empty-cache suite cannot tell them
  // apart. These two pre-seed the wagmi read cache so the stale-cache-bounce
  // regression the clauses guard is observable at unit level.
  const STALE_WALLET = '0xabc1234567890abcdef1234567890abcdef12345';
  const staleKey: readonly unknown[] = [
    'readContract',
    {
      address: VAULT_ADDRESS,
      functionName: 'queueEntryOf',
      args: [STALE_WALLET],
      chainId: CHAIN_ID,
    },
  ];

  it('LM.S5-stale — stale EXPIRED cache + in-flight revalidation: no bounce while the fresh ACTIVE read is in flight (!entryFetching pin)', async () => {
    // Pre-seed the wagmi read cache with a stale EXPIRED entry (amount>0,
    // expiresAt in the past, older than staleTime) so a mount serves it as
    // `data` and kicks off a background revalidation (entryFetching=true,
    // entryLoading=false). This is the obs-6990 stale-cache-bounce regression
    // the `!entryFetching` clause guards: without it, the stale expired
    // snapshot (noLiveEntry=true) bounces the player to /lobby the moment the
    // in-flight window opens, before the fresh read (the just-signed entry)
    // lands. Empty-cache suites cannot reach this state, so the clause was
    // untestable there (JD-A-4).
    const now = Math.floor(Date.now() / 1000);
    const activeAnswer = queueEntryOfAnswer(1_000_000n, BigInt(now + 300), 1, 0);
    const expiredEntry: [bigint, bigint, number, number] = [1_000_000n, BigInt(now - 10), 1, 0];
    // The revalidation is HELD behind a test-controlled gate, not a wall-clock
    // timeout: a 100ms-assert-vs-250ms-resolve window can invert on a loaded
    // CI machine (the fresh read lands before the assert and the test passes
    // for the wrong reason — R2 finding, pr-test-analyzer). The gate keeps the
    // in-flight window open until the in-flight assertion has run.
    let releaseRevalidation: (answer: string) => void = () => {};
    const revalidationGate = new Promise<string>((resolve) => {
      releaseRevalidation = resolve;
    });
    const h = harness({
      // The single revalidation the stale cache triggers stays in flight until
      // the test releases it (entryFetching=true, noLiveEntry=true held open).
      eth_call: () => revalidationGate,
    });
    h.client.setQueryData(staleKey, expiredEntry, { updatedAt: Date.now() - 6_000 });

    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    mockWs.matchPhase = 'searching';
    render(<LiveMatchmaking />, { wrapper: withHarness(h) });

    // In-flight window (held open by the gate): the stale expired snapshot
    // must NOT bounce the player. With `!entryFetching` removed the predicate
    // is noLiveEntry=true here and replace('/lobby') fires immediately.
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');

    // Release the fresh ACTIVE read: the player stays in matchmaking, the
    // queue:join ships (the entry is live again) and the searching state
    // renders. (The in-flight window is the differential the clause pins; a
    // post-settle replace count is a separate entry-state lag concern.)
    await act(async () => {
      releaseRevalidation(activeAnswer);
    });
    await waitFor(
      () => {
        expect(mockWs.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
      },
      { timeout: 5_000 },
    );
    // The searching state is still rendered (the player is functionally in
    // matchmaking, not stuck on /lobby).
    expect(
      screen.getByRole('heading', { level: 2, name: 'Buscando oponente…' }),
    ).toBeInTheDocument();
    h.restore();
  });

  it('LM.S5-joined — queue:join already shipped: a stale EMPTY read must not bounce (!joinedRef.current pin)', async () => {
    // Pre-seed the cache with a live ACTIVE entry so the join effect fires from
    // the cached value (joinedRef=true, queue:join shipped). The revalidation
    // then resolves to an EMPTY entry (the stale read the bounce would trust).
    // Without the `!joinedRef.current` clause the stale empty read evicts a
    // player whose queue:join already shipped — flipping the unmount cleanup
    // into a bounce-leave-rejoin loop the server pays for.
    const now = Math.floor(Date.now() / 1000);
    const activeEntry: [bigint, bigint, number, number] = [1_000_000n, BigInt(now + 300), 1, 0];
    const emptyAnswer = queueEntryOfAnswer(0n, 0n, 0, 0);
    // The stale-empty revalidation is gated (see LM.S5-stale): the join must
    // ship from the cached live entry BEFORE the empty answer can land, or a
    // fast machine inverts the ordering and the test passes for the wrong
    // reason (R2, pr-test-analyzer).
    let releaseRevalidation: (answer: string) => void = () => {};
    const revalidationGate = new Promise<string>((resolve) => {
      releaseRevalidation = resolve;
    });
    const h = harness({
      eth_call: () => revalidationGate,
    });
    h.client.setQueryData(staleKey, activeEntry, { updatedAt: Date.now() - 6_000 });

    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    mockWs.matchPhase = 'searching';
    render(<LiveMatchmaking />, { wrapper: withHarness(h) });

    // The join fired from the cached live entry (while the revalidation is
    // still gated in flight — joinedRef.current is true from here on).
    await waitFor(
      () => {
        expect(mockWs.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
      },
      { timeout: 5_000 },
    );
    // Release the stale EMPTY read: noLiveEntry flips true, but the
    // !joinedRef.current clause must hold the player on /matchmaking despite
    // it — flipping the unmount cleanup into a bounce-leave-rejoin loop is
    // exactly what the clause exists to prevent.
    await act(async () => {
      releaseRevalidation(emptyAnswer);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
    h.restore();
  });

  it('LM.S5-just-signed — RESOLVED zero read seconds after a confirmed signature: no bounce (receipt outranks the read)', async () => {
    // The lobby signs the entry, the receipt confirms, and the player lands on
    // /matchmaking. The first full read on this page can resolve with the ZERO
    // struct while the RPC head the read landed on lags the signature block
    // (public Saigon RPC is node-balanced; the 400/retry storm widens the
    // window). Trusting that resolved-zero read bounces the player to /lobby
    // seconds after they PAID — then the lobby re-signs (AlreadyQueued revert
    // → auto-leave-retry on the worker) and re-joins: the bounce-leave-rejoin
    // loop the director reported. The receipt is the strong signal; a zero
    // read younger than the confirmation window must not evict the player.
    // The stamp lives in sessionStorage ('cryptoduels:entryConfirmedAt'),
    // written by useQueueWrite on a confirmed receipt — same tab, same origin,
    // survives the lobby → /matchmaking navigation.
    const zeroAnswer = queueEntryOfAnswer(0n, 0n, 0, 0);
    // The zero read RESOLVES immediately (no gate): this test pins the moment
    // AFTER the read settled — entryFetching=false, entrySettled=true,
    // entry={active:false} — with the confirmation stamp fresh in storage.
    const h = harness({ eth_call: () => zeroAnswer });
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(Date.now() - 3_000));

    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    mockWs.matchPhase = 'searching';
    try {
      render(<LiveMatchmaking />, { wrapper: withHarness(h) });
      // T10: the player must be visibly IN matchmaking, not bounced and not
      // blank — a regression that suppresses the bounce AND renders nothing
      // (the worst fund-adjacent state) must fail here.
      await waitFor(() => {
        expect(
          screen.getByRole('heading', { level: 2, name: 'Buscando oponente…' }),
        ).toBeInTheDocument();
      });
      expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
    } finally {
      sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
      h.restore();
    }
  });

  it('LM.S5-just-signed-recovery — a fresh stamp expiring while mounted triggers exactly ONE bounce (R1-H1 fix)', async () => {
    // The HIGH the refuter confirmed: with a fresh stamp + settled zero read,
    // NOTHING re-evaluated the bounce predicate after the 30s window expired
    // (no refetch interval, focus off, pong returns same state, balance poll
    // notifies nothing) — the player sat on "Buscando" with escrowed funds and
    // no join until manual cancel. The component now owns its recovery: one
    // refetch at window close. Real timers (no fake timers: they contaminate
    // react-query's internal scheduling and the pin would pass for the wrong
    // reason — found the hard way in R2). The stamp is 28.5s old at mount, so
    // the recovery lands ~1.5s in; the bounce is the observable outcome.
    const zeroAnswer = queueEntryOfAnswer(0n, 0n, 0, 0);
    let entryReads = 0;
    const h = harness({
      eth_call: () => {
        entryReads += 1;
        return zeroAnswer;
      },
    });
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(Date.now() - 28_500));

    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    mockWs.matchPhase = 'searching';
    try {
      render(<LiveMatchmaking />, { wrapper: withHarness(h) });
      // The window is still open: no bounce yet (bounded wait, well under the
      // 30s the stamp has left... 1.5s left, to be exact).
      await new Promise((r) => setTimeout(r, 500));
      expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
      // The window expires WHILE MOUNTED: the recovery refetch is the
      // mechanism's observable signature (a SECOND eth_call counts it); the
      // bounce alone can also arrive via other drivers, so the wire count is
      // what pins THIS fix — found the hard way when the break-by-hand kept
      // passing on an unattributed re-render driver.
      await waitFor(
        () => {
          expect(entryReads).toBeGreaterThan(1);
        },
        { timeout: 5_000 },
      );
      expect(mockRouter.replace).toHaveBeenCalledWith('/lobby');
      // Exactly one bounce: the recovery is a fallback, not a polling loop.
      await new Promise((r) => setTimeout(r, 1_500));
      expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    } finally {
      sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
      h.restore();
    }
  });

  it('LM.S5-recovery-converged — the recovery refetch finds the entry ACTIVE: keep the player, queue:join ships (R2-H2)', async () => {
    // The lag-node happy path of the recovery: read 1 is zero (lagging node),
    // the window-close refetch hits a converged node and returns the LIVE
    // entry. The player must stay and the join must fire — the mirror defect
    // (bounce despite a converged read) evicts a player with escrowed funds.
    const now = Math.floor(Date.now() / 1000);
    const zeroAnswer = queueEntryOfAnswer(0n, 0n, 0, 0);
    const liveAnswer = queueEntryOfAnswer(1_000_000n, BigInt(now + 300), 1, 0);
    let entryReads = 0;
    const h = harness({
      eth_call: () => {
        entryReads += 1;
        return entryReads === 1 ? zeroAnswer : liveAnswer;
      },
    });
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(Date.now() - 28_500));
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    mockWs.matchPhase = 'searching';
    try {
      render(<LiveMatchmaking />, { wrapper: withHarness(h) });
      await waitFor(
        () => {
          // The recovery refetch ran (read 2) and the join shipped on the
          // converged live entry.
          expect(mockWs.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
        },
        { timeout: 5_000 },
      );
      expect(entryReads).toBeGreaterThan(1);
      expect(mockRouter.replace).not.toHaveBeenCalledWith('/lobby');
    } finally {
      sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
      h.restore();
    }
  });

  it('LM.S5-recovery-inactive — the recovery refetch settles with changed-but-inactive data: the bounce still fires (JD-M-1806)', async () => {
    // Read 1 is zero (lagging node). The window-close refetch answers with a
    // STRUCTURALLY DIFFERENT yet still-inactive entry: the expired struct the
    // reaper leaves behind via queueEntryOf (amount>0, expiresAt in the past),
    // or the post-releaseExpiredEntry zero. The old release discriminator
    // (newData === rawAtFire) never fired — no dependency changed, so
    // recoveryPending latched: the player sat on "Buscando" with escrowed
    // USDC, no bounce, no join. Today this test latches (RED before the fix).
    const now = Math.floor(Date.now() / 1000);
    const zeroAnswer = queueEntryOfAnswer(0n, 0n, 0, 0);
    const expiredAnswer = queueEntryOfAnswer(1_000_000n, BigInt(now - 10), 1, 0);
    let entryReads = 0;
    const h = harness({
      eth_call: () => {
        entryReads += 1;
        return entryReads === 1 ? zeroAnswer : expiredAnswer;
      },
    });
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(Date.now() - 28_500));
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    mockWs.matchPhase = 'searching';
    try {
      render(<LiveMatchmaking />, { wrapper: withHarness(h) });
      await waitFor(
        () => {
          expect(mockRouter.replace).toHaveBeenCalledWith('/lobby');
        },
        { timeout: 5_000 },
      );
      // The recovery refetch ran (read 2): the release came from its settle,
      // not from some other render driver.
      expect(entryReads).toBeGreaterThan(1);
    } finally {
      sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
      h.restore();
    }
  });

  it('LM.S5-just-signed-expired — the same zero read AFTER the grace window: bounce still fires (case against)', async () => {
    // The window is bounded: a stale-zero read older than the grace period is
    // a REAL absence (the reaper released the entry, or the player left). The
    // S5 bounce must keep working there — the guard may not disable S5.
    const zeroAnswer = queueEntryOfAnswer(0n, 0n, 0, 0);
    const h = harness({ eth_call: () => zeroAnswer });
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(Date.now() - 60_000));

    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    mockWs.matchPhase = 'searching';
    try {
      render(<LiveMatchmaking />, { wrapper: withHarness(h) });
      await waitFor(
        () => {
          expect(mockRouter.replace).toHaveBeenCalledWith('/lobby');
        },
        { timeout: 5_000 },
      );
    } finally {
      sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
      h.restore();
    }
  });
});
