'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Chess } from 'chess.js';
import { Flag, Handshake } from '@phosphor-icons/react';
import { spring } from '@/shared/lib/motion';
import { truncateAddress } from '@/shared/lib/format';
import { ChessBoard } from '@/games/chess/ChessBoard';
import { getRandomMove, getBotDelay } from '@/games/chess/MockChessBot';
import { mapChessResult } from '@/games/chess/resolver';
import { analyzeTimingAnomaly } from '@/games/chess/anticheat';
import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';
import type { GameResult } from '@/games/types';

/* ---------------------------------------------------------------------------
 * Props
 * --------------------------------------------------------------------------- */

interface ChessGameProps {
  duelId: string;
  playerAddress: string;
  opponentAddress: string;
  /** 'first' = white (moves first), 'second' = black */
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

/* ---------------------------------------------------------------------------
 * Constants
 * --------------------------------------------------------------------------- */

/** Starting time per player in milliseconds (1 minute bullet) */
const INITIAL_TIME_MS = 60_000;

/** Clock tick interval in milliseconds */
const CLOCK_TICK_MS = 100;

/* ---------------------------------------------------------------------------
 * Helpers
 * --------------------------------------------------------------------------- */

/**
 * Check if the given color has sufficient material to deliver checkmate.
 * FIDE rule: if your opponent's clock runs out but you cannot checkmate
 * by any legal sequence of moves, the result is a draw (not a win).
 *
 * Insufficient material (cannot mate):
 * - King alone
 * - King + bishop
 * - King + knight
 *
 * Sufficient material (can mate):
 * - King + queen, rook, or pawn
 * - King + 2 bishops
 * - King + bishop + knight
 * - King + 2+ knights (mate is possible in theory)
 */
function hasMatingMaterial(game: InstanceType<typeof Chess>, color: 'w' | 'b'): boolean {
  const board = game.board();
  const pieces: string[] = [];

  for (const row of board) {
    for (const sq of row) {
      if (sq && sq.color === color && sq.type !== 'k') {
        pieces.push(sq.type);
      }
    }
  }

  // No pieces besides king = cannot mate
  if (pieces.length === 0) return false;

  // Any queen, rook, or pawn = can mate
  if (pieces.some((p) => p === 'q' || p === 'r' || p === 'p')) return true;

  // 2+ pieces (any combination of bishops/knights) = can mate
  if (pieces.length >= 2) return true;

  // Exactly 1 piece: bishop or knight alone cannot mate
  return false;
}

/* ---------------------------------------------------------------------------
 * Component
 * --------------------------------------------------------------------------- */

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
  // Derive chess-specific color from generic side assignment
  const playerColor: 'white' | 'black' = playerSide === 'first' ? 'white' : 'black';

