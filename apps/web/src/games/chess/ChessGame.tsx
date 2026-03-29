'use client';

import { useState, useEffect, useRef } from 'react';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { motion, AnimatePresence } from 'framer-motion';
import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { Flag, Handshake } from '@phosphor-icons/react';
import { spring } from '@/shared/lib/motion';
import { truncateAddress } from '@/shared/lib/format';
import { ChessBoard } from '@/games/chess/ChessBoard';
import { ClockRow } from '@/games/chess/ClockRow';
import { useChessBot } from '@/games/chess/useChessBot';
import { useChessTimer } from '@/games/chess/useChessTimer';
import { mapChessResult } from '@/games/chess/resolver';
import { analyzeTimingAnomaly } from '@/games/chess/anticheat';
import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';
import type { GameResult } from '@/games/types';

interface ChessGameProps {
  duelId: string;
  playerAddress: string;
  opponentAddress: string;
  /** 'first' = white (moves first), 'second' = black */
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

/**
 * Main chess game component with interactive board, clocks, and controls.
 *
 * @security MOCK ONLY: Moves are played against a local random bot.
 * Production uses WebSocket chess:move_made events from the worker.
 */
export function ChessGame({
  duelId: _duelId,
  playerAddress,
  opponentAddress,
  playerSide,
  onGameOver,
}: ChessGameProps) {
  const playerColor: 'white' | 'black' = playerSide === 'first' ? 'white' : 'black';

  // Core game state
  const gameRef = useRef(new Chess());
  const [fen, setFen] = useState(gameRef.current.fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  // Game flow state
  const [gameOver, setGameOver] = useState(false);
  const gameOverRef = useRef(false);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [drawOffered, setDrawOffered] = useState(false);

  // Timer refs
  const drawTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Anti-cheat: move log
  const moveLogRef = useRef<MoveLogEntry[]>([]);

  // Derived state
  const game = gameRef.current;
  const activeColor = gameOver ? null : (game.turn() === 'w' ? 'white' : 'black');
  const isPlayerTurn = activeColor === playerColor;
  const opponentColor = playerColor === 'white' ? 'black' : 'white';

  function addressForColor(color: 'white' | 'black') {
    return color === playerColor ? playerAddress : opponentAddress;
  }

  /* -------------------------------- End game -------------------------------- */

  function endGame(
    winner: 'white' | 'black' | null,
    reason: 'checkmate' | 'timeout' | 'resign' | 'draw' | 'stalemate',
  ) {
    if (gameOverRef.current) return;
    gameOverRef.current = true;
    setGameOver(true);
    setGameOverReason(reason);

    const winnerAddr = winner ? addressForColor(winner) : null;
    const loserAddr = winner
      ? addressForColor(winner === 'white' ? 'black' : 'white')
      : opponentAddress;

    const timing = analyzeTimingAnomaly(moveLogRef.current);
    if (timing.suspicious) {
      console.error(JSON.stringify({
        action: 'chess:anticheat',
        alert: 'timing_anomaly',
        cv: timing.cv,
        playerMoves: timing.playerMoveCount,
        playerAddress,
      }));
    }

    const result = mapChessResult(winnerAddr, loserAddr, reason);
    setPendingResult(result);
  }

  // Notify parent when a result is ready
  useEffect(() => {
    if (pendingResult) {
      onGameOver(pendingResult);
    }
  }, [pendingResult, onGameOver]);

  /* -------------------------------- Timer ---------------------------------- */

  const { whiteTimeMs, blackTimeMs } = useChessTimer({
    game,
    activeColor,
    gameOver,
    onTimeout: (winner) => endGame(winner, winner ? 'timeout' : 'draw'),
  });

  /* ----------------------------- Check game state ------------------------- */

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

  /* ----------------------------- Bot move --------------------------------- */

  useChessBot({
    game,
    gameOver,
    isPlayerTurn,
    moveLogRef,
    onMoveApplied: (from, to) => {
      setFen(game.fen());
      setLastMove({ from, to });
    },
    checkGameState,
  });

  /* ----------------------------- Player move ------------------------------ */

  function handlePieceDrop(sourceSquare: string, targetSquare: string): boolean {
    if (gameOver || !isPlayerTurn) return false;

    const previousFen = game.fen();
    const legalMovesBeforeMove = game.moves().length;

    let move;
    try {
      move = game.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q',
      });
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

    setFen(game.fen());
    setLastMove({ from: move.from, to: move.to });
    setConfirmResign(false);
    setDrawOffered(false);
    checkGameState();

    return true;
  }

  /* ----------------------------- Resign / Draw ----------------------------- */

  function handleResign() {
    if (gameOver) return;
    if (!confirmResign) {
      setConfirmResign(true);
      return;
    }
    endGame(opponentColor, 'resign');
  }

  function handleDrawOffer() {
    if (gameOver || drawOffered) return;
    setDrawOffered(true);
    // MOCK: bot auto-accepts after 1 second
    drawTimerRef.current = setTimeout(() => {
      if (!gameOver) endGame(null, 'draw');
    }, 1000);
  }

  useMountEffect(() => {
    return () => {
      if (drawTimerRef.current) clearTimeout(drawTimerRef.current);
    };
  });

  /* -------------------------------- Render --------------------------------- */

  return (
    <div className="flex flex-col items-center gap-3 w-full" aria-label="Partida de ajedrez">
      <div className="flex items-center justify-between w-full max-w-[440px]">
        <span className="text-xs text-text-dimmed font-mono truncate">
          {truncateAddress(opponentAddress)}
        </span>
      </div>

      <div className="w-full max-w-[440px]">
        <ClockRow
          label="Oponente"
          timeMs={opponentColor === 'white' ? whiteTimeMs : blackTimeMs}
          isActive={activeColor === opponentColor}
        />
      </div>

      <ChessBoard
        position={fen}
        onPieceDrop={handlePieceDrop}
        boardOrientation={playerColor}
        disabled={gameOver || !isPlayerTurn}
        lastMove={lastMove}
        getLegalMoves={(square) => {
          const moves = game.moves({ square: square as Square, verbose: true });
          return moves.map((m) => ({ to: m.to, isCapture: !!m.captured }));
        }}
      />

      <div className="w-full max-w-[440px]">
        <ClockRow
          label="Tu reloj"
          timeMs={playerColor === 'white' ? whiteTimeMs : blackTimeMs}
          isActive={activeColor === playerColor}
        />
      </div>

      <div className="flex items-center justify-between w-full max-w-[440px]">
        <span className="text-xs text-text-dimmed font-mono truncate">
          {truncateAddress(playerAddress)}
        </span>
      </div>

      <AnimatePresence mode="wait">
        {gameOver ? (
          <motion.div
            key="game-over"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={spring.bouncy}
            className="rounded-lg border border-accent px-4 py-2 text-center"
          >
            {gameOverReason && (
              <p className="text-sm font-bold text-accent">
                {gameOverReason === 'checkmate' && 'Jaque mate'}
                {gameOverReason === 'timeout' && 'Tiempo agotado'}
                {gameOverReason === 'resign' && 'Rendición'}
                {gameOverReason === 'draw' && 'Tablas'}
                {gameOverReason === 'stalemate' && 'Ahogado — tablas'}
              </p>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="controls"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex items-center gap-3 w-full max-w-[440px]"
          >
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              transition={spring.press}
              onClick={handleResign}
              className={`flex-1 flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                confirmResign
                  ? 'border-danger bg-danger/10 text-danger'
                  : 'border-border-default text-text-muted hover:text-text-primary hover:border-border-hover'
              }`}
              aria-label={confirmResign ? 'Confirmar rendición' : 'Rendirse'}
            >
              <Flag size={16} weight="light" />
              {confirmResign ? 'Confirmar' : 'Rendirse'}
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              transition={spring.press}
              onClick={handleDrawOffer}
              disabled={drawOffered}
              className={`flex-1 flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                drawOffered
                  ? 'border-border-default text-text-dimmed cursor-not-allowed opacity-50'
                  : 'border-border-default text-text-muted hover:text-text-primary hover:border-border-hover'
              }`}
              aria-label={drawOffered ? 'Tablas ofrecidas' : 'Ofrecer tablas'}
            >
              <Handshake size={16} weight="light" />
              {drawOffered ? 'Tablas ofrecidas...' : 'Ofrecer tablas'}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
