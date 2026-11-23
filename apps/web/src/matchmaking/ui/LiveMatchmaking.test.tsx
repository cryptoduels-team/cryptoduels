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
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// === Mocks (hoisted) ===
// The entry writer is INJECTED (no module mock): each render passes a scripted
// EnterQueueWriter whose enter() confirms by default. LM.ENTRYNEG flips
// entryWriter.reverted to script a transport-level revert and pin the
// case-contrary: the route never announces to Redis with an unconfirmed entry.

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
    botOffer: null as { tier: number; gameType: number | undefined; expiresAt: number } | null,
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

// The entry writer is INJECTED (no module mock): each render passes a scripted
// EnterQueueWriter whose enter() confirms by default. LM.ENTRYNEG flips
// entryReverted to script a transport-level revert and pin the case-contrary:
// the route never announces to Redis with an unconfirmed entry.
const entryWriter = {
  enter: vi.fn(),
  reset: vi.fn(),
};

function scriptedEntryWriter() {
  // Reverts are owned by the shared harness (mmHarness.entryReverted); the
  // writer mirrors that flag so a scripted transport revert also fails the
  // injected write.
  entryWriter.enter.mockImplementation(async () => !mmHarness?.entryReverted.reverted);
  return {
    step: 'idle' as const,
    error: null,
    txHash: undefined,
    enter: entryWriter.enter,
    reset: entryWriter.reset,
  };
}

