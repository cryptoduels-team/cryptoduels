/**
 * SkillDuelContent — composition root for skill games (chess).
 *
 * Two modes:
 * - MOCK: starts immediately in 'playing' with random side via cryptoRandomByte.
 * - PRODUCTION: starts in 'waiting' until chess:game_start arrives via WS.
 *
 * Real reducer (skill-duel-reducer) is NOT mocked — it's the spec under test.
 * Sub-hooks/components stubbed for isolation.
 */

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { pushMock, walletAddressRef, cryptoRandomByteMock, wsContextRef, gameOverHandlerRef } =
  vi.hoisted(() => ({
    pushMock: vi.fn(),
    walletAddressRef: {
      current: '0xplayer000000000000000000000000000000000a' as `0x${string}` | null,
    },
    cryptoRandomByteMock: vi.fn(() => 0), // even → 'first' (white) by default
    wsContextRef: {
      current: {
        pendingGameStart: null as null | {
          duelId: string;
          color: 'white' | 'black';
          opponentAddress: `0x${string}`;
        },
        pendingPongGameStart: null as null | {
          duelId: string;
          side: 'left' | 'right';
          opponentAddress: `0x${string}`;
        },
        dispatch: vi.fn(),
        send: vi.fn(),
        subscribe: vi.fn(() => () => {}),
      },
    },
    gameOverHandlerRef: {
      current: null as unknown as
        | ((result: {
            winnerId: string;
            loserId: string;
            winnerDisplay: string;
            loserDisplay: string;
            isTie: boolean;
          }) => void)
        | null,
    },
  }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomByte: () => cryptoRandomByteMock(),
}));

vi.mock('@/shared/hooks/useWakeLock', () => ({ useWakeLock: vi.fn() }));

vi.mock('@/games/registry', () => ({
  getGameIcon: () => () => <span data-testid="game-icon-stub" />,
  CHESS_GAME_ID: 3,
  PONG_GAME_ID: 4,
}));

vi.mock('@/matchmaking/data/matchmaking-data', () => ({
  getTierById: () => ({ id: '1', amount: '1.00', prizePool: '1.94', fee: '0.06' }),
}));

vi.mock('@/duels/ui/DuelNav', () => ({
  DuelNav: ({ hideBalance }: { hideBalance: boolean }) => (
    <nav data-testid="duel-nav-stub" data-hide-balance={hideBalance ? 'true' : 'false'} />
  ),
}));

vi.mock('@/duels/ui/DuelContextPill', () => ({
  DuelContextPill: ({ phase, outcome }: { phase: string; outcome?: string }) => (
    <div data-testid="context-pill-stub" data-phase={phase} data-outcome={outcome ?? ''} />
  ),
}));

vi.mock('@/duels/ui/ResultState', () => ({
  ResultState: ({
    result,
    onPlayAgain,
  }: {
    result: { outcome: string };
    onPlayAgain: () => void;
  }) => (
    <button
      type="button"
      data-testid="result-state-stub"
      data-outcome={result.outcome}
      onClick={onPlayAgain}
    >
      result
    </button>
  ),
}));

vi.mock('@/shared/ui/ErrorBoundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="error-boundary-stub">{children}</div>
  ),
}));

vi.mock('@/duels/ui/SettleReportPanel', () => ({
  SettleReportPanel: ({ duelId }: { duelId: string }) => (
    <div data-testid="settle-panel-stub" data-duel-id={duelId} />
  ),
}));

import type { ReactNode } from 'react';
import type { SkillDuelContent as SkillDuelContentType } from '@/duels/ui/SkillDuelContent';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';
import { makeWalletValue } from '@/test/wallet-context';
import { makeWsValue } from '@/test/ws-context';
import type { WsContextValue } from '@/ws/WebSocketProvider';

interface LoadedVariant {
  SkillDuelContent: typeof SkillDuelContentType;
  Wrapper: ({ children }: { children: ReactNode }) => ReactNode;
}

