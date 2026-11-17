/** LiveDuelContent — WS-driven composition root. Real live-duel-reducer (NOT
 *  mocked) is the spec; useDuelOnChainResolver mocked to capture its config and
 *  drive onResolved from outside. */

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OnResolvedPayload } from '@/duels/hooks/useDuelOnChainResolver.types';
import type { GamePlugin } from '@/games/types';

const {
  pushMock,
  replaceMock,
  walletAddressRef,
  validateGameIdMock,
  validateTierIdMock,
  validateDuelIdMock,
  gamePluginRef,
  wsContextRef,
  resolverConfigRef,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  replaceMock: vi.fn(),
  walletAddressRef: {
    current: '0xplayer000000000000000000000000000000000a' as `0x${string}` | null,
  },
  validateGameIdMock: vi.fn((_raw: string | null) => 0 as number | null), // 0 = COIN_FLIP
  validateTierIdMock: vi.fn((_raw: string | null) => 1 as number | null),
  validateDuelIdMock: vi.fn((_raw: string | null) => 'duel-42' as string | null),
  gamePluginRef: {
    current: null as unknown as GamePlugin | null,
  },
  wsContextRef: {
    current: {
      opponent: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`,
      isOpponentBot: false,
      matchPhase: 'matched' as string,
      duelResult: null as unknown,
      activeDuelId: 'duel-42' as string | null,
      dispatch: vi.fn(),
      send: vi.fn(),
    },
  },
  resolverConfigRef: {
    current: null as unknown as {
      onResolved: (payload: OnResolvedPayload) => void;
      onTimeout?: () => void;
      onCancelled?: () => void;
    } | null,
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  useSearchParams: () => ({
    get: (k: string) => {
      if (k === 'game') return '0';
      if (k === 'tier') return '1';
      if (k === 'duelId') return 'duel-42';
      return null;
    },
  }),
}));

vi.mock('wagmi', () => ({
  usePublicClient: () => ({}),
  // StuckDuelRecovery reads these; in this suite the duels under test are not
  // stuck (no scripted chain), so every read returns empty and the component
  // renders null. Writes must never be reachable from here.
  useReadContract: () => ({ data: undefined, isLoading: false }),
  useBlockNumber: () => ({ data: undefined }),
  useWriteContract: () => ({ writeContractAsync: vi.fn() }),
}));

vi.mock('@cryptoduels/shared/constants/tiers', () => ({
  TIERS: [{ id: 1, name: 'Nano', entryAmount: 1_000000n, feeBps: 500 }],
}));

vi.mock('@cryptoduels/shared/types/duel', () => ({
  GameType: { COIN_FLIP: 0, DICE: 1, HIGHER_LOWER: 2, CHESS: 3, PONG: 4 },
}));

vi.mock('@/shared/hooks/useWakeLock', () => ({ useWakeLock: vi.fn() }));
vi.mock('@/shared/hooks/useMountEffect', () => ({
  useMountEffect: (cb: () => void) => {
    // Run once synchronously, like the real mountEffect post-mount
    cb();
  },
}));

vi.mock('@/shared/lib/validate-params', () => ({
  validateGameId: (raw: string | null) => validateGameIdMock(raw),
  validateTierId: (raw: string | null) => validateTierIdMock(raw),
  validateDuelId: (raw: string | null) => validateDuelIdMock(raw),
}));

vi.mock('@/games/registry', () => ({
  getGame: () => gamePluginRef.current,
  getGameIcon: () => () => <span data-testid="game-icon-stub" />,
}));

vi.mock('@/matchmaking/data/matchmaking-data', () => ({
  getTierById: () => ({ id: '1', amount: '1.00', prizePool: '1.94', fee: '0.06' }),
}));

vi.mock('@/duels/hooks/useDuelOnChainResolver', () => ({
  useDuelOnChainResolver: (config: unknown) => {
    resolverConfigRef.current = config as typeof resolverConfigRef.current;
  },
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

vi.mock('@/duels/ui/ResolvingState', () => ({
  ResolvingState: ({ opponentAddress }: { opponentAddress: string }) => (
    <div data-testid="resolving-state-stub" data-opp={opponentAddress} />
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

vi.mock('@/duels/ui/CancelledState', () => ({
  CancelledState: ({
    reason,
  }: {
    reason: string;
    entryAmount: string;
    onPlayAgain: () => void;
    onBackToLobby: () => void;
  }) => <div data-testid="cancelled-state-stub" data-reason={reason} />,
}));

vi.mock('@/duels/ui/VerifyingState', () => ({
  VerifyingState: ({
    playerAddress,
    opponentAddress,
    onBackToLobby,
  }: {
    playerAddress: string;
    opponentAddress: string;
    onBackToLobby: () => void;
  }) => (
    <div data-testid="verifying-state-stub" data-player={playerAddress} data-opp={opponentAddress}>
      <button type="button" data-testid="verifying-lobby-btn" onClick={onBackToLobby}>
        Volver al lobby
      </button>
    </div>
  ),
}));

vi.mock('@/duels/ui/SkillDuelContent', () => ({
  SkillDuelContent: ({ gameId, tierId }: { gameId: number; tierId: number }) => (
    <div data-testid="skill-duel-stub" data-game-id={gameId} data-tier-id={tierId} />
  ),
}));

vi.mock('@/shared/ui/ErrorBoundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="error-boundary-stub">{children}</div>
  ),
}));

import type { ReactNode } from 'react';
import { LiveDuelContent } from '@/duels/ui/LiveDuelContent';
import { makeWalletValue } from '@/test/wallet-context';
import { makeWsValue } from '@/test/ws-context';
import { WalletContext } from '@/wallet/context/WalletContext';
import type { WsContextValue } from '@/ws/WebSocketProvider';
import { WsContext } from '@/ws/WebSocketProvider';

// Stable type: see the note in DuelContent.test.tsx.
const GameAnimationStub = ({ result }: { result: { winnerId: string } }) => (
  <div data-testid="game-animation-stub" data-winner={result.winnerId} />
);

// The value is computed on every render, so suites that mutate a ref between
// renders see the change.
function WalletWrapper({ children }: { children: ReactNode }) {
  return (
    <WalletContext.Provider
      value={makeWalletValue({ address: walletAddressRef.current, balance: '50.00' })}
    >
      {children}
    </WalletContext.Provider>
  );
}

// The suite mutates wsContextRef between renders, so the provider re-reads it.
function WsWrapper({ children }: { children: ReactNode }) {
  return (
    <WsContext.Provider value={makeWsValue(wsContextRef.current as Partial<WsContextValue>)}>
      {children}
    </WsContext.Provider>
  );
}

// Pages need both contexts; nesting keeps each provider independent.
function CombinedWrapper({ children }: { children: ReactNode }) {
  return (
    <WalletWrapper>
      <WsWrapper>{children}</WsWrapper>
    </WalletWrapper>
  );
}

function buildVrfPlugin(): GamePlugin {
  return {
    id: 0,
    name: 'Coin Flip',
    description: 'Cara o cruz',
    icon: 'CoinVertical',
    resolutionMode: 'vrf',
    Animation: GameAnimationStub,
    interpretResult: vi.fn().mockReturnValue({
      winnerId: '0xwinner',
      loserId: '0xloser',
    }),
  };
}

function buildSkillPlugin(): GamePlugin {
  return {
    id: 3,
    name: 'Chess',
    description: 'Ajedrez',
    icon: 'GameController',
    resolutionMode: 'skill',
  } as GamePlugin;
}

beforeEach(() => {
  walletAddressRef.current = '0xplayer000000000000000000000000000000000a';
  validateGameIdMock.mockReturnValue(0);
  validateTierIdMock.mockReturnValue(1);
  validateDuelIdMock.mockReturnValue('duel-42');
  gamePluginRef.current = buildVrfPlugin();
  pushMock.mockReset();
  replaceMock.mockReset();
  resolverConfigRef.current = null;
  wsContextRef.current = {
    opponent: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`,
    isOpponentBot: false,
    matchPhase: 'matched',
    duelResult: null,
    activeDuelId: 'duel-42',
    dispatch: vi.fn(),
    send: vi.fn(),
  };
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('LiveDuelContent — URL param guards', () => {
  it('LDC.1 — invalid gameId/tierId triggers replace("/lobby") on mount', () => {
    validateGameIdMock.mockReturnValue(null);
    validateTierIdMock.mockReturnValue(null);
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    expect(replaceMock).toHaveBeenCalledWith('/lobby');
    // Component returns null after redirect — no body
    expect(screen.queryByTestId('duel-nav-stub')).not.toBeInTheDocument();
  });
});

describe('LiveDuelContent — wallet guard', () => {
  it('LDC.2 — wallet disconnected renders "Conecta tu billetera" + "Volver al lobby"', async () => {
    walletAddressRef.current = null;
    const user = userEvent.setup();
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    expect(screen.getByText(/Conecta tu billetera/i)).toBeInTheDocument();
    const lobbyBtn = screen.getByRole('button', { name: /Volver al lobby/i });
    await user.click(lobbyBtn);
    expect(pushMock).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveDuelContent — game routing', () => {
  it('LDC.3 — gamePlugin.resolutionMode="skill" renders SkillDuelContent stub', () => {
    gamePluginRef.current = buildSkillPlugin();
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    expect(screen.getByTestId('skill-duel-stub')).toHaveAttribute('data-game-id', '0');
    expect(screen.getByTestId('skill-duel-stub')).toHaveAttribute('data-tier-id', '1');
    expect(screen.queryByTestId('duel-nav-stub')).not.toBeInTheDocument();
  });

  it('LDC.4 — VRF game + opponent=null renders LiveDuelFallback (loading)', () => {
    wsContextRef.current.opponent = null as unknown as `0x${string}`;
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    expect(screen.getByText(/Cargando duelo/i)).toBeInTheDocument();
  });
});

describe('LiveDuelContent — VRF phase rendering', () => {
  it('LDC.5 — VRF game starts in resolving phase (no choosing)', () => {
    // gameId=0 (COIN_FLIP) → resolving phase (no pre-VRF choice)
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    expect(screen.getByTestId('resolving-state-stub')).toBeInTheDocument();
  });

  it('LDC.6 — phase=animating after RESOLVED_WITH_ANIMATION → gamePlugin.Animation in ErrorBoundary', () => {
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    const winner = walletAddressRef.current;
    act(() => {
      resolverConfigRef.current?.onResolved({
        result: {
          outcome: 'win',
          prizeAmount: '1.94',
          feeAmount: '0.06',
          entryAmount: '1.00',
          playerResult: 'CARA',
          opponentResult: 'CRUZ',
          txHash: '',
        },
        gameResult: {
          winnerId: winner ?? '0xplayer000000000000000000000000000000000a',
          loserId: '0xother',
          winnerDisplay: 'CARA',
          loserDisplay: 'CRUZ',
          isTie: false,
        },
      });
    });
    expect(screen.getByTestId('error-boundary-stub')).toBeInTheDocument();
    expect(screen.getByTestId('game-animation-stub')).toHaveAttribute('data-winner', winner);
  });

  it('LDC.7 — phase=result after RESOLVED_NO_ANIMATION → ResultState stub', () => {
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    act(() => {
      resolverConfigRef.current?.onResolved({
        result: {
          outcome: 'lose',
          prizeAmount: '0',
          feeAmount: '0.06',
          entryAmount: '1.00',
          playerResult: 'CRUZ',
          opponentResult: 'CARA',
          txHash: '',
        },
        gameResult: null,
      });
    });
    expect(screen.getByTestId('result-state-stub')).toHaveAttribute('data-outcome', 'lose');
  });
});

describe('LiveDuelContent — handlers wiring', () => {
  it('LDC.8 — handlePlayAgain dispatches RESET_MATCH + queue:leave + push to /matchmaking', async () => {
    const dispatchSpy = vi.fn();
    const sendSpy = vi.fn();
    wsContextRef.current.dispatch = dispatchSpy;
    wsContextRef.current.send = sendSpy;
    const user = userEvent.setup();
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    act(() => {
      resolverConfigRef.current?.onResolved({
        result: {
          outcome: 'win',
          prizeAmount: '1.94',
          feeAmount: '0.06',
          entryAmount: '1.00',
          playerResult: 'CARA',
          opponentResult: 'CRUZ',
          txHash: '',
        },
        gameResult: null,
      });
    });
    await user.click(screen.getByTestId('result-state-stub'));
    expect(dispatchSpy).toHaveBeenCalledWith({ type: 'RESET_MATCH' });
    expect(sendSpy).toHaveBeenCalledWith({ type: 'queue:leave' });
    expect(pushMock).toHaveBeenCalledWith('/matchmaking?game=0&tier=1');
  });

  it('LDC.9 — onTimeout enters "Verifying…" phase (not cancelled)', () => {
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    // The on-chain resolver must receive an onTimeout callback (wired in LiveDuelContent).
    expect(typeof resolverConfigRef.current?.onTimeout).toBe('function');
    act(() => {
      resolverConfigRef.current?.onTimeout?.();
    });
    // Should NOT go to cancelled — enters the honest verifying phase instead.
    expect(screen.queryByTestId('cancelled-state-stub')).not.toBeInTheDocument();
    // VerifyingState stub renders a div with testid (mocked to avoid Wagmi hooks).
    expect(screen.getByTestId('verifying-state-stub')).toBeInTheDocument();
  });

  it('LDC.10 — VerifyingState renders a working lobby button', async () => {
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    act(() => {
      resolverConfigRef.current?.onTimeout?.();
    });
    const user = userEvent.setup();
    const lobbyBtn = screen.getByTestId('verifying-lobby-btn');
    expect(lobbyBtn).toHaveTextContent(/volver al lobby/i);
    await user.click(lobbyBtn);
    expect(pushMock).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveDuelContent — Bot indicator + DuelNav wiring', () => {
  it('LDC.10 — ws.isOpponentBot=true shows "Jugando contra Bot" badge', () => {
    wsContextRef.current.isOpponentBot = true;
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    expect(screen.getByText(/Jugando contra Bot/i)).toBeInTheDocument();
  });

  it('LDC.11 — phase !== "result" sets DuelNav hideBalance=true', () => {
    render(<LiveDuelContent />, { wrapper: CombinedWrapper });
    expect(screen.getByTestId('duel-nav-stub')).toHaveAttribute('data-hide-balance', 'true');
  });
});
