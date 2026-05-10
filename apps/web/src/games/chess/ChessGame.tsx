'use client';

import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';
import type { Square } from 'chess.js';
import { Chess } from 'chess.js';
import { AnimatePresence } from 'framer-motion';
import { useReducer, useRef } from 'react';
import { ChessBoard } from '@/games/chess/ChessBoard';
import { ChessControls } from '@/games/chess/ChessControls';
import { chessGameReducer, initialChessGameState } from '@/games/chess/chess-game-reducer';
import { ChessGameOverBadge } from '@/games/chess/ChessGameOverBadge';
import { ClockRow } from '@/games/chess/ClockRow';
import { useChessActions } from '@/games/chess/useChessActions';
import { useChessBot } from '@/games/chess/useChessBot';
import { useChessTimer } from '@/games/chess/useChessTimer';
import { useChessWebSocket } from '@/games/chess/useChessWebSocket';
import type { GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { truncateAddress } from '@/shared/lib/format';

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

  // Core engine — chess.js is mutable and lives in a ref. UI state lives
  // in the reducer below.
  const gameRef = useRef(new Chess());
  const [state, dispatch] = useReducer(chessGameReducer, initialChessGameState);

  // Idempotency guards (the reducer's GAME_OVER branch is idempotent too,
  // but `onGameOver` is a parent prop — we must guarantee single-fire even
  // if two pathways race, e.g. mock checkmate + WS game-over concurrently).
  const gameOverRef = useRef(false);
  const resultSentRef = useRef(false);

  // For production mode: store last FEN before optimistic move for rollback
  const preMoveFenRef = useRef<string | null>(null);

  const drawTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveLogRef = useRef<MoveLogEntry[]>([]);

  // Derived state
  const game = gameRef.current;
  const activeColor = state.gameOver ? null : game.turn() === 'w' ? 'white' : 'black';
  const isPlayerTurn = activeColor === playerColor;
  const opponentColor: 'white' | 'black' = playerColor === 'white' ? 'black' : 'white';

  function addressForColor(color: 'white' | 'black') {
    return color === playerColor ? playerAddress : opponentAddress;
  }

  /* ----------------------------- WebSocket (production) -------------------- */

  const { sendMove, sendResign, sendDrawOffer, sendDrawAccept } = useChessWebSocket({
    duelId,
    playerAddress,
    opponentAddress,
    gameOver: state.gameOver,
    onMoveMade: (move, serverFen, wTime, bTime) => {
      const from = move.slice(0, 2);
      const to = move.slice(2, 4);
      const promotion = move.length > 4 ? move[4] : undefined;

      const currentFen = game.fen();
      if (currentFen !== serverFen) {
        try {
          game.move({ from, to, promotion });
        } catch {
          // If the move can't be applied locally, force-sync from server FEN
          game.load(serverFen);
        }
        dispatch({ type: 'MOVE_APPLIED', fen: game.fen(), lastMove: { from, to } });
      }

      syncTime(wTime, bTime);
      preMoveFenRef.current = null;
    },
    onGameOver: (result, reason) => actions.endGameFromServer(result, reason),
    onDrawOffered: (by) => {
      if (by !== playerAddress) {
        dispatch({ type: 'OPPONENT_OFFERED_DRAW', offered: true });
      }
    },
    onIllegalMoveRejected: () => {
      // Revert optimistic move — restore the FEN before the rejected move
      if (preMoveFenRef.current) {
        game.load(preMoveFenRef.current);
        dispatch({
          type: 'MOVE_APPLIED',
          fen: game.fen(),
          lastMove: state.lastMove ?? { from: '', to: '' },
        });
        preMoveFenRef.current = null;
      }
    },
  });

  // All handlers + endGame logic live in useChessActions to keep this
  // component below the react-doctor `no-giant-component` threshold.
  const actions = useChessActions({
    game,
    state,
    dispatch,
    isPlayerTurn,
    playerColor,
    opponentColor,
    playerAddress,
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
  });

  /* -------------------------------- Timer ---------------------------------- */

  const { whiteTimeMs, blackTimeMs, syncTime } = useChessTimer({
    game,
    activeColor,
    gameOver: state.gameOver,
    onTimeout: IS_MOCK_MODE
      ? (winner) => actions.endGame(winner, winner ? 'timeout' : 'draw')
      : () => {
          // In production mode, timeouts are server-authoritative.
          // The board locks when chess:game_over arrives — the server's clock
          // is the single source of truth for who timed out.
        },
  });

  /* ----------------------------- Bot move (mock only) --------------------- */

  useChessBot({
    game,
    gameOver: state.gameOver,
    isPlayerTurn,
    moveLogRef,
    onMoveApplied: (from, to) => {
      dispatch({ type: 'MOVE_APPLIED', fen: game.fen(), lastMove: { from, to } });
    },
    checkGameState: actions.checkGameState,
  });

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
        position={state.fen}
        onPieceDrop={actions.handlePieceDrop}
        boardOrientation={playerColor}
        disabled={state.gameOver || !isPlayerTurn}
        lastMove={state.lastMove}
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
        {state.gameOver ? (
          <ChessGameOverBadge reason={state.gameOverReason} />
        ) : (
          <ChessControls
            confirmResign={state.confirmResign}
            drawOffered={state.drawOffered}
            opponentOfferedDraw={state.opponentOfferedDraw}
            isMockMode={IS_MOCK_MODE}
            onResign={actions.handleResign}
            onOfferDraw={actions.handleDrawOffer}
            onAcceptDraw={actions.handleDrawAccept}
          />
        )}
      </AnimatePresence>
    </section>
  );
}
