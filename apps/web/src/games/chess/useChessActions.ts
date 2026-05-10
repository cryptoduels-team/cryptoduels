'use client';

import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';
import type { Chess } from 'chess.js';
import type { Dispatch, MutableRefObject } from 'react';
import { analyzeTimingAnomaly } from '@/games/chess/anticheat';
import {
  type ChessGameAction,
  type ChessGameOverReason,
  type ChessGameState,
  parseChessGameOverReason,
} from '@/games/chess/chess-game-reducer';
import { mapChessResult } from '@/games/chess/resolver';
import type { GameResult } from '@/games/types';
import { IS_MOCK_MODE } from '@/shared/lib/env';

interface UseChessActionsProps {
  game: Chess;
  state: ChessGameState;
  dispatch: Dispatch<ChessGameAction>;
  isPlayerTurn: boolean;
  opponentColor: 'white' | 'black';
  playerAddress: string;
  addressForColor: (color: 'white' | 'black') => string;
  gameOverRef: MutableRefObject<boolean>;
  resultSentRef: MutableRefObject<boolean>;
  preMoveFenRef: MutableRefObject<string | null>;
  drawTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  moveLogRef: MutableRefObject<MoveLogEntry[]>;
  sendMove: (uci: string, fen: string) => void;
  sendResign: () => void;
  sendDrawOffer: () => void;
  sendDrawAccept: () => void;
  onGameOver: (result: GameResult) => void;
}

interface ChessActions {
  endGame: (winner: 'white' | 'black' | null, reason: ChessGameOverReason) => void;
  endGameFromServer: (result: GameResult, reason: string) => void;
  checkGameState: () => boolean;
  handlePieceDrop: (sourceSquare: string, targetSquare: string) => boolean;
  handleResign: () => void;
  handleDrawOffer: () => void;
  handleDrawAccept: () => void;
}

/**
 * Encapsulates all ChessGame action handlers + game-end logic. Exists to
 * keep the host component below the react-doctor `no-giant-component`
 * threshold; the host is responsible for the refs, the reducer, and the
 * I/O hooks (WS, bot, timer), while this hook owns the imperative glue.
 *
 * Why a hook (not a plain function): the actions close over `state`,
 * `dispatch`, and the refs — packaging them once per render keeps the
 * call sites at the host short and stable, and the React Compiler can
 * memoize the resulting object naturally.
 */
export function useChessActions({
  game,
  state,
  dispatch,
  isPlayerTurn,
  opponentColor,
  playerAddress,
  // playerColor removed — addressForColor() encapsulates the mapping; the
  // hook itself never needs to know the local player's color directly.
  addressForColor,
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
}: UseChessActionsProps): ChessActions {
  function fireOnGameOver(result: GameResult) {
    if (resultSentRef.current) {
      // Two pathways raced to end the duel (e.g. mock checkmate + WS game-over).
      // The first call wins; this second call would normally be silent. Log it
      // so divergent winners between local detection and server adjudication
      // surface in telemetry instead of being silently absorbed.
      console.error(
        JSON.stringify({
          action: 'chess:game_over_double_fire',
          absorbed: result,
        }),
      );
      return;
    }
    resultSentRef.current = true;
    onGameOver(result);
  }

  function endGame(winner: 'white' | 'black' | null, reason: ChessGameOverReason) {
    if (gameOverRef.current) return;
    gameOverRef.current = true;

    const winnerAddr = winner ? addressForColor(winner) : null;
    const loserAddr = winner ? addressForColor(winner === 'white' ? 'black' : 'white') : '';

    const timing = analyzeTimingAnomaly(moveLogRef.current);
    if (timing.suspicious) {
      console.error(
        JSON.stringify({
          action: 'chess:anticheat',
          alert: 'timing_anomaly',
          cv: timing.cv,
          playerMoves: timing.playerMoveCount,
          playerAddress,
        }),
      );
    }

    const result = mapChessResult(winnerAddr, loserAddr, reason);
    dispatch({ type: 'GAME_OVER', reason, result });
    fireOnGameOver(result);
  }

  function endGameFromServer(result: GameResult, reason: string) {
    if (gameOverRef.current) return;
    gameOverRef.current = true;
    // Validate against the canonical union — any unknown reason from the
    // server normalises to 'draw' so the UI never shows a misleading label.
    // The actual winner still comes from the GameResult payload.
    dispatch({ type: 'GAME_OVER', reason: parseChessGameOverReason(reason), result });
    fireOnGameOver(result);
  }

  function checkGameState() {
    if (game.isCheckmate()) {
      const winner = game.turn() === 'w' ? 'black' : 'white';
      endGame(winner, 'checkmate');
      return true;
    }
    if (game.isStalemate()) {
      endGame(null, 'stalemate');
      return true;
    }
    if (game.isDraw()) {
      endGame(null, 'draw');
      return true;
    }
    return false;
  }

  function handlePieceDrop(sourceSquare: string, targetSquare: string): boolean {
    if (state.gameOver || !isPlayerTurn) return false;

    const previousFen = game.fen();
    const legalMovesBeforeMove = game.moves().length;

    let move: ReturnType<typeof game.move> | undefined;
    try {
      move = game.move({ from: sourceSquare, to: targetSquare, promotion: 'q' });
    } catch {
      return false;
    }

    if (!move) return false;

    moveLogRef.current.push({
      move: `${sourceSquare}${targetSquare}`,
      fen: previousFen,
      timestamp: Date.now(),
      legalMoves: legalMovesBeforeMove,
      isPlayer: true,
    });

    // Apply optimistically (also clears stale resign/draw confirmations)
    dispatch({
      type: 'MOVE_APPLIED',
      fen: game.fen(),
      lastMove: { from: move.from, to: move.to },
    });

    if (!IS_MOCK_MODE) {
      // Production: send to server and save FEN for rollback
      const uci = `${sourceSquare}${targetSquare}${move.promotion ? move.promotion : ''}`;
      preMoveFenRef.current = previousFen;
      sendMove(uci, game.fen());
    } else {
      // Mock: check locally
      checkGameState();
    }

    return true;
  }

  function handleResign() {
    if (state.gameOver) return;
    if (!state.confirmResign) {
      dispatch({ type: 'CONFIRM_RESIGN_TOGGLE' });
      return;
    }

    if (!IS_MOCK_MODE) {
      sendResign();
    } else {
      endGame(opponentColor, 'resign');
    }
  }

  function handleDrawOffer() {
    if (state.gameOver || state.drawOffered) return;

    // Common state mutation hoisted out of the branches — the only difference
    // between mock and production is the side effect afterward.
    dispatch({ type: 'DRAW_OFFERED' });

    if (!IS_MOCK_MODE) {
      sendDrawOffer();
    } else {
      // MOCK: bot auto-accepts after 1 second
      drawTimerRef.current = setTimeout(() => {
        if (!gameOverRef.current) endGame(null, 'draw');
      }, 1000);
    }
  }

  function handleDrawAccept() {
    if (state.gameOver || !state.opponentOfferedDraw) return;
    if (!IS_MOCK_MODE) {
      sendDrawAccept();
      // Server will send chess:game_over
    }
  }

  return {
    endGame,
    endGameFromServer,
    checkGameState,
    handlePieceDrop,
    handleResign,
    handleDrawOffer,
    handleDrawAccept,
  };
}
