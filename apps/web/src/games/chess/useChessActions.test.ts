/**
 * useChessActions tests — orchestration hook owning endGame logic + handlers.
 *
 * Strategy:
 *   - Use real Chess() engine + real chess-game-reducer.
 *   - Mock IS_MOCK_MODE per test block via vi.doMock at module-eval time.
 *   - Mock analyzeTimingAnomaly to control anti-cheat branch.
 *   - Use renderHook to drive the hook.
 *
 * Covers: endGame (with anti-cheat alert), endGameFromServer (canonical +
 * drift), checkGameState (checkmate/stalemate/draw), handlePieceDrop (mock +
 * production paths + illegal move throw guard), handleResign (two-click flow,
 * mock vs production), handleDrawOffer (mock auto-accept after 1s), handleDrawAccept,
 * double-fire absorption with structured log.
 */

import type { MoveLogEntry } from '@cryptoduels/shared/types/anticheat';
import { act, renderHook } from '@testing-library/react';
import { Chess } from 'chess.js';
import { useReducer, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Find the first console.error call whose first argument parses as a JSON
 *  object containing the given `action` key. React act() warnings are plain
 *  strings ("An update was not wrapped in act(...)"), so JSON.parse throws
 *  for them — we skip those silently. */
function findStructuredLog(
  errorSpy: ReturnType<typeof vi.spyOn>,
  action: string,
): Record<string, unknown> | null {
  for (const call of errorSpy.mock.calls) {
    const raw = call[0];
    if (typeof raw !== 'string') continue;
    try {
      const parsed = JSON.parse(raw) as { action?: string };
      if (parsed.action === action) return parsed as Record<string, unknown>;
    } catch {
      // Not JSON — most likely a React dev warning. Ignore.
    }
  }
  return null;
}

const { analyzeTimingAnomalySpy } = vi.hoisted(() => ({
  analyzeTimingAnomalySpy: vi.fn(),
}));

vi.mock('@/games/chess/anticheat', () => ({
  analyzeTimingAnomaly: analyzeTimingAnomalySpy,
}));

import {
  type ChessGameAction,
  type ChessGameState,
  chessGameReducer,
  initialChessGameState,
} from '@/games/chess/chess-game-reducer';

import type { useChessActions as UseChessActions } from '@/games/chess/useChessActions';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';

// IS_MOCK_MODE is a module-level constant, so the hook exists in two forms and
// setupHook picks the one the test asked for. Both are loaded once per test.
let useMockModeHook: typeof UseChessActions;
let useLiveHook: typeof UseChessActions;

interface HookSetup {
  isPlayerTurn?: boolean;
  isMockMode?: boolean;
  initialState?: Partial<ChessGameState>;
  fen?: string;
}

function setupHook(opts: HookSetup = {}) {
  const useChessActions = opts.isMockMode ? useMockModeHook : useLiveHook;
  // Mutable handles populated inside the hook.
  let captured: ReturnType<typeof useChessActions> | null = null;
  let stateOut: ChessGameState = initialChessGameState;
  let dispatchOut: React.Dispatch<ChessGameAction> = () => {};

  // Bootstrap chess.js with a starting position or a custom FEN.
  const game = new Chess();
  if (opts.fen) game.load(opts.fen);

  const sendMove = vi.fn();
  const sendResign = vi.fn();
  const sendDrawOffer = vi.fn();
  const sendDrawAccept = vi.fn();
  const onGameOver = vi.fn();

  const gameOverRef = { current: false };
  const resultSentRef = { current: false };
  const preMoveFenRef: { current: string | null } = { current: null };
  const drawTimerRef: { current: ReturnType<typeof setTimeout> | null } = { current: null };
  const moveLogRef: { current: MoveLogEntry[] } = { current: [] };

  function Wrapper() {
    const [state, dispatch] = useReducer(chessGameReducer, {
      ...initialChessGameState,
      ...opts.initialState,
    });
    stateOut = state;
    dispatchOut = dispatch;

    // Use a stable ref shim so the hook's `addressForColor` resolves
    // to a deterministic mapping for tests.
    const addressForColor = useRef((color: 'white' | 'black') =>
      color === 'white' ? '0xwhite' : '0xblack',
    );

    captured = useChessActions({
      game,
      state,
      dispatch,
      isPlayerTurn: opts.isPlayerTurn ?? true,
      opponentColor: 'black',
      playerAddress: '0xwhite',
      addressForColor: addressForColor.current,
      gameOverRef,
      resultSentRef,
      preMoveFenRef,
      drawTimerRef,
      moveLogRef,
      sendMove,
      sendResign,
      sendDrawOffer,
      sendDrawAccept,
      onGameOver,
    });
    return null;
  }

  const { rerender } = renderHook(() => Wrapper());

  return {
    get actions() {
      if (!captured) throw new Error('useChessActions not yet captured');
      return captured;
    },
    get state() {
      return stateOut;
    },
    dispatch: (action: ChessGameAction) => dispatchOut(action),
    rerender,
    game,
    sendMove,
    sendResign,
    sendDrawOffer,
    sendDrawAccept,
    onGameOver,
    gameOverRef,
    resultSentRef,
    preMoveFenRef,
    drawTimerRef,
    moveLogRef,
  };
}

beforeEach(async () => {
  analyzeTimingAnomalySpy.mockReturnValue({ suspicious: false, cv: 0, playerMoveCount: 0 });
  ({ useChessActions: useMockModeHook } = await importWithMockMode<{
    useChessActions: typeof UseChessActions;
  }>('@/games/chess/useChessActions', true));
  ({ useChessActions: useLiveHook } = await importWithMockMode<{
    useChessActions: typeof UseChessActions;
  }>('@/games/chess/useChessActions', false));
});

afterEach(() => {
  vi.restoreAllMocks();
  resetMockMode();
});

describe('useChessActions — endGame', () => {
  it('UCA.1 — first call sets gameOverRef and fires onGameOver with mapped result', () => {
    const h = setupHook();
    act(() => h.actions.endGame('white', 'checkmate'));
    expect(h.gameOverRef.current).toBe(true);
    expect(h.onGameOver).toHaveBeenCalledTimes(1);
    const result = h.onGameOver.mock.calls[0][0];
    expect(result.winnerId).toBe('0xwhite');
    expect(result.loserId).toBe('0xblack');
    expect(result.winnerDisplay).toBe('Jaque mate');
  });

  it('UCA.2 — gameOverRef=true makes endGame idempotent (no double fire)', () => {
    const h = setupHook();
    act(() => h.actions.endGame('white', 'checkmate'));
    act(() => h.actions.endGame('black', 'resign'));
    expect(h.onGameOver).toHaveBeenCalledTimes(1);
  });

  it('UCA.3 — null winner (draw): empty loserAddr + isTie=true', () => {
    const h = setupHook();
    act(() => h.actions.endGame(null, 'draw'));
    const result = h.onGameOver.mock.calls[0][0];
    expect(result.isTie).toBe(true);
    expect(result.winnerId).toBe('');
  });

  it('UCA.4 — suspicious timing anomaly logs structured anticheat alert', () => {
    analyzeTimingAnomalySpy.mockReturnValueOnce({
      suspicious: true,
      cv: 0.42,
      playerMoveCount: 12,
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const h = setupHook();
    act(() => h.actions.endGame('white', 'checkmate'));
    const payload = findStructuredLog(errorSpy, 'chess:anticheat');
    expect(payload).toMatchObject({
      action: 'chess:anticheat',
      alert: 'timing_anomaly',
      cv: 0.42,
      playerMoves: 12,
      playerAddress: '0xwhite',
    });
  });
});

describe('useChessActions — endGameFromServer', () => {
  it('UCA.5 — known reason ("checkmate") parses + dispatches GAME_OVER', () => {
    const h = setupHook();
    act(() =>
      h.actions.endGameFromServer(
        {
          winnerId: '0xwhite',
          loserId: '0xblack',
          winnerDisplay: 'win',
          loserDisplay: 'lose',
          isTie: false,
        },
        'checkmate',
      ),
    );
    expect(h.state.gameOver).toBe(true);
    expect(h.state.gameOverReason).toBe('checkmate');
    expect(h.onGameOver).toHaveBeenCalledTimes(1);
  });

  it('UCA.6 — unknown reason falls back to "draw" with contract_drift log', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const h = setupHook();
    act(() =>
      h.actions.endGameFromServer(
        {
          winnerId: '',
          loserId: '',
          winnerDisplay: 'x',
          loserDisplay: 'x',
          isTie: true,
        },
        'time-forfeit-future',
      ),
    );
    const payload = findStructuredLog(errorSpy, 'chess:contract_drift');
    expect(payload).toMatchObject({
      action: 'chess:contract_drift',
      received: 'time-forfeit-future',
      fallback: 'draw',
    });
    expect(h.state.gameOverReason).toBe('draw');
  });
});

describe('useChessActions — double-fire absorption', () => {
  it('UCA.7 — second pathway after resultSent absorbs with structured log', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const h = setupHook();
    act(() => h.actions.endGame('white', 'checkmate'));
    // Simulate a second pathway racing: reset gameOverRef but not resultSentRef.
    h.gameOverRef.current = false;
    act(() => h.actions.endGame('black', 'resign'));
    expect(h.onGameOver).toHaveBeenCalledTimes(1);
    expect(findStructuredLog(errorSpy, 'chess:game_over_double_fire')).not.toBeNull();
  });
});

describe('useChessActions — checkGameState', () => {
  it('UCA.8 — checkmate position fires endGame with "checkmate"', () => {
    // Fool's mate position with black to move and in mate.
    const h = setupHook({
      fen: 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3',
    });
    let ended: boolean | undefined;
    act(() => {
      ended = h.actions.checkGameState();
    });
    expect(ended).toBe(true);
    expect(h.state.gameOverReason).toBe('checkmate');
  });

  it('UCA.9 — non-terminal position returns false', () => {
    const h = setupHook();
    let ended: boolean | undefined;
    act(() => {
      ended = h.actions.checkGameState();
    });
    expect(ended).toBe(false);
    expect(h.state.gameOver).toBe(false);
  });
});

describe('useChessActions — handlePieceDrop (mock mode)', () => {
  it('UCA.10 — gameOver state: returns false', () => {
    const h = setupHook({ isMockMode: true, initialState: { gameOver: true } });
    let result: boolean | undefined;
    act(() => {
      result = h.actions.handlePieceDrop('e2', 'e4');
    });
    expect(result).toBe(false);
  });

  it('UCA.11 — !isPlayerTurn: returns false', () => {
    const h = setupHook({ isMockMode: true, isPlayerTurn: false });
    let result: boolean | undefined;
    act(() => {
      result = h.actions.handlePieceDrop('e2', 'e4');
    });
    expect(result).toBe(false);
  });

  it('UCA.12 — illegal move returns false (chess.js throws caught silently)', () => {
    const h = setupHook({ isMockMode: true });
    let result: boolean | undefined;
    act(() => {
      result = h.actions.handlePieceDrop('a1', 'h8');
    });
    expect(result).toBe(false);
  });

  it('UCA.13 — legal move: pushes move-log entry, dispatches MOVE_APPLIED, returns true', () => {
    const h = setupHook({ isMockMode: true });
    let result: boolean | undefined;
    act(() => {
      result = h.actions.handlePieceDrop('e2', 'e4');
    });
    expect(result).toBe(true);
    expect(h.moveLogRef.current).toHaveLength(1);
    expect(h.moveLogRef.current[0]).toMatchObject({
      move: 'e2e4',
      legalMoves: 20,
      isPlayer: true,
    });
  });
});

describe('useChessActions — handlePieceDrop (production mode)', () => {
  it('UCA.14 — legal move sends UCI to server + stores preMoveFen for rollback', () => {
    const h = setupHook({ isMockMode: false });
    act(() => {
      h.actions.handlePieceDrop('e2', 'e4');
    });
    expect(h.sendMove).toHaveBeenCalledTimes(1);
    expect(h.sendMove.mock.calls[0][0]).toBe('e2e4');
    expect(h.preMoveFenRef.current).toBeTruthy();
  });
});

describe('useChessActions — handleResign', () => {
  it('UCA.15 — first call: dispatches CONFIRM_RESIGN_TOGGLE, does NOT send', () => {
    const h = setupHook({ isMockMode: false });
    act(() => h.actions.handleResign());
    expect(h.state.confirmResign).toBe(true);
    expect(h.sendResign).not.toHaveBeenCalled();
  });

  it('UCA.16 — confirmed + production: sends resign to server', () => {
    const h = setupHook({ isMockMode: false, initialState: { confirmResign: true } });
    act(() => h.actions.handleResign());
    expect(h.sendResign).toHaveBeenCalledTimes(1);
  });

  it('UCA.17 — confirmed + mock mode: triggers local endGame with opponent as winner', () => {
    const h = setupHook({ isMockMode: true, initialState: { confirmResign: true } });
    act(() => h.actions.handleResign());
    expect(h.onGameOver).toHaveBeenCalledTimes(1);
    const result = h.onGameOver.mock.calls[0][0];
    expect(result.winnerId).toBe('0xblack'); // opponentColor
    expect(result.winnerDisplay).toBe('Rival se rindió');
  });

  it('UCA.18 — gameOver state: handleResign is a no-op', () => {
    const h = setupHook({ initialState: { gameOver: true } });
    act(() => h.actions.handleResign());
    expect(h.sendResign).not.toHaveBeenCalled();
  });
});

describe('useChessActions — handleDrawOffer (mock auto-accept)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('UCA.19 — mock mode: dispatches DRAW_OFFERED + schedules auto-accept after 1s', () => {
    const h = setupHook({ isMockMode: true });
    act(() => h.actions.handleDrawOffer());
    expect(h.state.drawOffered).toBe(true);
    expect(h.drawTimerRef.current).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(h.onGameOver).toHaveBeenCalledTimes(1);
    const result = h.onGameOver.mock.calls[0][0];
    expect(result.isTie).toBe(true);
  });

  it('UCA.20 — production mode: dispatches DRAW_OFFERED + sends to server (no timer)', () => {
    const h = setupHook({ isMockMode: false });
    act(() => h.actions.handleDrawOffer());
    expect(h.state.drawOffered).toBe(true);
    expect(h.sendDrawOffer).toHaveBeenCalledTimes(1);
    expect(h.drawTimerRef.current).toBeNull();
  });

  it('UCA.21 — already drawOffered: no-op', () => {
    const h = setupHook({ isMockMode: false, initialState: { drawOffered: true } });
    act(() => h.actions.handleDrawOffer());
    expect(h.sendDrawOffer).not.toHaveBeenCalled();
  });
});

describe('useChessActions — handleDrawAccept', () => {
  it('UCA.22 — opponentOfferedDraw + production: sendDrawAccept invoked', () => {
    const h = setupHook({ isMockMode: false, initialState: { opponentOfferedDraw: true } });
    act(() => h.actions.handleDrawAccept());
    expect(h.sendDrawAccept).toHaveBeenCalledTimes(1);
  });

  it('UCA.23 — no opponentOfferedDraw: no-op', () => {
    const h = setupHook({ isMockMode: false });
    act(() => h.actions.handleDrawAccept());
    expect(h.sendDrawAccept).not.toHaveBeenCalled();
  });

  it('UCA.24 — gameOver: no-op', () => {
    const h = setupHook({ initialState: { gameOver: true, opponentOfferedDraw: true } });
    act(() => h.actions.handleDrawAccept());
    expect(h.sendDrawAccept).not.toHaveBeenCalled();
  });
});
