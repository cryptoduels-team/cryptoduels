/**
 * ChessGame tests — WS handlers + timer onTimeout + bot onMoveApplied (CG.10-19).
 *
 * Sibling of ChessGame.test.tsx (composition contract + useChessActions wiring +
 * onDrawOffered routing, CG.1-9). Split was preventive: combined file was 403
 * LoC > AGENTS.md 400 LoC limit. The mocks are duplicated by design — each
 * test file owns its mock surface so failures stay localized.
 *
 * Coverage focus: lines 82-137 (onMoveMade + onIllegalMoveRejected), 167-193
 * (useChessTimer onTimeout mock vs prod, useChessBot onMoveApplied) in
 * ChessGame.tsx.
 */

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { wsHandlersRef, timerHandlersRef, botHandlersRef, actionsSpy, capturedActions } = vi.hoisted(
  () => ({
    wsHandlersRef: {
      current: null as null | {
        onMoveMade: (move: string, fen: string, w: number, b: number) => void;
        onGameOver: (result: unknown, reason: string) => void;
        onDrawOffered: (by: string) => void;
        onIllegalMoveRejected: () => void;
      },
    },
    timerHandlersRef: { current: null as null | { onTimeout: (winner: string) => void } },
    botHandlersRef: { current: null as null | { onMoveApplied: (...args: unknown[]) => void } },
    actionsSpy: vi.fn(),
    capturedActions: {
      handlePieceDrop: vi.fn(),
      handleResign: vi.fn(),
      handleDrawOffer: vi.fn(),
      handleDrawAccept: vi.fn(),
      endGame: vi.fn(),
      endGameFromServer: vi.fn(),
      checkGameState: vi.fn(),
    },
  }),
);

vi.mock('@/games/chess/useChessWebSocket', () => ({
  useChessWebSocket: (config: typeof wsHandlersRef.current) => {
    wsHandlersRef.current = config;
    return {
      sendMove: vi.fn(),
      sendResign: vi.fn(),
      sendDrawOffer: vi.fn(),
      sendDrawAccept: vi.fn(),
    };
  },
}));

vi.mock('@/games/chess/useChessActions', () => ({
  useChessActions: (config: Record<string, unknown>) => {
    actionsSpy(config);
    return capturedActions;
  },
}));

vi.mock('@/games/chess/useChessTimer', () => ({
  useChessTimer: (config: unknown) => {
    timerHandlersRef.current = config as typeof timerHandlersRef.current;
    return { whiteTimeMs: 60_000, blackTimeMs: 45_000, syncTime: vi.fn() };
  },
}));

vi.mock('@/games/chess/useChessBot', () => ({
  useChessBot: (config: unknown) => {
    botHandlersRef.current = config as typeof botHandlersRef.current;
  },
}));

vi.mock('@/games/chess/ChessBoard', () => ({
  ChessBoard: ({ position }: { position: string }) => (
    <div data-testid="chess-board-stub" data-position={position} />
  ),
}));

vi.mock('@/games/chess/ChessControls', () => ({
  ChessControls: () => <div data-testid="chess-controls-stub" />,
}));

vi.mock('@/games/chess/ChessGameOverBadge', () => ({
  ChessGameOverBadge: ({ reason }: { reason: string | null }) => (
    <div data-testid="game-over-badge-stub" data-reason={reason ?? 'null'} />
  ),
}));

vi.mock('@/games/chess/ClockRow', () => ({
  ClockRow: ({ label }: { label: string }) => <div data-testid={`clock-row-${label}`} />,
}));

import type { ChessGame as ChessGameType } from '@/games/chess/ChessGame';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';

let ChessGame: typeof ChessGameType;

/** The component bound to the real IS_MOCK_MODE branch for the given env. */
async function loadChessGame(mockMode: boolean) {
  ({ ChessGame } = await importWithMockMode<{ ChessGame: typeof ChessGameType }>(
    '@/games/chess/ChessGame',
    mockMode,
  ));
}

const baseProps = {
  duelId: 'duel-1',
  playerAddress: '0xplayer000000000000000000000000000000000a',
  opponentAddress: '0xopponentaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab',
  onGameOver: vi.fn(),
};

beforeEach(async () => {
  wsHandlersRef.current = null;
  await loadChessGame(true);
  timerHandlersRef.current = null;
  botHandlersRef.current = null;
  actionsSpy.mockClear();
  capturedActions.endGame.mockReset();
  capturedActions.endGameFromServer.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
  resetMockMode();
});

function findStructuredLog(spy: ReturnType<typeof vi.spyOn>, action: string) {
  for (const call of spy.mock.calls) {
    try {
      const arg = call[0] as string;
      const p = JSON.parse(arg);
      if (p?.action === action) return p;
    } catch {
      /* skip non-JSON */
    }
  }
  return null;
}

