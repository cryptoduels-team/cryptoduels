'use client';

import { Chess } from 'chess.js';
import { AnimatePresence } from 'motion/react';
import { useEffect, useReducer, useRef } from 'react';
import { getRandomMove, getBotDelay } from '@/games/chess/ChessBot';
import { ChessBoard } from '@/games/chess/ChessBoard';
import { ChessControls } from '@/games/chess/ChessControls';
import {
  chessGameReducer,
  initialChessGameState,
} from '@/games/chess/chess-game-reducer';
import { ChessGameOverBadge } from '@/games/chess/ChessGameOverBadge';
import { ClockRow } from '@/games/chess/ClockRow';
import { mapChessResult } from '@/games/chess/resolver';
import { useChessTimer } from '@/games/chess/useChessTimer';
import type { GameResult } from '@/games/types';
import type { Square } from 'chess.js';
import type { PracticeResult } from '@/practice/types';

/** Synthetic address for the bot in practice mode. */
const BOT_ADDRESS = 'practice-machine';
/** Synthetic address for the human player in practice mode. */
const PLAYER_ADDRESS = 'practice-player';

interface PracticeChessGameProps {
  /** Called when the chess game ends — passes a PracticeResult to the parent. */
  onGameOver: (result: PracticeResult) => void;
}

/**
 * Lightweight chess game for practice mode.
 *
 * Differences from ChessGame (production):
 *  - No WebSocket dependency — the bot is driven by ChessBot.getRandomMove() directly.
 *  - No wallet / wagmi / viem imports.
 *  - Uses synthetic player/bot addresses (no wallet required).
 *  - No resign/draw-offer UX complexity beyond "Resign" (keeps it simple for practice).
 *
 * NOTE: Chess timeout/resign from practice mode ends the game locally — there
 * is no on-chain settlement. The board is purely for fun.
 */
