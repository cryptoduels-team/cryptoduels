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
  cryptoRandomByteMock,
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
  cryptoRandomByteMock: vi.fn(() => 0), // even → isChooser = true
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
}));

vi.mock('@cryptoduels/shared/src/constants/tiers', () => ({
  TIERS: [{ id: 1, name: 'Nano', entryAmount: 1_000000n, feeBps: 500 }],
}));

vi.mock('@cryptoduels/shared/src/types/duel', () => ({
  GameType: { COIN_FLIP: 0, DICE: 1, HIGHER_LOWER: 2, CHESS: 3, PONG: 4 },
}));

vi.mock('@/contracts/addresses', () => ({ CHAIN_ID: 2021 }));

vi.mock('@/wallet/context/WalletContext', () => ({
  useWallet: () => ({ address: walletAddressRef.current, balance: '50.00' }),
}));

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomByte: () => cryptoRandomByteMock(),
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

vi.mock('@/duels/ui/SkillDuelContent', () => ({
  SkillDuelContent: ({ gameId, tierId }: { gameId: number; tierId: number }) => (
    <div data-testid="skill-duel-stub" data-game-id={gameId} data-tier-id={tierId} />
  ),
}));

vi.mock('@/games/coin-flip/CoinFlipChoice', () => ({
  CoinFlipChoice: ({
    isChooser,
    onChoice,
    onTimeout,
  }: {
    isChooser: boolean;
    onChoice: (c: 'CARA' | 'CRUZ') => void;
    onTimeout: () => void;
  }) => (
    <div data-testid="coin-flip-choice-stub" data-is-chooser={isChooser ? 'true' : 'false'}>
      <button type="button" data-testid="cf-cara" onClick={() => onChoice('CARA')}>
        cara
      </button>
      <button type="button" data-testid="cf-timeout" onClick={onTimeout}>
        timeout
      </button>
    </div>
  ),
}));

vi.mock('@/shared/ui/ErrorBoundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="error-boundary-stub">{children}</div>
  ),
}));

vi.mock('@/ws/WebSocketProvider', () => ({
  useWsContext: () => wsContextRef.current,
}));

import { LiveDuelContent } from '@/duels/ui/LiveDuelContent';

function buildVrfPlugin(): GamePlugin {
  return {
    id: 0,
    name: 'Coin Flip',
    description: 'Cara o cruz',
    icon: 'CoinVertical',
    resolutionMode: 'vrf',
    Animation: ({ result }: { result: { winnerId: string } }) => (
      <div data-testid="game-animation-stub" data-winner={result.winnerId} />
    ),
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
  cryptoRandomByteMock.mockReset();
  cryptoRandomByteMock.mockReturnValue(0); // chooser=true, non-chooser path skipped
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
    render(<LiveDuelContent />);
    expect(replaceMock).toHaveBeenCalledWith('/lobby');
    // Component returns null after redirect — no body
    expect(screen.queryByTestId('duel-nav-stub')).not.toBeInTheDocument();
  });
});