/**
 * Load the component and a matching provider from one module graph.
 *
 * The provider must be built immediately after the component, before the next
 * importWithMockMode resets the registry: the component's useWallet resolves the
 * context object it imported at load time, so a later graph's provider would
 * leave it null.
 */
async function loadVariant(mockMode: boolean): Promise<LoadedVariant> {
  const mod = await importWithMockMode<{ SkillDuelContent: typeof SkillDuelContentType }>(
    '@/duels/ui/SkillDuelContent',
    mockMode,
  );
  const { WalletContext } = await import('@/wallet/context/WalletContext');
  const { WsContext } = await import('@/ws/WebSocketProvider');
  // Both contexts are read on every render: the suite mutates the refs between
  // renders and expects the component to see the change.
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <WalletContext.Provider
      value={makeWalletValue({ address: walletAddressRef.current, balance: '50.00' })}
    >
      <WsContext.Provider value={makeWsValue(wsContextRef.current as Partial<WsContextValue>)}>
        {children}
      </WsContext.Provider>
    </WalletContext.Provider>
  );
  return { SkillDuelContent: mod.SkillDuelContent, Wrapper };
}

// IS_MOCK_MODE is a module-level constant, so the component exists in two forms.
// Each test renders the one matching the mode it used to assign to the mock.
let SkillDuelContentMock: typeof SkillDuelContentType;
let SkillDuelContentLive: typeof SkillDuelContentType;
let MockWrapper: LoadedVariant['Wrapper'];
let LiveWrapper: LoadedVariant['Wrapper'];

const ChessGameStub = ({
  onGameOver,
  playerSide,
  duelId,
}: {
  duelId: string;
  playerAddress: string;
  opponentAddress: string;
  playerSide: 'first' | 'second';
  onGameOver: (result: {
    winnerId: string;
    loserId: string;
    winnerDisplay: string;
    loserDisplay: string;
    isTie: boolean;
  }) => void;
}) => {
  // eslint-disable-next-line react-hooks/immutability -- test stub ref assignment; not production
  gameOverHandlerRef.current = onGameOver;
  return <div data-testid="chess-game-stub" data-side={playerSide} data-duel-id={duelId} />;
};

const gamePlugin = {
  id: 3,
  name: 'Chess',
  description: 'Ajedrez',
  icon: 'GameController',
  resolutionMode: 'skill' as const,
  GameComponent: ChessGameStub,
} satisfies Parameters<typeof SkillDuelContentType>[0]['gamePlugin'];

const baseProps = {
  gamePlugin,
  gameId: 4,
  tierId: 1,
};

beforeEach(async () => {
  ({ SkillDuelContent: SkillDuelContentMock, Wrapper: MockWrapper } = await loadVariant(true));
  ({ SkillDuelContent: SkillDuelContentLive, Wrapper: LiveWrapper } = await loadVariant(false));
  walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
  cryptoRandomByteMock.mockReset();
  cryptoRandomByteMock.mockReturnValue(0);
  pushMock.mockReset();
  gameOverHandlerRef.current = null;
  wsContextRef.current = {
    pendingGameStart: null,
    pendingPongGameStart: null,
    dispatch: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn(() => () => {}),
  };
});

afterEach(() => {
  vi.clearAllMocks();
  resetMockMode();
});

function findStructuredLog(spy: ReturnType<typeof vi.spyOn>, action: string) {
  for (const call of spy.mock.calls) {
    try {
      const p = JSON.parse(call[0] as string);
      if (p?.action === action) return p;
    } catch {
      /* skip */
    }
  }
  return null;
}