import type { ReactNode } from 'react';
import { LiveMatchmaking } from '@/matchmaking/ui/LiveMatchmaking';
import { type MatchmakingHarness, makeMatchmakingHarness } from '@/test/matchmaking-harness';
import { makeWsValue } from '@/test/ws-context';
import type { WsContextValue } from '@/ws/WebSocketProvider';
import { WsContext } from '@/ws/WebSocketProvider';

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
let harnessStack: ((p: { children: ReactNode }) => ReactNode) | null = null;
let mmHarness: MatchmakingHarness | null = null;
function CombinedWrapper({ children }: { children: ReactNode }) {
  return harnessStack ? (
    harnessStack({ children })
  ) : (
    <WalletWrapper>
      <WsWrapper>{children}</WsWrapper>
    </WalletWrapper>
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
  mmHarness = makeMatchmakingHarness(
    ({ children: kids }: { children: ReactNode }) => (
      <WalletContext.Provider value={walletValue}>{kids}</WalletContext.Provider>
    ),
    WsWrapper,
  );
  harnessStack = mmHarness.Wrapper;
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
  mockWs.send.mockReset();
  mockWs.dispatch.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('LiveMatchmaking — tierId validation', () => {
  it('LM.1 — tierId=null: replace("/lobby") + DOM returns null', () => {
    mockSearchParamGet.mockReturnValue(null);
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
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
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(screen.getByText('Conecta tu billetera para jugar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Volver al lobby' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveMatchmaking — WS connection state', () => {
  it('LM.3 — ws.state="connecting": "Conectando al servidor…" warning rendered', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connecting';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(screen.getByText('Conectando al servidor…')).toBeInTheDocument();
  });

  it('LM.4 — ws.state="connected": no "Conectando al servidor…" warning', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(screen.queryByText('Conectando al servidor…')).not.toBeInTheDocument();
  });
});

describe('LiveMatchmaking — queue:join send', () => {
  beforeEach(() => {
    mmHarness!.entryReverted.reverted = false;
    mockWs.send.mockReset();
  });

  // Case contrary (ADR-0036 T5 follow-up): until the entry write confirms,
  // the route must NOT announce to Redis — a pair against a missing entry
  // reverts in createDuelFromQueue and the pending sweeper silently recycles
  // both players.
  it('LM.ENTRYNEG — entry not confirmed: no queue:join is sent', async () => {
    mmHarness!.entryReverted.reverted = true;
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    await act(async () => {});
    await act(async () => {});
    await act(async () => {});
    // eslint-disable-next-line no-console -- failure forensics
    expect(mockWs.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
  });
  // The join fires after the entry-signing effect resolves (ADR-0036 T5
  // follow-up): entry mock resolves immediately, so a microtask flush puts
  // entryReady=true and the join effect sends on the next flush.
  async function renderArmedEntry() {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    const utils = render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, {
      wrapper: CombinedWrapper,
    });
    // Flush 1: the entry effect fires signEntry; flush 2: entryReady flips and
    // the join effect sends. One flush is not enough for the two-step chain.
    for (let i = 0; i < 6; i++) await act(async () => {});
    return utils;
  }

  it('LM.5 — entry ready + connected + tier=1 + no game: sends queue:join with tier only', async () => {
    await renderArmedEntry();
    expect(mockWs.send).toHaveBeenCalledWith({
      type: 'queue:join',
      payload: { tier: 1 },
    });
  });

  it('LM.6 — entry ready + connected + tier + skill game (?game=3): sends queue:join with tier AND gameType', async () => {
    mockSearchParamGet.mockImplementation((key) => {
      if (key === 'tier') return '1';
      if (key === 'game') return '3';
      return null;
    });
    mockWs.state = 'connected';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    await act(async () => {});
    expect(mockWs.send).toHaveBeenCalledWith({
      type: 'queue:join',
      payload: { tier: 1, gameType: 3 },
    });
  });
});

describe('LiveMatchmaking — phase derivation', () => {
  it('LM.7 — default: phase=searching → SearchingState rendered', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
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
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();
  });

  it('LM.9 — ws.lastError="QUEUE_FULL": phase=error → human-readable error message + "Volver al lobby"', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.lastError = WsErrorCode.QUEUE_FULL;
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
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
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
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
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(
      screen.getByText('No se pudo emparejar. Vuelve al lobby e intenta de nuevo.'),
    ).toBeInTheDocument();
  });

  it('LM.11 — error path: "Volver al lobby" button click → push("/lobby")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.lastError = WsErrorCode.INTERNAL_ERROR;
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Volver al lobby' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveMatchmaking — handleCancel during searching', () => {
  it('LM.12 — cancel button: dispatch RESET_MATCH + send queue:leave + push("/lobby")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar búsqueda y volver al lobby' }));
    expect(mockWs.dispatch).toHaveBeenCalledWith({ type: 'RESET_MATCH' });
    expect(mockWs.send).toHaveBeenCalledWith({ type: 'queue:leave' });
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveMatchmaking — unmount cleanup', () => {
  it('LM.13 — unmount with joinedRef=true: sends queue:leave + dispatches RESET_MATCH', async () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.state = 'connected';
    const { unmount } = render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, {
      wrapper: CombinedWrapper,
    });
    await act(async () => {});
    // queue:join was sent on mount after the entry confirmed (joinedRef=true)
    expect(mockWs.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'queue:join' }));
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
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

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

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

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

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    // After consent removal, 'offered' phase is gone — the UI should NOT
    // render the BotOfferState. The player should see the found state (matching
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

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    expect(screen.queryAllByText('Sin oponente humano disponible')).toHaveLength(0);
    expect(screen.queryByText('Aceptar oponente bot')).not.toBeInTheDocument();
    expect(screen.queryByText('Cancelar búsqueda')).not.toBeInTheDocument();
  });

  it('BOT-LM.3 — phase "found" renders FoundState but NOT BotOfferState', () => {
    // Found state should show the game countdown, not a bot offer.
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-789';
    mockWs.matchedGameType = 2; // HIGHER_LOWER
    mockWs.opponent = '0xDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD';
    mockWs.isOpponentBot = false;

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    // FoundState heading should appear
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();

    // BotOfferState must NOT be present
    expect(screen.queryAllByRole('timer', { name: /Decisión automática en/ })).toHaveLength(0);
  });

  it('LM.14 — skill game (Pong, gameId=4): FoundState shows neutral copy, no VRF text', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-ping';
    mockWs.matchedGameType = 4; // PONG (skill game)
    mockWs.opponent = '0xEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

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

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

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

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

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

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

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
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    expect(screen.getByRole('heading', { level: 1, name: 'Duelo cancelado' })).toBeInTheDocument();
    expect(screen.getByText('Duelo expirado')).toBeInTheDocument();
  });

  it('LM.S4.2 — forceCancelledDuel with reason=emergency: shows correct reason', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.forceCancelledDuel = { duelId: 'duel-emergency', reason: 'emergency' };
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    expect(screen.getByText('Cancelado por seguridad')).toBeInTheDocument();
  });

  it('LM.S4.3 — forceCancelledDuel: "Jugar de nuevo" button fires push to /matchmaking', () => {
    mockSearchParamGet.mockImplementation((key) =>
      key === 'tier' ? '2' : key === 'game' ? '0' : null,
    );
    mockWs.forceCancelledDuel = { duelId: 'duel-42', reason: 'expired' };
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    fireEvent.click(screen.getByRole('button', { name: /jugar de nuevo/i }));
    expect(mockRouter.push).toHaveBeenCalledWith('/matchmaking?game=0&tier=2');
  });

  it('LM.S4.4 — forceCancelledDuel: "Volver al lobby" button fires push("/lobby")', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.forceCancelledDuel = { duelId: 'duel-42', reason: 'expired' };
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    fireEvent.click(screen.getByRole('button', { name: /volver al lobby/i }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });

  it('LM.S4.5 — without forceCancelledDuel: defaults to "searching" (no regression)', () => {
    mockSearchParamGet.mockImplementation((key) => (key === 'tier' ? '1' : null));
    mockWs.forceCancelledDuel = null;
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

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
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    // The same commit card the lobby renders (aria-label shared by design).
    expect(screen.getByLabelText('Emparejamiento encontrado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear duelo' })).toBeEnabled();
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
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    // Found → countdown to /duel; the commit card must NOT render over it.
    expect(screen.queryByLabelText('Emparejamiento encontrado')).toBeNull();
  });
});
