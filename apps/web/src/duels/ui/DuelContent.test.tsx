/**
 * DuelContent — composition root. Covers the IS_MOCK_MODE branch, the
 * SkillDuelContent vs MockVrfDuel routing, the phase-based JSX swap inside
 * MockVrfDuel (choosing / resolving / result / animating) and the action
 * wiring (onPlayAgain → router.push).
 *
 * The redirect regression path is covered separately in
 * DuelContent.redirect.test.tsx. This file focuses on the happy paths.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  machineRef,
  gamePluginRef,
  tierRef,
  pushMock,
  replaceMock,
  validateGameIdMock,
  validateTierIdMock,
} = vi.hoisted(() => ({
  machineRef: {
    current: {
      phase: 'choosing' as 'choosing' | 'resolving' | 'animating' | 'result',
      result: null as null | {
        outcome: 'win' | 'draw' | 'lose';
        prizeAmount: string;
        feeAmount: string;
        entryAmount: string;
        playerResult: string;
        opponentResult: string;
        txHash: string | null;
      },
      gameResult: null as null | {
        winnerId: string;
        loserId: string;
        winnerDisplay: string;
        loserDisplay: string;
        isTie: boolean;
      },
      isChooser: true,
      handleChoice: vi.fn(),
      handleChoiceTimeout: vi.fn(),
      handleAnimationComplete: vi.fn(),
    },
  },
  gamePluginRef: { current: null as unknown as GamePlugin | null },
  tierRef: { current: null as unknown as { id: string; amount: string; prizePool: string } | null },
  pushMock: vi.fn(),
  replaceMock: vi.fn(),
  validateGameIdMock: vi.fn((_raw: string | null) => 0 as number | null),
  validateTierIdMock: vi.fn((_raw: string | null) => 1 as number | null),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  useSearchParams: () => ({
    get: (k: string) => (k === 'game' ? '0' : '1'),
  }),
}));

// next/dynamic returns its loaded component synchronously in vitest — emulate by
// returning a stub that signals which component would have been mounted in prod.
vi.mock('next/dynamic', () => ({
  default: () => () => <div data-testid="live-duel-content-stub" />,
}));

vi.mock('@/shared/hooks/useWakeLock', () => ({
  useWakeLock: vi.fn(),
}));

vi.mock('@/shared/lib/validate-params', () => ({
  validateGameId: (raw: string | null) => validateGameIdMock(raw),
  validateTierId: (raw: string | null) => validateTierIdMock(raw),
}));

vi.mock('@/games/registry', () => ({
  getGame: () => gamePluginRef.current,
  getGameIcon: () => () => <span data-testid="game-icon-stub" />,
}));

vi.mock('@/matchmaking/data/matchmaking-data', () => ({
  getTierById: () => tierRef.current,
}));

vi.mock('@/duels/hooks/useMockDuelMachine', async (importOriginal) => ({
  // Spread the real module so exports added later (chooserOverrideFromKey) stay
  // available to the component under test instead of breaking this suite.
  ...(await importOriginal<typeof import('@/duels/hooks/useMockDuelMachine')>()),
  useMockDuelMachine: () => machineRef.current,
}));

vi.mock('@/duels/ui/DuelNav', () => ({
  DuelNav: ({ balance, hideBalance }: { balance: string; hideBalance: boolean }) => (
    <nav
      data-testid="duel-nav-stub"
      data-balance={balance}
      data-hide-balance={hideBalance ? 'true' : 'false'}
    />
  ),
}));

vi.mock('@/duels/ui/DuelContextPill', () => ({
  DuelContextPill: ({
    gameName,
    phase,
    outcome,
    entryAmount,
    prizeAmount,
  }: {
    gameName: string;
    phase: string;
    outcome?: string;
    entryAmount: string;
    prizeAmount?: string;
  }) => (
    <div
      data-testid="context-pill-stub"
      data-game-name={gameName}
      data-phase={phase}
      data-outcome={outcome ?? ''}
      data-entry={entryAmount}
      data-prize={prizeAmount ?? ''}
    />
  ),
}));

vi.mock('@/duels/ui/ResolvingState', () => ({
  ResolvingState: ({
    playerAddress,
    opponentAddress,
  }: {
    playerAddress: string;
    opponentAddress: string;
  }) => (
    <div
      data-testid="resolving-state-stub"
      data-player={playerAddress}
      data-opp={opponentAddress}
    />
  ),
}));

vi.mock('@/duels/ui/ResultState', () => ({
  ResultState: ({ onPlayAgain }: { onPlayAgain: () => void }) => (
    <button type="button" data-testid="result-state-stub" onClick={onPlayAgain}>
      result
    </button>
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
import { DuelContent } from '@/duels/ui/DuelContent';
import { makeWalletValue } from '@/test/wallet-context';
import { WalletContext } from '@/wallet/context/WalletContext';

// The value is computed on every render, so suites that mutate a ref between
// renders see the change.
function WalletWrapper({ children }: { children: ReactNode }) {
  return (
    <WalletContext.Provider
      value={makeWalletValue({
        address: '0xwalletffffffffffffffffffffffffffffffffff',
        balance: '50.00',
      })}
    >
      {children}
    </WalletContext.Provider>
  );
}

import type { GamePlugin } from '@/games/types';

// Stable type: a component created inside the plugin factory is a new type on
// every call, so React would remount the subtree the test is inspecting.
const GameAnimationStub = ({ result }: { result: unknown }) => (
  <div data-testid="game-animation-stub" data-winner={(result as { winnerId: string }).winnerId} />
);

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
  } as GamePlugin;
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
  machineRef.current = {
    phase: 'choosing',
    result: null,
    gameResult: null,
    isChooser: true,
    handleChoice: vi.fn(),
    handleChoiceTimeout: vi.fn(),
    handleAnimationComplete: vi.fn(),
  };
  gamePluginRef.current = buildVrfPlugin();
  tierRef.current = { id: '1', amount: '1.00', prizePool: '1.94' };
  validateGameIdMock.mockReturnValue(0);
  validateTierIdMock.mockReturnValue(1);
  pushMock.mockReset();
  replaceMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('DuelContent — IS_MOCK_MODE branch', () => {
  it('DUC.1 — IS_MOCK_MODE=false renders LiveDuelContent dynamic stub (no MockDuelContent)', async () => {
    // Mock mode is a module-level constant, so selecting the live branch means
    // stubbing the env and loading a fresh copy of the module.
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
    vi.resetModules();

    const { DuelContent: LiveContent } = await import('@/duels/ui/DuelContent');
    render(<LiveContent />, { wrapper: WalletWrapper });

    expect(screen.getByTestId('live-duel-content-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('duel-nav-stub')).not.toBeInTheDocument();
  });
});

describe('DuelContent — game routing (skill vs vrf)', () => {
  it('DUC.2 — gamePlugin.resolutionMode="skill" renders SkillDuelContent (no MockVrfDuel)', () => {
    gamePluginRef.current = buildSkillPlugin();
    render(<DuelContent />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('skill-duel-stub')).toBeInTheDocument();
    expect(screen.getByTestId('skill-duel-stub')).toHaveAttribute('data-game-id', '0');
    expect(screen.getByTestId('skill-duel-stub')).toHaveAttribute('data-tier-id', '1');
    expect(screen.queryByTestId('duel-nav-stub')).not.toBeInTheDocument();
  });

  it('DUC.3 — gamePlugin.resolutionMode="vrf" renders MockVrfDuel (DuelNav + ContextPill)', () => {
    render(<DuelContent />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('duel-nav-stub')).toBeInTheDocument();
    expect(screen.getByTestId('context-pill-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('skill-duel-stub')).not.toBeInTheDocument();
  });
});

describe('DuelContent — phase rendering branches', () => {
  it('DUC.4 — phase="resolving" renders ResolvingState (result hidden)', () => {
    machineRef.current.phase = 'resolving';
    render(<DuelContent />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('resolving-state-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('result-state-stub')).not.toBeInTheDocument();
  });

  it('DUC.5 — phase="result" + result renders ResultState; onPlayAgain pushes to /matchmaking', async () => {
    machineRef.current.phase = 'result';
    machineRef.current.result = {
      outcome: 'win',
      prizeAmount: '1.94',
      feeAmount: '0.06',
      entryAmount: '1.00',
      playerResult: 'CARA',
      opponentResult: 'CRUZ',
      txHash: null,
    };
    const user = userEvent.setup();
    render(<DuelContent />, { wrapper: WalletWrapper });
    const resultBtn = screen.getByTestId('result-state-stub');
    expect(resultBtn).toBeInTheDocument();
    await user.click(resultBtn);
    expect(pushMock).toHaveBeenCalledWith('/matchmaking?game=0&tier=1');
  });

  it('DUC.6 — phase="animating" + gameResult renders gamePlugin.Animation inside ErrorBoundary', () => {
    machineRef.current.phase = 'animating';
    machineRef.current.gameResult = {
      winnerId: '0xwinner',
      loserId: '0xloser',
      winnerDisplay: 'CARA',
      loserDisplay: 'CRUZ',
      isTie: false,
    };
    render(<DuelContent />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('error-boundary-stub')).toBeInTheDocument();
    expect(screen.getByTestId('game-animation-stub')).toHaveAttribute('data-winner', '0xwinner');
  });
});

describe('DuelContent — DuelContextPill + DuelNav wiring', () => {
  it('DUC.7 — phase !== "result" sets DuelNav hideBalance=true', () => {
    machineRef.current.phase = 'resolving';
    render(<DuelContent />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('duel-nav-stub')).toHaveAttribute('data-hide-balance', 'true');
  });

  it('DUC.8 — phase === "result" sets DuelNav hideBalance=false', () => {
    machineRef.current.phase = 'result';
    machineRef.current.result = {
      outcome: 'win',
      prizeAmount: '1.94',
      feeAmount: '0.06',
      entryAmount: '1.00',
      playerResult: 'CARA',
      opponentResult: 'CRUZ',
      txHash: null,
    };
    render(<DuelContent />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('duel-nav-stub')).toHaveAttribute('data-hide-balance', 'false');
  });

  it('DUC.9 — DuelContextPill receives outcome + prizeAmount when result is win', () => {
    machineRef.current.phase = 'result';
    machineRef.current.result = {
      outcome: 'win',
      prizeAmount: '1.94',
      feeAmount: '0.06',
      entryAmount: '1.00',
      playerResult: 'CARA',
      opponentResult: 'CRUZ',
      txHash: null,
    };
    render(<DuelContent />, { wrapper: WalletWrapper });
    const pill = screen.getByTestId('context-pill-stub');
    expect(pill).toHaveAttribute('data-outcome', 'win');
    expect(pill).toHaveAttribute('data-prize', '1.94');
    expect(pill).toHaveAttribute('data-entry', '1.00');
  });

  it('DUC.10 — gamePlugin falsy → DuelContextPill receives default name "Coin Flip"', () => {
    gamePluginRef.current = null;
    render(<DuelContent />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('context-pill-stub')).toHaveAttribute('data-game-name', 'Coin Flip');
  });
});
