/**
 * Chess command handler tests — chess:move, chess:resign, chess:draw_offer, chess:draw_accept.
 *
 * Tests server-authoritative move validation, error routing, bot scheduling,
 * and draw offer/accept flows. All handlers are synchronous.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleChessMove } from './chess-move.js';
import { handleChessResign } from './chess-resign.js';
import { handleChessDrawOffer, handleChessDrawAccept } from './chess-draw.js';
import { PLAYER_A, PLAYER_B, BOT } from '../../__tests__/factories/constants.js';
import { makeWs, findSent } from '../../__tests__/factories/mock-ws.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import type { HandlerDeps } from '../handlers.js';

// ── Logger mock ──────────────────────────────────────────────────────

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

// ── Chess mock factories ─────────────────────────────────────────────

function makeChessMocks() {
  return {
    chessManager: {
      applyMove: vi.fn(),
      handleResign: vi.fn(),
      handleDrawOffer: vi.fn(),
      handleDrawAccept: vi.fn(),
      getGameSnapshot: vi.fn(),
    },
    chessBot: {
      scheduleMove: vi.fn(),
      scheduleDrawAccept: vi.fn(),
    },
  };
}

function makeSnapshot(overrides?: Record<string, unknown>) {
  return {
    whiteAddress: PLAYER_A,
    blackAddress: PLAYER_B,
    turn: 'b' as const,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    whiteTimeMs: 300_000,
    blackTimeMs: 300_000,
    isBot: false,
    ...overrides,
  };
}

const DUEL_ID = '42';
const MOVE = 'e2e4';
const FEN_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// ── handleChessMove ──────────────────────────────────────────────────

describe('handleChessMove', () => {
  let chess: ReturnType<typeof makeChessMocks>;
  let deps: HandlerDeps;

  beforeEach(() => {
    chess = makeChessMocks();
    deps = makeHandlerDeps({
      chessManager: chess.chessManager as any,
      chessBot: chess.chessBot as any,
    });
  });

  // CM.1: Legal move — broadcast chess:move_made to both players
  it('CM.1 — legal move broadcasts chess:move_made to both players', () => {
    const ws = makeWs(PLAYER_A);
    const snap = makeSnapshot();
    chess.chessManager.applyMove.mockReturnValue(undefined);
    chess.chessManager.getGameSnapshot.mockReturnValue(snap);

    handleChessMove(ws, { duelId: DUEL_ID, move: MOVE, fen: FEN_START }, deps);

    expect(chess.chessManager.applyMove).toHaveBeenCalledWith(42n, PLAYER_A, MOVE);
    expect(deps.sessions.notifyPlayers).toHaveBeenCalledWith(
      [PLAYER_A, PLAYER_B],
      expect.objectContaining({
        type: 'chess:move_made',
        payload: expect.objectContaining({
          duelId: DUEL_ID,
          move: MOVE,
          fen: snap.fen,
          whiteTimeMs: snap.whiteTimeMs,
          blackTimeMs: snap.blackTimeMs,
        }),
      }),
    );
  });

  // CM.2: Illegal move — sendError ILLEGAL_MOVE
  it('CM.2 — illegal move sends ILLEGAL_MOVE error', () => {
    const ws = makeWs(PLAYER_A);
    chess.chessManager.applyMove.mockImplementation(() => {
      throw new Error('invalid move Qx99');
    });

    handleChessMove(ws, { duelId: DUEL_ID, move: 'Qx99', fen: FEN_START }, deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('ILLEGAL_MOVE');
    expect(deps.sessions.notifyPlayers).not.toHaveBeenCalled();
  });

  // CM.3: Not your turn — sendError NOT_YOUR_TURN
  it('CM.3 — not your turn sends NOT_YOUR_TURN error', () => {
    const ws = makeWs(PLAYER_A);
    chess.chessManager.applyMove.mockImplementation(() => {
      throw new Error('not_your_turn');
    });

    handleChessMove(ws, { duelId: DUEL_ID, move: MOVE, fen: FEN_START }, deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('NOT_YOUR_TURN');
  });

  // CM.4: Game not found — sendError CHESS_GAME_NOT_FOUND
  it('CM.4 — game not found sends CHESS_GAME_NOT_FOUND error', () => {
    const ws = makeWs(PLAYER_A);
    chess.chessManager.applyMove.mockImplementation(() => {
      throw new Error('game_not_found for duel 42');
    });

    handleChessMove(ws, { duelId: DUEL_ID, move: MOVE, fen: FEN_START }, deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('CHESS_GAME_NOT_FOUND');
  });

  // CM.5: Bot game — chessBot.scheduleMove called when bot has no session
  it('CM.5 — bot game schedules bot move when bot has no session', () => {
    const ws = makeWs(PLAYER_A);
    // Bot is black, it's now black's turn
    const snap = makeSnapshot({
      blackAddress: BOT,
      turn: 'b',
      isBot: true,
    });
    chess.chessManager.applyMove.mockReturnValue(undefined);
    chess.chessManager.getGameSnapshot.mockReturnValue(snap);
    // Bot has no WS session
    (deps.sessions.get as ReturnType<typeof vi.fn>).mockReturnValue(undefined);

    handleChessMove(ws, { duelId: DUEL_ID, move: MOVE, fen: FEN_START }, deps);

    expect(chess.chessBot.scheduleMove).toHaveBeenCalledWith(42n, BOT);
  });

  // CM.6: Game ends during applyMove — getGameSnapshot returns null, no crash
  it('CM.6 — game ended during move: no broadcast, no crash', () => {
    const ws = makeWs(PLAYER_A);
    chess.chessManager.applyMove.mockReturnValue(undefined);
    chess.chessManager.getGameSnapshot.mockReturnValue(null);

    handleChessMove(ws, { duelId: DUEL_ID, move: MOVE, fen: FEN_START }, deps);

    expect(deps.sessions.notifyPlayers).not.toHaveBeenCalled();
    // No error sent either — just silently returns
    const err = findSent(ws, 'error');
    expect(err).toBeUndefined();
  });

  // CM.7: No chessManager in deps — sendError INTERNAL_ERROR
  it('CM.7 — no chessManager sends INTERNAL_ERROR', () => {
    const ws = makeWs(PLAYER_A);
    const depsNoChess = makeHandlerDeps({ chessManager: undefined });

    handleChessMove(ws, { duelId: DUEL_ID, move: MOVE, fen: FEN_START }, depsNoChess);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('INTERNAL_ERROR');
  });
});

// ── handleChessResign ────────────────────────────────────────────────

describe('handleChessResign', () => {
  let chess: ReturnType<typeof makeChessMocks>;
  let deps: HandlerDeps;

  beforeEach(() => {
    chess = makeChessMocks();
    deps = makeHandlerDeps({
      chessManager: chess.chessManager as any,
      chessBot: chess.chessBot as any,
    });
  });

  // CM.8: Resign succeeds — no error sent
  it('CM.8 — resign succeeds without error', () => {
    const ws = makeWs(PLAYER_A);
    chess.chessManager.handleResign.mockReturnValue(undefined);

    handleChessResign(ws, { duelId: DUEL_ID }, deps);

    expect(chess.chessManager.handleResign).toHaveBeenCalledWith(42n, PLAYER_A);
    const err = findSent(ws, 'error');
    expect(err).toBeUndefined();
  });

  // CM.9: Game not found on resign — CHESS_GAME_NOT_FOUND
  it('CM.9 — resign game not found sends CHESS_GAME_NOT_FOUND', () => {
    const ws = makeWs(PLAYER_A);
    chess.chessManager.handleResign.mockImplementation(() => {
      throw new Error('game_not_found');
    });

    handleChessResign(ws, { duelId: DUEL_ID }, deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('CHESS_GAME_NOT_FOUND');
  });
});

// ── handleChessDrawOffer ─────────────────────────────────────────────

describe('handleChessDrawOffer', () => {
  let chess: ReturnType<typeof makeChessMocks>;
  let deps: HandlerDeps;

  beforeEach(() => {
    chess = makeChessMocks();
    deps = makeHandlerDeps({
      chessManager: chess.chessManager as any,
      chessBot: chess.chessBot as any,
    });
  });

  // CM.10: Draw offer succeeds — opponent notified
  it('CM.10 — draw offer notifies opponent via sessions.notifyPlayer', () => {
    const ws = makeWs(PLAYER_A);
    const snap = makeSnapshot();
    chess.chessManager.handleDrawOffer.mockReturnValue(undefined);
    chess.chessManager.getGameSnapshot.mockReturnValue(snap);

    handleChessDrawOffer(ws, { duelId: DUEL_ID }, deps);

    expect(chess.chessManager.handleDrawOffer).toHaveBeenCalledWith(42n, PLAYER_A);
    expect(deps.sessions.notifyPlayer).toHaveBeenCalledWith(
      PLAYER_B,
      expect.objectContaining({
        type: 'chess:draw_offered',
        payload: { duelId: DUEL_ID, by: PLAYER_A },
      }),
    );
  });

  // CM.11: Draw offer in bot game — chessBot.scheduleDrawAccept called
  it('CM.11 — bot game draw offer schedules bot draw accept', () => {
    const ws = makeWs(PLAYER_A);
    const snap = makeSnapshot({
      blackAddress: BOT,
      isBot: true,
    });
    chess.chessManager.handleDrawOffer.mockReturnValue(undefined);
    chess.chessManager.getGameSnapshot.mockReturnValue(snap);
    // Bot has no session
    (deps.sessions.get as ReturnType<typeof vi.fn>).mockReturnValue(undefined);

    handleChessDrawOffer(ws, { duelId: DUEL_ID }, deps);

    expect(chess.chessBot.scheduleDrawAccept).toHaveBeenCalledWith(42n, BOT);
  });
});

// ── handleChessDrawAccept ────────────────────────────────────────────

describe('handleChessDrawAccept', () => {
  let chess: ReturnType<typeof makeChessMocks>;
  let deps: HandlerDeps;

  beforeEach(() => {
    chess = makeChessMocks();
    deps = makeHandlerDeps({
      chessManager: chess.chessManager as any,
      chessBot: chess.chessBot as any,
    });
  });

  // CM.12: No pending draw offer — sendError ILLEGAL_MOVE
  it('CM.12 — accept with no pending offer sends ILLEGAL_MOVE', () => {
    const ws = makeWs(PLAYER_A);
    chess.chessManager.handleDrawAccept.mockImplementation(() => {
      throw new Error('no_draw_offer');
    });

    handleChessDrawAccept(ws, { duelId: DUEL_ID }, deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('ILLEGAL_MOVE');
  });
});
