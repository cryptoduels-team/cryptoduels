'use client';

import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';
import { Flag, Handshake } from '@phosphor-icons/react';
import type { Square } from 'chess.js';
import { Chess } from 'chess.js';
import { AnimatePresence, m } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { analyzeTimingAnomaly } from '@/games/chess/anticheat';
import { ChessBoard } from '@/games/chess/ChessBoard';
import { ClockRow } from '@/games/chess/ClockRow';
import { mapChessResult } from '@/games/chess/resolver';
import { useChessBot } from '@/games/chess/useChessBot';
import { useChessTimer } from '@/games/chess/useChessTimer';
import { useChessWebSocket } from '@/games/chess/useChessWebSocket';
import type { GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { truncateAddress } from '@/shared/lib/format';
import { spring } from '@/shared/lib/motion';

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
 * Supports two modes:
 * - MOCK: Moves played against a local random bot (useChessBot).
 * - PRODUCTION: Moves sent to server via WS, opponent moves received via
 *   chess:move_made. Game end determined by chess:game_over (authoritative).
 */
export function ChessGame({
  duelId,
  playerAddress,
  opponentAddress,
  playerSide,
  onGameOver,
}: ChessGameProps) {
  const playerColor: 'white' | 'black' = playerSide === 'first' ? 'white' : 'black';

  // Core game state
  const gameRef = useRef(new Chess());
  const [fen, setFen] = useState(() => gameRef.current.fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  // Game flow state
  const [gameOver, setGameOver] = useState(false);
  const gameOverRef = useRef(false);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [drawOffered, setDrawOffered] = useState(false);
  const [opponentOfferedDraw, setOpponentOfferedDraw] = useState(false);

  // For production mode: store last FEN before optimistic move for rollback
  const preMoveFenRef = useRef<string | null>(null);

  const drawTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Anti-cheat: move log
  const moveLogRef = useRef<MoveLogEntry[]>([]);

  // Derived state
  const game = gameRef.current;
  const activeColor = gameOver ? null : game.turn() === 'w' ? 'white' : 'black';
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
    setPendingResult(result);
  }

  /**
   * End game from a server-authoritative GameResult (production mode).
   * Bypasses address mapping since the server already provides the winner address.
   */
  function endGameFromServer(result: GameResult, reason: string) {
    if (gameOverRef.current) return;
    gameOverRef.current = true;
    setGameOver(true);
    setGameOverReason(reason);
    setPendingResult(result);
  }

  // Reducer-driven state transition (pendingResult: null → result) fires the
  // parent's onGameOver callback. NOT a simulated event handler — no element
  // to attach a listener to.
  // react-doctor-disable-next-line no-effect-event-handler, react-doctor/no-effect-event-handler
  useEffect(() => {
    if (pendingResult) {
      onGameOver(pendingResult);
    }
  }, [pendingResult, onGameOver]);

  /* -------------------------------- Timer ---------------------------------- */

  const { whiteTimeMs, blackTimeMs, syncTime } = useChessTimer({
    game,
    activeColor,
    gameOver,
    onTimeout: IS_MOCK_MODE
      ? (winner) => endGame(winner, winner ? 'timeout' : 'draw')
      : () => {
          // In production mode, timeouts are server-authoritative.
          // Do NOT lock the board here — the client timer can drift 1-2s from
          // the server. The board locks when chess:game_over arrives (gameOver=true).
          // The server's clock is the single source of truth for who timed out.
        },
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

  /* ----------------------------- WebSocket (production) -------------------- */

  const { sendMove, sendResign, sendDrawOffer, sendDrawAccept } = useChessWebSocket({
    duelId,
    playerAddress,
    opponentAddress,
    gameOver,
    onMoveMade: (move, serverFen, wTime, bTime) => {
      // Apply move from server. In production both player's own moves (echo)
      // and opponent moves arrive here. We trust the server FEN as authoritative.
      const from = move.slice(0, 2);
      const to = move.slice(2, 4);
      const promotion = move.length > 4 ? move[4] : undefined;

      // If the local game is behind (opponent move), apply it
      const currentFen = game.fen();
      if (currentFen !== serverFen) {
        try {
          game.move({ from, to, promotion });
        } catch {
          // If the move can't be applied locally, force-sync from server FEN
          game.load(serverFen);
        }
        setFen(game.fen());
        setLastMove({ from, to });
      }

      // Sync clocks from server timestamps
      syncTime(wTime, bTime);
      preMoveFenRef.current = null; // Clear rollback state
    },
    onGameOver: (result, reason) => {
      endGameFromServer(result, reason);
    },
    onDrawOffered: (by) => {
      if (by !== playerAddress) {
        setOpponentOfferedDraw(true);
      }
    },
    onIllegalMoveRejected: () => {
      // Revert optimistic move — restore the FEN before the rejected move
      if (preMoveFenRef.current) {
        game.load(preMoveFenRef.current);
        setFen(game.fen());
        preMoveFenRef.current = null;
      }
    },
  });

  /* ----------------------------- Bot move (mock only) --------------------- */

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

    let move: ReturnType<typeof game.move> | undefined;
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

    // Apply optimistically
    setFen(game.fen());
    setLastMove({ from: move.from, to: move.to });
    setConfirmResign(false);
    setDrawOffered(false);
    setOpponentOfferedDraw(false);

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

  /* ----------------------------- Resign / Draw ----------------------------- */

  function handleResign() {
    if (gameOver) return;
    if (!confirmResign) {
      setConfirmResign(true);
      return;
    }

    if (!IS_MOCK_MODE) {
      // Production: send resign to server, wait for chess:game_over
      sendResign();
    } else {
      endGame(opponentColor, 'resign');
    }
  }

  function handleDrawOffer() {
    if (gameOver || drawOffered) return;

    if (!IS_MOCK_MODE) {
      sendDrawOffer();
      setDrawOffered(true);
    } else {
      setDrawOffered(true);
      // MOCK: bot auto-accepts after 1 second
      drawTimerRef.current = setTimeout(() => {
        if (!gameOver) endGame(null, 'draw');
      }, 1000);
    }
  }

  function handleDrawAccept() {
    if (gameOver || !opponentOfferedDraw) return;
    if (!IS_MOCK_MODE) {
      sendDrawAccept();
      // Server will send chess:game_over
    }
  }

  useMountEffect(() => {
    return () => {
      if (drawTimerRef.current) clearTimeout(drawTimerRef.current);
    };
  });

  /* -------------------------------- Render --------------------------------- */

  return (
    <section className="flex flex-col items-center gap-3 w-full" aria-label="Partida de ajedrez">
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
          return moves.map((m) => ({
            to: m.to,
            // Dot for normal moves, ring for captures.
            // En passant: m.captured is truthy but target square is visually empty → dot.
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

      <div className="flex items-center justify-between w-full max-w-[440px]">
        <span className="text-xs text-text-dimmed font-mono truncate">
          {truncateAddress(playerAddress)}
        </span>
      </div>

      <AnimatePresence mode="wait">
        {gameOver ? (
          <m.div
            key="game-over"
            role="status"
            aria-live="polite"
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
          </m.div>
        ) : (
          <m.div
            key="controls"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex items-center gap-3 w-full max-w-[440px]"
          >
            <m.button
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
            </m.button>

            {opponentOfferedDraw && !IS_MOCK_MODE ? (
              <m.button
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                transition={spring.press}
                onClick={handleDrawAccept}
                className="flex-1 flex items-center justify-center gap-2 rounded-lg border border-accent bg-accent/10 text-accent px-4 py-2 text-sm font-medium transition-colors"
                aria-label="Aceptar tablas"
              >
                <Handshake size={16} weight="light" />
                Aceptar tablas
              </m.button>
            ) : (
              <m.button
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
              </m.button>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </section>
  );
}