describe('SkillDuelContent — MOCK mode bootstrap', () => {
  it('SDC.1 — MOCK mode renders ChessGame immediately at phase=playing', () => {
    cryptoRandomByteMock.mockReturnValue(0); // even → 'first' (white)
    render(<SkillDuelContentMock {...baseProps} />, { wrapper: MockWrapper });
    const stub = screen.getByTestId('chess-game-stub');
    expect(stub).toHaveAttribute('data-side', 'first');
    expect(stub).toHaveAttribute('data-duel-id', 'mock-4-1');
  });

  it('SDC.2 — handleGameOver(winnerId=player) maps to outcome=win in ResultState', () => {
    render(<SkillDuelContentMock {...baseProps} />, { wrapper: MockWrapper });
    act(() => {
      gameOverHandlerRef.current!({
        winnerId: walletAddressRef.current ?? '0xplayer000000000000000000000000000000000a',
        loserId: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        winnerDisplay: 'Jaque mate',
        loserDisplay: 'Derrota',
        isTie: false,
      });
    });
    expect(screen.getByTestId('result-state-stub')).toHaveAttribute('data-outcome', 'win');
  });

  it('SDC.4 — handleGameOver(winnerId != player) maps to outcome=lose', () => {
    render(<SkillDuelContentMock {...baseProps} />, { wrapper: MockWrapper });
    act(() => {
      gameOverHandlerRef.current!({
        winnerId: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        loserId: walletAddressRef.current ?? '0xplayer000000000000000000000000000000000a',
        winnerDisplay: 'Jaque mate',
        loserDisplay: 'Derrota',
        isTie: false,
      });
    });
    expect(screen.getByTestId('result-state-stub')).toHaveAttribute('data-outcome', 'lose');
  });
});