describe('ChessGame — WS onMoveMade handler', () => {
  // playerSide=second → player=black, opponent=white. Chess.js starts in startpos
  // (white to move) — the opponent's first legal move arrives via onMoveMade.
  // chess.js v1 emits "-" not "e3" in the en-passant field even after e2e4.
  const fenAfterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

  it('CG.10 — legal opponent move updates ChessBoard position via reducer', () => {
    const { rerender } = render(<ChessGame {...baseProps} playerSide="second" />);
    act(() => {
      wsHandlersRef.current?.onMoveMade('e2e4', fenAfterE4, 59_000, 60_000);
    });
    rerender(<ChessGame {...baseProps} playerSide="second" />);
    expect(screen.getByTestId('chess-board-stub')).toHaveAttribute('data-position', fenAfterE4);
  });

  it('CG.11 — chess.js rejection logs chess:fen_drift + force-loads serverFen', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(<ChessGame {...baseProps} playerSide="second" />);
    act(() => {
      wsHandlersRef.current?.onMoveMade('a1a8', fenAfterE4, 60_000, 60_000);
    });
    rerender(<ChessGame {...baseProps} playerSide="second" />);
    const log = findStructuredLog(errSpy, 'chess:fen_drift');
    expect(log).toMatchObject({
      action: 'chess:fen_drift',
      attemptedMove: 'a1a8',
      serverFen: fenAfterE4,
    });
    errSpy.mockRestore();
  });

  it('CG.12 — serverFen === currentFen: NO dispatch (board position unchanged)', () => {
    const { rerender } = render(<ChessGame {...baseProps} playerSide="second" />);
    const stubBefore = screen.getByTestId('chess-board-stub').getAttribute('data-position');
    act(() => {
      wsHandlersRef.current?.onMoveMade('e2e4', stubBefore ?? '', 60_000, 60_000);
    });
    rerender(<ChessGame {...baseProps} playerSide="second" />);
    expect(screen.getByTestId('chess-board-stub')).toHaveAttribute(
      'data-position',
      stubBefore ?? '',
    );
  });
});

describe('ChessGame — WS onGameOver routing', () => {
  it('CG.13 — onGameOver delegates to actions.endGameFromServer', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    const fakeResult = {
      winnerId: '0xfoo',
      loserId: '0xbar',
      winnerDisplay: '',
      loserDisplay: '',
      isTie: false,
    };
    act(() => {
      wsHandlersRef.current?.onGameOver(fakeResult, 'checkmate');
    });
    expect(capturedActions.endGameFromServer).toHaveBeenCalledWith(fakeResult, 'checkmate');
  });
});

describe('ChessGame — WS onIllegalMoveRejected handler', () => {
  const someFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  it('CG.14 — preMoveFenRef set: logs chess:illegal_move_rejected + clears ref', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ChessGame {...baseProps} playerSide="first" />);
    const actionsConfig = actionsSpy.mock.calls.at(-1)?.[0] as {
      preMoveFenRef: { current: string | null };
    };
    actionsConfig.preMoveFenRef.current = someFen;
    act(() => {
      wsHandlersRef.current?.onIllegalMoveRejected();
    });
    const log = findStructuredLog(errSpy, 'chess:illegal_move_rejected');
    expect(log).toBeTruthy();
    expect(log?.preMoveFen).toBe(someFen);
    expect(actionsConfig.preMoveFenRef.current).toBe(null);
    errSpy.mockRestore();
  });

  it('CG.15 — preMoveFenRef null: handler is a no-op (no log)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ChessGame {...baseProps} playerSide="first" />);
    act(() => {
      wsHandlersRef.current?.onIllegalMoveRejected();
    });
    expect(findStructuredLog(errSpy, 'chess:illegal_move_rejected')).toBe(null);
    errSpy.mockRestore();
  });
});

describe('ChessGame — useChessTimer onTimeout', () => {
  it('CG.16 — mock mode: onTimeout invokes actions.endGame(winner, "timeout")', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    act(() => {
      timerHandlersRef.current?.onTimeout('white');
    });
    expect(capturedActions.endGame).toHaveBeenCalledWith('white', 'timeout');
  });

  it('CG.17 — mock mode: onTimeout("") → draw via actions.endGame("", "draw")', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    act(() => {
      timerHandlersRef.current?.onTimeout('');
    });
    expect(capturedActions.endGame).toHaveBeenCalledWith('', 'draw');
  });

  it('CG.18 — production mode: onTimeout logs chess:client_clock_zero, NO endGame', async () => {
    await loadChessGame(false);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ChessGame {...baseProps} playerSide="first" />);
    act(() => {
      timerHandlersRef.current?.onTimeout('white');
    });
    const log = findStructuredLog(errSpy, 'chess:client_clock_zero');
    expect(log).toMatchObject({
      action: 'chess:client_clock_zero',
      winnerByLocalClock: 'white',
    });
    expect(capturedActions.endGame).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('ChessGame — useChessBot onMoveApplied', () => {
  it('CG.19 — bot dispatches MOVE_APPLIED with updated FEN + lastMove', () => {
    const { rerender } = render(<ChessGame {...baseProps} playerSide="first" />);
    const botCfg = botHandlersRef.current as {
      game: { move: (m: { from: string; to: string }) => unknown };
      onMoveApplied: (from: string, to: string) => void;
    };
    act(() => {
      botCfg.game.move({ from: 'e2', to: 'e4' });
      botCfg.onMoveApplied('e2', 'e4');
    });
    rerender(<ChessGame {...baseProps} playerSide="first" />);
    expect(screen.getByTestId('chess-board-stub').getAttribute('data-position')).toMatch(/4P3/);
  });
});
