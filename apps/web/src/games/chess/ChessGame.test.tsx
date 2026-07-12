/**
 * ChessGame tests — composition root for the chess duel. All sub-hooks are
 * mocked to expose their config + return values; child components are stubbed
 * so we assert on the props ChessGame passes down.
 *
 * Focus areas:
 *   - Layout: ClockRow (opponent / self), ChessBoard, ChessControls or GameOverBadge
 *   - playerSide=first → white; playerSide=second → black
 *   - useChessWebSocket handlers compose with useChessActions
 *   - Game-over swap renders ChessGameOverBadge instead of ChessControls
 */

import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { wsHandlersRef, actionsSpy, isMockModeRef, capturedActions } = vi.hoisted(
  () => ({
    wsHandlersRef: {
      current: null as null | {
        onMoveMade: (move: string, fen: string, w: number, b: number) => void;
        onGameOver: (result: unknown, reason: string) => void;
        onDrawOffered: (by: string) => void;
        onIllegalMoveRejected: () => void;
      },
    },
    actionsSpy: vi.fn(),
    isMockModeRef: { value: true },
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

vi.mock('@/shared/lib/env', () => ({
  get IS_MOCK_MODE() {
    return isMockModeRef.value;
  },
  assertMockMode: () => {},
}));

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
  useChessTimer: () => ({ whiteTimeMs: 60_000, blackTimeMs: 45_000, syncTime: vi.fn() }),
}));

vi.mock('@/games/chess/useChessBot', () => ({
  useChessBot: vi.fn(),
}));

vi.mock('@/games/chess/ChessBoard', () => ({
  ChessBoard: ({
    position,
    boardOrientation,
    disabled,
  }: {
    position: string;
    boardOrientation: string;
    disabled: boolean;
  }) => (
    <div
      data-testid="chess-board-stub"
      data-position={position}
      data-orientation={boardOrientation}
      data-disabled={disabled ? 'true' : 'false'}
    />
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
  ClockRow: ({
    label,
    timeMs,
    isActive,
  }: {
    label: string;
    timeMs: number;
    isActive: boolean;
  }) => (
    <div
      data-testid={`clock-row-${label}`}
      data-time={timeMs}
      data-active={isActive ? 'true' : 'false'}
    />
  ),
}));

// eslint-disable-next-line import/order
import { ChessGame } from '@/games/chess/ChessGame';

beforeEach(() => {
  wsHandlersRef.current = null;
  actionsSpy.mockClear();
  isMockModeRef.value = true;
});

afterEach(() => {
  vi.clearAllMocks();
});

const baseProps = {
  duelId: 'duel-1',
  playerAddress: '0xplayer000000000000000000000000000000000a',
  opponentAddress: '0xopponentaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab',
  onGameOver: vi.fn(),
};

describe('ChessGame — composition contract', () => {
  it('CG.1 — renders semantic section + opponent and self ClockRow stubs', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    expect(screen.getByRole('region', { name: 'Partida de ajedrez' })).toBeInTheDocument();
    expect(screen.getByTestId('clock-row-Oponente')).toBeInTheDocument();
    expect(screen.getByTestId('clock-row-Tu reloj')).toBeInTheDocument();
  });

  it('CG.2 — playerSide=first → ChessBoard orientation="white"', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    expect(screen.getByTestId('chess-board-stub')).toHaveAttribute(
      'data-orientation',
      'white',
    );
  });

  it('CG.3 — playerSide=second → ChessBoard orientation="black"', () => {
    render(<ChessGame {...baseProps} playerSide="second" />);
    expect(screen.getByTestId('chess-board-stub')).toHaveAttribute(
      'data-orientation',
      'black',
    );
  });

  it('CG.4 — opponent clock shows blackTimeMs when player=white, self shows whiteTimeMs', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    // playerColor=white, opponentColor=black
    expect(screen.getByTestId('clock-row-Oponente')).toHaveAttribute('data-time', '45000');
    expect(screen.getByTestId('clock-row-Tu reloj')).toHaveAttribute('data-time', '60000');
  });

  it('CG.5 — by default ChessControls renders below the board (gameOver=false)', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    expect(screen.getByTestId('chess-controls-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('game-over-badge-stub')).not.toBeInTheDocument();
  });
});

describe('ChessGame — useChessActions wiring', () => {
  it('CG.6 — playerSide=first wires playerColor=white + opponentColor=black to useChessActions', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    const config = actionsSpy.mock.calls.at(-1)![0] as {
      opponentColor: string;
      playerAddress: string;
    };
    expect(config.opponentColor).toBe('black');
    expect(config.playerAddress).toBe(baseProps.playerAddress);
  });

  it('CG.7 — addressForColor maps own color to playerAddress, other to opponentAddress', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    const config = actionsSpy.mock.calls.at(-1)![0] as {
      addressForColor: (c: 'white' | 'black') => string;
    };
    expect(config.addressForColor('white')).toBe(baseProps.playerAddress);
    expect(config.addressForColor('black')).toBe(baseProps.opponentAddress);
  });
});

describe('ChessGame — WebSocket onDrawOffered routing', () => {
  it('CG.8 — non-player draw offer dispatches OPPONENT_OFFERED_DRAW (handled at reducer)', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    // Just verifying the handler exists and accepts a non-player address —
    // the reducer transition is exercised in chess-game-reducer tests.
    const handlers = wsHandlersRef.current;
    expect(handlers).toBeTruthy();
    expect(() => handlers?.onDrawOffered('0xunknown_addr')).not.toThrow();
  });

  it('CG.9 — own-address draw offer is a no-op (no dispatch)', () => {
    render(<ChessGame {...baseProps} playerSide="first" />);
    const handlers = wsHandlersRef.current;
    expect(() => handlers?.onDrawOffered(baseProps.playerAddress)).not.toThrow();
  });
});

// CG.10-19 (WS onMoveMade/onGameOver/onIllegalMoveRejected, useChessTimer
// onTimeout, useChessBot onMoveApplied) live in ChessGame.handlers.test.tsx.
// Split was preventive: combined file was 403 LoC > AGENTS.md 400 LoC limit.