describe('SkillDuelContent — Production mode + sentinel guard', () => {
  it('SDC.5 — PROD mode + wallet address null renders sentinel placeholder (waiting phase)', () => {
    walletAddressRef.current = null;
    render(<SkillDuelContentLive {...baseProps} />, { wrapper: LiveWrapper });
    // phase=waiting → ChessGame NOT rendered; status text present
    expect(screen.queryByTestId('chess-game-stub')).not.toBeInTheDocument();
    expect(screen.getByText(/Esperando al oponente/i)).toBeInTheDocument();
  });

  it('SDC.6 — PROD mode (chess) + sentinel address: handleGameOver logs sentinel_outcome_skipped, NO dispatch', () => {
    walletAddressRef.current = null; // → PROD_ADDRESS_SENTINEL
    // Pre-seed pendingGameStart so the component (chess gameId=3) transitions to playing on mount.
    wsContextRef.current = {
      pendingGameStart: {
        duelId: 'duel-prod-1',
        color: 'white',
        opponentAddress: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`,
      },
      pendingPongGameStart: null,
      dispatch: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(() => () => {}),
    };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SkillDuelContentLive {...baseProps} gameId={3} />, { wrapper: LiveWrapper });
    // Now in playing phase — invoke handleGameOver
    act(() => {
      gameOverHandlerRef.current!({
        winnerId: '0xanyone',
        loserId: '0xother',
        winnerDisplay: '',
        loserDisplay: '',
        isTie: false,
      });
    });
    const log = findStructuredLog(errSpy, 'skill_duel:sentinel_outcome_skipped');
    expect(log).toBeTruthy();
    // ResultState should NOT render because GAME_FINISHED was not dispatched
    expect(screen.queryByTestId('result-state-stub')).not.toBeInTheDocument();
    errSpy.mockRestore();
  });

  it('SDC.7 — PROD mode (chess) + pendingGameStart preset → consumed on mount + CLEAR_PENDING dispatched', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    const dispatchSpy = vi.fn();
    wsContextRef.current = {
      pendingGameStart: {
        duelId: 'duel-buffered',
        color: 'black',
        opponentAddress: '0xopponentcccccccccccccccccccccccccccccccc' as `0x${string}`,
      },
      pendingPongGameStart: null,
      dispatch: dispatchSpy,
      send: vi.fn(),
      subscribe: vi.fn(() => () => {}),
    };
    render(<SkillDuelContentLive {...baseProps} gameId={3} />, { wrapper: LiveWrapper });
    expect(screen.getByTestId('chess-game-stub')).toHaveAttribute('data-side', 'second');
    expect(screen.getByTestId('chess-game-stub')).toHaveAttribute('data-duel-id', 'duel-buffered');
    expect(dispatchSpy).toHaveBeenCalledWith({ type: 'CLEAR_PENDING_GAME_START' });
  });

  it('SDC.8 — PROD mode (chess, gameId=3) waiting phase: ChessGameStartListener subscribes to WS', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    const subscribeSpy = vi.fn(() => () => {});
    wsContextRef.current = {
      pendingGameStart: null,
      pendingPongGameStart: null,
      dispatch: vi.fn(),
      send: vi.fn(),
      subscribe: subscribeSpy,
    };
    render(<SkillDuelContentLive {...baseProps} gameId={3} />, { wrapper: LiveWrapper });
    expect(subscribeSpy).toHaveBeenCalled();
  });

  it('SDC.12 — PROD mode (pong, gameId=4) + pendingPongGameStart preset → transitions to playing, pendingPong NOT cleared', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    const dispatchSpy = vi.fn();
    wsContextRef.current = {
      pendingGameStart: null,
      pendingPongGameStart: {
        duelId: 'duel-pong-buffered',
        side: 'left',
        opponentAddress: '0xopponentdddddddddddddddddddddddddddddddd' as `0x${string}`,
      },
      dispatch: dispatchSpy,
      send: vi.fn(),
      subscribe: vi.fn(() => () => {}),
    };
    render(<SkillDuelContentLive {...baseProps} gameId={4} />, { wrapper: LiveWrapper });
    // Component should transition to playing — chess-game-stub is our GameComponent stub
    expect(screen.getByTestId('chess-game-stub')).toHaveAttribute(
      'data-duel-id',
      'duel-pong-buffered',
    );
    // playerSide: side=left → 'first'
    expect(screen.getByTestId('chess-game-stub')).toHaveAttribute('data-side', 'first');
    // SkillDuelContent must NOT clear pendingPongGameStart (usePongProductionState reads it on mount)
    expect(dispatchSpy).not.toHaveBeenCalledWith({ type: 'CLEAR_PENDING_PONG_GAME_START' });
  });

  it('SDC.13 — PROD mode (pong, gameId=4) waiting phase: PongGameStartListener subscribes to WS', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    const subscribeSpy = vi.fn(() => () => {});
    wsContextRef.current = {
      pendingGameStart: null,
      pendingPongGameStart: null,
      dispatch: vi.fn(),
      send: vi.fn(),
      subscribe: subscribeSpy,
    };
    render(<SkillDuelContentLive {...baseProps} gameId={4} />, { wrapper: LiveWrapper });
    expect(subscribeSpy).toHaveBeenCalled();
  });

  // ─── R2 adversarial H1 guards ─────────────────────────────────────────────
  // PongGameStartListener and ChessGameStartListener now compare the WS
  // message's duelId against the expected wsDuelId prop and ignore mismatches.

  it('SDC.14 — PongGameStartListener IGNORES pong:game_start with mismatched duelId', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    let capturedListener: ((msg: unknown) => void) | null = null;
    // Cast: the shared wsContext mock types subscribe as `() => () => void`
    // (zero-arg); the H1 guard tests need the runtime arg-capture, so we widen
    // to the real subscribe signature here. Safe — only the runtime shape matters.
    const subscribeSpy = vi.fn(((listener: (msg: unknown) => void) => {
      capturedListener = listener;
      return () => {};
    }) as unknown as () => () => void);
    wsContextRef.current = {
      pendingGameStart: null,
      pendingPongGameStart: null,
      dispatch: vi.fn(),
      send: vi.fn(),
      subscribe: subscribeSpy,
    };
    render(<SkillDuelContentLive {...baseProps} gameId={4} wsDuelId="expected-duel-1" />, {
      wrapper: LiveWrapper,
    });

    // Spoofed/stale frame for a different duel — must NOT transition phase.
    act(() => {
      capturedListener?.({
        type: 'pong:game_start',
        payload: {
          duelId: 'wrong-duel-2',
          side: 'left',
          opponentAddress: '0xopponent00000000000000000000000000000001',
        },
      });
    });

    // Stays in waiting phase — no game stub rendered, "Esperando" still visible.
    expect(screen.queryByTestId('chess-game-stub')).toBeNull();
    expect(screen.getByText(/esperando al oponente/i)).toBeTruthy();
  });

  it('SDC.15 — ChessGameStartListener IGNORES chess:game_start with mismatched duelId', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    let capturedListener: ((msg: unknown) => void) | null = null;
    // Cast: the shared wsContext mock types subscribe as `() => () => void`
    // (zero-arg); the H1 guard tests need the runtime arg-capture, so we widen
    // to the real subscribe signature here. Safe — only the runtime shape matters.
    const subscribeSpy = vi.fn(((listener: (msg: unknown) => void) => {
      capturedListener = listener;
      return () => {};
    }) as unknown as () => () => void);
    wsContextRef.current = {
      pendingGameStart: null,
      pendingPongGameStart: null,
      dispatch: vi.fn(),
      send: vi.fn(),
      subscribe: subscribeSpy,
    };
    render(<SkillDuelContentLive {...baseProps} gameId={3} wsDuelId="expected-duel-1" />, {
      wrapper: LiveWrapper,
    });

    act(() => {
      capturedListener?.({
        type: 'chess:game_start',
        payload: {
          duelId: 'wrong-duel-2',
          color: 'white',
          opponentAddress: '0xopponent00000000000000000000000000000001',
        },
      });
    });

    expect(screen.queryByTestId('chess-game-stub')).toBeNull();
    expect(screen.getByText(/esperando al oponente/i)).toBeTruthy();
  });

  it('SDC.16 — PongGameStartListener transitions phase when duelId matches', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    let capturedListener: ((msg: unknown) => void) | null = null;
    // Cast: the shared wsContext mock types subscribe as `() => () => void`
    // (zero-arg); the H1 guard tests need the runtime arg-capture, so we widen
    // to the real subscribe signature here. Safe — only the runtime shape matters.
    const subscribeSpy = vi.fn(((listener: (msg: unknown) => void) => {
      capturedListener = listener;
      return () => {};
    }) as unknown as () => () => void);
    wsContextRef.current = {
      pendingGameStart: null,
      pendingPongGameStart: null,
      dispatch: vi.fn(),
      send: vi.fn(),
      subscribe: subscribeSpy,
    };
    render(<SkillDuelContentLive {...baseProps} gameId={4} wsDuelId="expected-duel-1" />, {
      wrapper: LiveWrapper,
    });

    act(() => {
      capturedListener?.({
        type: 'pong:game_start',
        payload: {
          duelId: 'expected-duel-1',
          side: 'left',
          opponentAddress: '0xopponent00000000000000000000000000000001',
        },
      });
    });

    // Transition succeeded — game stub mounts (proxy for phase='playing').
    expect(screen.getByTestId('chess-game-stub')).toBeTruthy();
  });
});

describe('SkillDuelContent — handlePlayAgain wiring', () => {
  it('SDC.9 — onPlayAgain dispatches RESET_MATCH + queue:leave + push to /matchmaking', async () => {
    const user = userEvent.setup();
    const dispatchSpy = vi.fn();
    const sendSpy = vi.fn();
    wsContextRef.current = {
      pendingGameStart: null,
      pendingPongGameStart: null,
      dispatch: dispatchSpy,
      send: sendSpy,
      subscribe: vi.fn(() => () => {}),
    };
    render(<SkillDuelContentMock {...baseProps} />, { wrapper: MockWrapper });
    // Drive to result phase via handleGameOver
    act(() => {
      gameOverHandlerRef.current!({
        winnerId: walletAddressRef.current ?? '0xplayer000000000000000000000000000000000a',
        loserId: '0xother',
        winnerDisplay: 'win',
        loserDisplay: 'lose',
        isTie: false,
      });
    });
    await user.click(screen.getByTestId('result-state-stub'));
    expect(dispatchSpy).toHaveBeenCalledWith({ type: 'RESET_MATCH' });
    expect(sendSpy).toHaveBeenCalledWith({ type: 'queue:leave' });
    expect(pushMock).toHaveBeenCalledWith('/matchmaking?game=4&tier=1');
  });
});

describe('SkillDuelContent — settle report panel wiring (T4)', () => {
  it('SDC.17 — PROD result phase renders the settle report panel for the active duel', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    wsContextRef.current = {
      pendingGameStart: {
        duelId: 'duel-prod-1',
        color: 'white',
        opponentAddress: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`,
      },
      pendingPongGameStart: null,
      dispatch: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(() => () => {}),
    };
    render(<SkillDuelContentLive {...baseProps} gameId={3} wsDuelId="duel-prod-1" />, {
      wrapper: LiveWrapper,
    });
    act(() => {
      gameOverHandlerRef.current!({
        winnerId: walletAddressRef.current ?? '0xplayer000000000000000000000000000000000a',
        loserId: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        winnerDisplay: 'win',
        loserDisplay: 'lose',
        isTie: false,
      });
    });
    expect(screen.getByTestId('settle-panel-stub')).toHaveAttribute('data-duel-id', 'duel-prod-1');
  });

  it('SDC.18 — the panel hides once the duel is resolved on-chain (ws.duelResult for the same duel)', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    wsContextRef.current = {
      pendingGameStart: {
        duelId: 'duel-prod-1',
        color: 'white',
        opponentAddress: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`,
      },
      pendingPongGameStart: null,
      dispatch: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(() => () => {}),
      duelResult: {
        duelId: 'duel-prod-1',
        seed: '1',
        winner: '0xplayer000000000000000000000000000000000a' as `0x${string}`,
        gameType: 3,
      },
    } as unknown as (typeof wsContextRef)['current'];
    render(<SkillDuelContentLive {...baseProps} gameId={3} wsDuelId="duel-prod-1" />, {
      wrapper: LiveWrapper,
    });
    act(() => {
      gameOverHandlerRef.current!({
        winnerId: walletAddressRef.current ?? '0xplayer000000000000000000000000000000000a',
        loserId: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        winnerDisplay: 'win',
        loserDisplay: 'lose',
        isTie: false,
      });
    });
    expect(screen.getByTestId('result-state-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('settle-panel-stub')).not.toBeInTheDocument();
  });

  it('SDC.19 — MOCK result phase never renders the settle report panel', () => {
    walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
    render(<SkillDuelContentMock {...baseProps} />, { wrapper: MockWrapper });
    act(() => {
      gameOverHandlerRef.current!({
        winnerId: walletAddressRef.current ?? '0xplayer000000000000000000000000000000000a',
        loserId: '0xother',
        winnerDisplay: 'win',
        loserDisplay: 'lose',
        isTie: false,
      });
    });
    expect(screen.getByTestId('result-state-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('settle-panel-stub')).not.toBeInTheDocument();
  });
});

describe('SkillDuelContent — DuelNav + DuelContextPill wiring', () => {
  it('SDC.10 — phase=playing sets DuelNav hideBalance=true', () => {
    render(<SkillDuelContentMock {...baseProps} />, { wrapper: MockWrapper });
    expect(screen.getByTestId('duel-nav-stub')).toHaveAttribute('data-hide-balance', 'true');
  });

  it('SDC.11 — DuelContextPill receives phase=result + outcome when result is ready', () => {
    render(<SkillDuelContentMock {...baseProps} />, { wrapper: MockWrapper });
    act(() => {
      gameOverHandlerRef.current!({
        winnerId: walletAddressRef.current ?? '0xplayer000000000000000000000000000000000a',
        loserId: '0xother',
        winnerDisplay: 'win',
        loserDisplay: 'lose',
        isTie: false,
      });
    });
    const pill = screen.getByTestId('context-pill-stub');
    expect(pill).toHaveAttribute('data-phase', 'result');
    expect(pill).toHaveAttribute('data-outcome', 'win');
  });
});