  // Core game state
  const gameRef = useRef(new Chess());
  const [fen, setFen] = useState(gameRef.current.fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  // Clock state
  const [whiteTimeMs, setWhiteTimeMs] = useState(INITIAL_TIME_MS);
  const [blackTimeMs, setBlackTimeMs] = useState(INITIAL_TIME_MS);
  const lastTickRef = useRef<number>(Date.now());

  // Game flow state
  const [gameOver, setGameOver] = useState(false);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [drawOffered, setDrawOffered] = useState(false);

  // Timer refs
  const drawTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Anti-cheat: move log (useRef to avoid re-renders)
  const moveLogRef = useRef<MoveLogEntry[]>([]);

  // Derived state
  const game = gameRef.current;
  const activeColor = gameOver ? null : (game.turn() === 'w' ? 'white' : 'black');
  const isPlayerTurn = activeColor === playerColor;
  const opponentColor = playerColor === 'white' ? 'black' : 'white';

  // Map color to address
  const addressForColor = useCallback(
    (color: 'white' | 'black') =>
      color === playerColor ? playerAddress : opponentAddress,
    [playerColor, playerAddress, opponentAddress],
  );

  /* -------------------------------- End game -------------------------------- */

  const endGame = useCallback(
    (
      winner: 'white' | 'black' | null,
      reason: 'checkmate' | 'timeout' | 'resign' | 'draw' | 'stalemate',
    ) => {
      if (gameOver) return;
      setGameOver(true);
      setGameOverReason(reason);

      const winnerAddr = winner ? addressForColor(winner) : null;
      const loserAddr = winner
        ? addressForColor(winner === 'white' ? 'black' : 'white')
        : opponentAddress;

      // Anti-cheat: run timing analysis on game end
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
      // Defer onGameOver via state to avoid setState-during-render
      // when endGame is called from the clock tick useEffect
      setPendingResult(result);
    },
    [gameOver, addressForColor, opponentAddress, playerAddress],
  );

  // Notify parent when a result is ready — separated from endGame to avoid
  // "Cannot update component while rendering" when called from useEffect tick
  useEffect(() => {
    if (pendingResult) {
      onGameOver(pendingResult);
    }
  }, [pendingResult, onGameOver]);

  /* ------------------------------ Clock tick ------------------------------ */

  useEffect(() => {
    if (gameOver || activeColor === null) return;

    lastTickRef.current = Date.now();

    const interval = setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      if (activeColor === 'white') {
        setWhiteTimeMs((prev) => {
          const next = prev - delta;
          if (next <= 0) {
            // FIDE rule: if the winner cannot checkmate by any legal sequence,
            // timeout = draw (not victory). Check if black has mating material.
            const winner = hasMatingMaterial(game, 'b') ? 'black' : null;
            endGame(winner, winner ? 'timeout' : 'draw');
            return 0;
          }
          return next;
        });
      } else {
        setBlackTimeMs((prev) => {
          const next = prev - delta;
          if (next <= 0) {
            const winner = hasMatingMaterial(game, 'w') ? 'white' : null;
            endGame(winner, winner ? 'timeout' : 'draw');
            return 0;
          }
          return next;
        });
      }
    }, CLOCK_TICK_MS);

    return () => clearInterval(interval);
  }, [activeColor, gameOver, endGame]);

  /* ----------------------------- Check game state ------------------------- */

  const checkGameState = useCallback(() => {
    if (game.isCheckmate()) {
      // The side whose turn it is has been checkmated — the OTHER side wins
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
  }, [game, endGame]);

  /* ----------------------------- Bot move --------------------------------- */

  useEffect(() => {
    if (gameOver || isPlayerTurn) return;

    const delay = getBotDelay();
    const timer = setTimeout(() => {
      const uci = getRandomMove(game);
      if (!uci) return;

      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;

      // Capture state before the move for the log
      const previousFen = game.fen();
      const legalMovesBeforeMove = game.moves().length;

      const move = game.move({ from, to, promotion });
      if (move) {
        moveLogRef.current.push({
          move: uci,
          fen: previousFen,
          timestamp: Date.now(),
          legalMoves: legalMovesBeforeMove,
          isPlayer: false,
        });
        setFen(game.fen());
        setLastMove({ from: move.from, to: move.to });
        checkGameState();
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [fen, gameOver, isPlayerTurn, game, checkGameState]);

  /* ----------------------------- Player move ------------------------------ */

  function handlePieceDrop(sourceSquare: string, targetSquare: string): boolean {
    if (gameOver || !isPlayerTurn) return false;

    // Capture state before the move for the anti-cheat log
    const previousFen = game.fen();
    const legalMovesBeforeMove = game.moves().length;

    // Attempt the move — chess.js throws on illegal moves (v1.0+)
    let move;
    try {
      move = game.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q', // Always promote to queen for simplicity
      });
    } catch {
      return false; // Illegal move — snap piece back silently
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

  /* ----------------------------- Resign ----------------------------------- */

  function handleResign() {
    if (gameOver) return;

    if (!confirmResign) {
      setConfirmResign(true);
      return;
    }

    endGame(opponentColor, 'resign');
  }

  /* ----------------------------- Draw offer ------------------------------- */

  function handleDrawOffer() {
    if (gameOver || drawOffered) return;
    setDrawOffered(true);

    // MOCK: bot auto-accepts after 1 second
    drawTimerRef.current = setTimeout(() => {
      if (!gameOver) {
        endGame(null, 'draw');
      }
    }, 1000);
  }

  // Cleanup draw timer on unmount
  useEffect(() => {
    return () => {
      if (drawTimerRef.current) clearTimeout(drawTimerRef.current);
    };
  }, []);

  /* ----------------------------- Truncate address — imported from shared -- */

  /* -------------------------------- Render --------------------------------- */

  return (
    <div className="flex flex-col items-center gap-3 w-full" aria-label="Partida de ajedrez">
      {/* Opponent info */}
      <div className="flex items-center justify-between w-full max-w-[440px]">
        <span className="text-xs text-text-dimmed font-mono truncate">
          {truncateAddress(opponentAddress)}
        </span>
      </div>

      {/* Opponent clock */}
      <div className="w-full max-w-[440px]">
        <ClockRow
          label="Oponente"
          timeMs={opponentColor === 'white' ? whiteTimeMs : blackTimeMs}
          isActive={activeColor === opponentColor}
        />
      </div>

      {/* Board */}
      <ChessBoard
        position={fen}
        onPieceDrop={handlePieceDrop}
        boardOrientation={playerColor}
        disabled={gameOver || !isPlayerTurn}
        lastMove={lastMove}
        getLegalMoves={(square) => {
          const moves = game.moves({ square, verbose: true });
          return moves.map((m) => ({ to: m.to, isCapture: !!m.captured }));
        }}
      />

      {/* Player clock */}
      <div className="w-full max-w-[440px]">
        <ClockRow
          label="Tu reloj"
          timeMs={playerColor === 'white' ? whiteTimeMs : blackTimeMs}
          isActive={activeColor === playerColor}
        />
      </div>

      {/* Player info */}
      <div className="flex items-center justify-between w-full max-w-[440px]">
        <span className="text-xs text-text-dimmed font-mono truncate">
          {truncateAddress(playerAddress)}
        </span>
      </div>

      {/* Game over banner / Controls — AnimatePresence for smooth transition */}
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

/* -------------------------------- Internal -------------------------------- */

/**
 * Compact single-clock row used in the game layout.
 * Full dual-clock component (ChessClocks) is available for other contexts.
 */
function ClockRow({
  label,
  timeMs,
  isActive,
}: {
  label: string;
  timeMs: number;
  isActive: boolean;
}) {
  const isWarning = timeMs < 10_000 && timeMs > 5_000;
  const isDanger = timeMs <= 5_000;

  const colorClass = isDanger
    ? 'text-danger'
    : isWarning
      ? 'text-warning'
      : 'text-text-primary';

  const borderClass = isActive
    ? 'border-accent'
    : 'border-border-default opacity-50';

  const totalSeconds = Math.max(0, timeMs) / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const tenths = Math.floor((totalSeconds % 1) * 10);

  const display =
    totalSeconds < 10
      ? `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`;

  return (
    <motion.div
      animate={{ scale: isActive ? 1.02 : 1 }}
      transition={spring.gentle}
      className={`flex items-center justify-between rounded-lg border px-3 py-1.5 transition-all duration-200 ${borderClass}`}
      aria-label={`${label}: ${display}`}
    >
      <span className="text-[10px] uppercase tracking-widest text-text-dimmed">
        {label}
      </span>
      {/* Intentional tween (not spring): spring with repeatType:"mirror" produces
         irregular timing on infinite loops, which is undesirable for a steady
         clock warning blink. Tween guarantees uniform 1s cadence. */}
      <motion.span
        animate={isDanger && isActive ? { opacity: [1, 0.5, 1] } : { opacity: 1 }}
        transition={isDanger && isActive ? { duration: 1, repeat: Infinity } : spring.gentle}
        className={`font-mono text-lg font-bold tabular-nums ${colorClass}`}
      >
        {display}
      </motion.span>
    </motion.div>
  );
}