export function PracticeChessGame({ onGameOver }: PracticeChessGameProps) {
  const gameRef = useRef(new Chess());
  const [state, dispatch] = useReducer(chessGameReducer, initialChessGameState);

  // Player always plays white in practice (moves first)
  const playerColor = 'white' as const;
  const opponentColor = 'black' as const;

  // react-doctor-disable-next-line react-hooks-js/refs -- accepted deviation: stable Chess instance identity (see ChessGame); render-time deref equals passing the ref
  const game = gameRef.current;
  // react-doctor-disable-next-line react-hooks-js/refs -- accepted deviation: stable Chess instance identity (see ChessGame); render-time deref equals passing the ref
  const activeColor = state.gameOver ? null : game.turn() === 'w' ? 'white' : 'black';
  const isPlayerTurn = activeColor === playerColor;

  const gameOverRef = useRef(false);
  const resultSentRef = useRef(false);
  // Two-step resign: mirrors PracticePongGame's confirmForfeit pattern.
  // First click arms the confirmation (3 s auto-cancel); second click executes endGame.
  const resignTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function endGame(winner: 'white' | 'black' | null) {
    if (gameOverRef.current) return;
    gameOverRef.current = true;

    const reason = winner === null ? 'draw' : 'checkmate';
    const winnerAddr = winner === null ? '' : winner === playerColor ? PLAYER_ADDRESS : BOT_ADDRESS;
    const loserAddr = winner === null ? '' : winner === playerColor ? BOT_ADDRESS : PLAYER_ADDRESS;
    const gameResult: GameResult = mapChessResult(winnerAddr, loserAddr, reason);

    dispatch({ type: 'GAME_OVER', reason, result: gameResult });

    if (!resultSentRef.current) {
      resultSentRef.current = true;
      const practiceResult: PracticeResult = {
        outcome:
          winner === null ? 'draw' : winner === playerColor ? 'win' : 'loss',
        playerResult:
          winner === playerColor ? 'Jaque mate' : winner === null ? 'Tablas' : 'Rendido',
        opponentResult:
          winner === opponentColor ? 'Jaque mate' : winner === null ? 'Tablas' : 'Rendido',
      };
      onGameOver(practiceResult);
    }
  }

  function checkGameState(): boolean {
    if (state.gameOver) return true;
    if (game.isCheckmate()) {
      const currentTurn = game.turn();
      // The player who just moved wins (opponent of current turn)
      endGame(currentTurn === 'w' ? 'black' : 'white');
      return true;
    }
    if (game.isDraw() || game.isStalemate() || game.isInsufficientMaterial() || game.isThreefoldRepetition()) {
      endGame(null);
      return true;
    }
    return false;
  }

  // Bot move loop — fires when it's the bot's turn
  // biome-ignore lint/correctness/useExhaustiveDependencies: game is a mutable Chess instance; fen/gameOver/isPlayerTurn are the real deps
  useEffect(() => {
    if (state.gameOver || isPlayerTurn) return;

    const delay = getBotDelay();
    const timer = setTimeout(() => {
      const uci = getRandomMove(game);
      if (!uci) return;

      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;

      const move = game.move({ from, to, promotion });
      if (move) {
        dispatch({ type: 'MOVE_APPLIED', fen: game.fen(), lastMove: { from: move.from, to: move.to } });
        checkGameState();
      }
    }, delay);

    return () => clearTimeout(timer);
  // react-doctor-disable-next-line react-hooks-js/refs, react-doctor/exhaustive-deps -- accepted deviation: stable Chess instance identity (see ChessGame); render-time deref equals passing the ref
  }, [game.fen(), state.gameOver, isPlayerTurn]);

  // react-doctor-disable-next-line react-hooks-js/refs -- read inside the useEffect callback/dep snapshot, not render output — rule mis-attributes the line
  const { whiteTimeMs, blackTimeMs } = useChessTimer({
    // react-doctor-disable-next-line react-hooks-js/refs -- read inside the useEffect callback/dep snapshot, not render output — rule mis-attributes the line
    game,
    activeColor,
    gameOver: state.gameOver,
    onTimeout: (winner) => endGame(winner),
  });

  // Cleanup resign confirmation timeout on unmount
  // react-doctor-disable-next-line react-doctor/exhaustive-deps -- cleanup-only unmount effect; resignTimeoutRef is a ref, legitimately excluded from deps
  useEffect(() => {
    return () => {
      if (resignTimeoutRef.current) clearTimeout(resignTimeoutRef.current);
    };
  }, []);

  function handlePieceDrop(sourceSquare: string, targetSquare: string): boolean {
    if (!isPlayerTurn || state.gameOver) return false;

    const move = game.move({
      from: sourceSquare,
      to: targetSquare,
      promotion: 'q',
    });

    if (!move) return false;

    dispatch({
      type: 'MOVE_APPLIED',
      fen: game.fen(),
      lastMove: { from: move.from, to: move.to },
    });
    checkGameState();
    return true;
  }

  function handleResign() {
    if (!state.confirmResign) {
      // First click: arm confirmation — mirrors PracticePongGame's two-step forfeit.
      dispatch({ type: 'CONFIRM_RESIGN_TOGGLE' });
      if (resignTimeoutRef.current) clearTimeout(resignTimeoutRef.current);
      resignTimeoutRef.current = setTimeout(() => {
        dispatch({ type: 'CONFIRM_RESIGN_TOGGLE' });
        resignTimeoutRef.current = null;
      }, 3000);
      return;
    }
    // Second click: confirmed — cancel timeout and execute resign.
    if (resignTimeoutRef.current) {
      clearTimeout(resignTimeoutRef.current);
      resignTimeoutRef.current = null;
    }
    endGame(opponentColor);
  }

  return (
    <section className="flex flex-col items-center gap-3 w-full" aria-label="Partida de ajedrez">
      <div className="w-full max-w-[440px]">
        <ClockRow
          label="Máquina"
          // `opponentColor` is currently the literal `'black'` because practice
          // mode hardcodes the player to white. The ternary would let us swap
          // sides later without touching this JSX, but TypeScript flags the
          // dead branch in the literal-typed world we live in today — so we
          // hand back `blackTimeMs` directly. If practice mode ever supports
          // colour choice, restore the ternary together with widening the
          // declarations of `playerColor` / `opponentColor` to `'white' | 'black'`.
          timeMs={blackTimeMs}
          isActive={activeColor === opponentColor}
        />
      </div>

      <ChessBoard
        position={state.fen}
        onPieceDrop={handlePieceDrop}
        boardOrientation={playerColor}
        disabled={state.gameOver || !isPlayerTurn}
        lastMove={state.lastMove}
        getLegalMoves={(square) => {
          const moves = game.moves({ square: square as Square, verbose: true }); // chess.js boundary: getLegalMoves receives string from ChessBoard, Square is a branded string alias — cast is safe
          return moves.map((m) => ({
            to: m.to,
            isCapture: !!m.captured && !m.flags.includes('e'),
          }));
        }}
      />

      <div className="w-full max-w-[440px]">
        <ClockRow
          label="Tu reloj"
          timeMs={playerColor === 'white' ? whiteTimeMs : blackTimeMs}
          isActive={activeColor === playerColor}
        />
      </div>

      <AnimatePresence mode="wait">
        {state.gameOver ? (
          <ChessGameOverBadge reason={state.gameOverReason} />
        ) : (
          <ChessControls
            confirmResign={state.confirmResign}
            drawOffered={false}
            opponentOfferedDraw={false}
            isMockMode={true}
            onResign={handleResign}
            onOfferDraw={() => {}}
            onAcceptDraw={() => {}}
          />
        )}
      </AnimatePresence>
    </section>
  );
}