describe('LiveDuelContent — wallet guard', () => {
  it('LDC.2 — wallet disconnected renders "Conecta tu billetera" + "Volver al lobby"', async () => {
    walletAddressRef.current = null;
    const user = userEvent.setup();
    render(<LiveDuelContent />);
    expect(screen.getByText(/Conecta tu billetera/i)).toBeInTheDocument();
    const lobbyBtn = screen.getByRole('button', { name: /Volver al lobby/i });
    await user.click(lobbyBtn);
    expect(pushMock).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveDuelContent — game routing', () => {
  it('LDC.3 — gamePlugin.resolutionMode="skill" renders SkillDuelContent stub', () => {
    gamePluginRef.current = buildSkillPlugin();
    render(<LiveDuelContent />);
    expect(screen.getByTestId('skill-duel-stub')).toHaveAttribute('data-game-id', '0');
    expect(screen.getByTestId('skill-duel-stub')).toHaveAttribute('data-tier-id', '1');
    expect(screen.queryByTestId('duel-nav-stub')).not.toBeInTheDocument();
  });

  it('LDC.4 — VRF game + opponent=null renders LiveDuelFallback (loading)', () => {
    wsContextRef.current.opponent = null as unknown as `0x${string}`;
    render(<LiveDuelContent />);
    expect(screen.getByText(/Cargando duelo/i)).toBeInTheDocument();
  });
});

describe('LiveDuelContent — VRF phase rendering', () => {
  it('LDC.5 — phase=choosing renders CoinFlipChoice (chooser=true via even byte)', () => {
    // gameId=0 (COIN_FLIP) + isChooser=true → initial phase=choosing
    cryptoRandomByteMock.mockReturnValue(0);
    render(<LiveDuelContent />);
    const choice = screen.getByTestId('coin-flip-choice-stub');
    expect(choice).toHaveAttribute('data-is-chooser', 'true');
  });

  it('LDC.6 — non-chooser CoinFlip (odd byte) skips choosing → phase=resolving', () => {
    // First call: isChooser = (byte % 2 === 0). Want false → odd byte.
    // Second call inside useReducer init: pick CARA or CRUZ.
    cryptoRandomByteMock.mockReturnValueOnce(1).mockReturnValueOnce(0);
    render(<LiveDuelContent />);
    expect(screen.getByTestId('resolving-state-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('coin-flip-choice-stub')).not.toBeInTheDocument();
  });

  it('LDC.7 — phase=animating after RESOLVED_WITH_ANIMATION → gamePlugin.Animation in ErrorBoundary', () => {
    render(<LiveDuelContent />);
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

  it('LDC.8 — phase=result after RESOLVED_NO_ANIMATION → ResultState stub', () => {
    render(<LiveDuelContent />);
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
  it('LDC.9 — handleChoice dispatches CHOICE_MADE + ws.send duel:choose', async () => {
    cryptoRandomByteMock.mockReturnValue(0); // chooser=true
    const sendSpy = vi.fn();
    wsContextRef.current.send = sendSpy;
    const user = userEvent.setup();
    render(<LiveDuelContent />);
    await user.click(screen.getByTestId('cf-cara'));
    // After CHOICE_MADE, phase moves to resolving
    expect(screen.getByTestId('resolving-state-stub')).toBeInTheDocument();
    // ws.send invoked with duel:choose
    const sendCalls = sendSpy.mock.calls.map((c) => c[0]);
    const choose = sendCalls.find((m: { type: string }) => m?.type === 'duel:choose');
    expect(choose).toMatchObject({
      type: 'duel:choose',
      payload: expect.objectContaining({ duelId: 'duel-42', choice: 'CARA' }),
    });
  });

  it('LDC.10 — handlePlayAgain dispatches RESET_MATCH + queue:leave + push to /matchmaking', async () => {
    const dispatchSpy = vi.fn();
    const sendSpy = vi.fn();
    wsContextRef.current.dispatch = dispatchSpy;
    wsContextRef.current.send = sendSpy;
    const user = userEvent.setup();
    render(<LiveDuelContent />);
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

  it('LDC.10b — onTimeout exits "Resolviendo…" → CancelledState (reason timeout)', () => {
    render(<LiveDuelContent />);
    // The on-chain resolver must receive an onTimeout callback (wired in LiveDuelContent).
    expect(typeof resolverConfigRef.current?.onTimeout).toBe('function');
    act(() => {
      resolverConfigRef.current?.onTimeout?.();
    });
    // Leaves the ResolvingState screen — renders the cancelled screen with the
    // dominant reason: "tiempo de espera agotado".
    expect(screen.queryByTestId('resolving-state-stub')).not.toBeInTheDocument();
    expect(screen.getByTestId('cancelled-state-stub')).toHaveAttribute('data-reason', 'timeout');
  });
});

describe('LiveDuelContent — Bot indicator + DuelNav wiring', () => {
  it('LDC.11 — ws.isOpponentBot=true shows "Jugando contra Bot" badge', () => {
    wsContextRef.current.isOpponentBot = true;
    render(<LiveDuelContent />);
    expect(screen.getByText(/Jugando contra Bot/i)).toBeInTheDocument();
  });

  it('LDC.12 — phase !== "result" sets DuelNav hideBalance=true', () => {
    render(<LiveDuelContent />);
    expect(screen.getByTestId('duel-nav-stub')).toHaveAttribute('data-hide-balance', 'true');
  });
});
