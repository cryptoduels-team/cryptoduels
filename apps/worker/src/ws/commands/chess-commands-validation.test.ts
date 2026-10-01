/**
 * Chess command handler validation tests — deepsec UX batch (findings #7–#11).
 *
 * RED tests: all tests in this file MUST FAIL on current production code.
 * They document the desired behavior that the GREEN fix must implement.
 *
 * Findings covered:
 *   #7  — handleChessDrawOffer: BigInt(payload.duelId) outside try/catch
 *   #9  — handleChessDrawAccept: BigInt(payload.duelId) outside try/catch
 *   #11 — handleChessMove: BigInt(payload.duelId) outside try/catch
 *   (also: handleChessResign: same BigInt pattern — same fix scope)
 *   #8  — handleChessDrawOffer: spurious chess:draw_offered broadcast when game is resolving
 *   #10 — handleChessMove: chess:move_made broadcast when clock-timeout fired (resolving status)
 */

import { findMessageOrFail } from '@cryptoduels/shared/testing/find-message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import type { HandlerDeps } from '../handlers.js';
import { handleChessDrawAccept, handleChessDrawOffer } from './chess-draw.js';
import { handleChessMove } from './chess-move.js';
import { handleChessResign } from './chess-resign.js';

// ── Logger mock ──────────────────────────────────────────────────────────────

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

// ── Shared helpers ───────────────────────────────────────────────────────────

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

/** A resolving snapshot — game has already moved to end-resolution state. */
function makeResolvingSnapshot(overrides?: Record<string, unknown>) {
  return {
    whiteAddress: PLAYER_A,
    blackAddress: PLAYER_B,
    turn: 'b' as const,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    whiteTimeMs: 300_000,
    blackTimeMs: 300_000,
    isBot: false,
    status: 'resolving' as const,
    ...overrides,
  };
}

const NON_NUMERIC_DUEL_ID = 'abc';
const MOVE = 'e2e4';
const FEN_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// ── Finding #7 / #11 / resign (BigInt outside try/catch) ────────────────────
//
// Current code: `const duelId = BigInt(payload.duelId)` sits BEFORE the
// try/catch in all 4 handlers. A non-numeric string passes Zod (min(1)/max(78))
// and crashes with SyntaxError that escapes the handler's error paths.
//
// Desired: handler catches it and responds with CHESS_GAME_NOT_FOUND.
//
// RED indicator: handler currently throws synchronously, so:
//   - `expect(() => handler(...)).not.toThrow()` will FAIL
//   - `findMessageOrFail(sentMessages(ws), 'error')` will also FAIL (ws never
//     received any message before the throw)

describe('deepsec UX — BigInt non-numeric duelId (findings #7 #9 #11)', () => {
  let chess: ReturnType<typeof makeChessMocks>;
  let deps: HandlerDeps;

  beforeEach(() => {
    chess = makeChessMocks();
    deps = makeHandlerDeps({
      chessManager: chess.chessManager as unknown as HandlerDeps['chessManager'],
      chessBot: chess.chessBot as unknown as HandlerDeps['chessBot'],
    });
  });

  // Finding #11 — handleChessMove
  it('BIG.1 — handleChessMove: non-numeric duelId sends CHESS_GAME_NOT_FOUND, does NOT throw (finding #11)', () => {
    const ws = makeWs(PLAYER_A);

    // MUST NOT throw (no uncaught SyntaxError escaping the handler)
    expect(() =>
      handleChessMove(ws, { duelId: NON_NUMERIC_DUEL_ID, move: MOVE, fen: FEN_START }, deps),
    ).not.toThrow();

    // MUST have sent CHESS_GAME_NOT_FOUND to the caller
    const err = findMessageOrFail(sentMessages(ws), 'error');
    expect(err.payload.code).toBe(WsErrorCode.CHESS_GAME_NOT_FOUND);

    // Manager MUST NOT have been invoked with an invalid duelId
    expect(chess.chessManager.applyMove).not.toHaveBeenCalled();
  });

  // Finding #7 — handleChessDrawOffer
  it('BIG.2 — handleChessDrawOffer: non-numeric duelId sends CHESS_GAME_NOT_FOUND, does NOT throw (finding #7)', () => {
    const ws = makeWs(PLAYER_A);

    expect(() => handleChessDrawOffer(ws, { duelId: NON_NUMERIC_DUEL_ID }, deps)).not.toThrow();

    const err = findMessageOrFail(sentMessages(ws), 'error');
    expect(err.payload.code).toBe(WsErrorCode.CHESS_GAME_NOT_FOUND);

    expect(chess.chessManager.handleDrawOffer).not.toHaveBeenCalled();
  });

  // Finding #9 — handleChessDrawAccept
  it('BIG.3 — handleChessDrawAccept: non-numeric duelId sends CHESS_GAME_NOT_FOUND, does NOT throw (finding #9)', () => {
    const ws = makeWs(PLAYER_A);

    expect(() => handleChessDrawAccept(ws, { duelId: NON_NUMERIC_DUEL_ID }, deps)).not.toThrow();

    const err = findMessageOrFail(sentMessages(ws), 'error');
    expect(err.payload.code).toBe(WsErrorCode.CHESS_GAME_NOT_FOUND);

    expect(chess.chessManager.handleDrawAccept).not.toHaveBeenCalled();
  });

  // handleChessResign — same BigInt pattern (same fix scope as #7/#9/#11)
  it('BIG.4 — handleChessResign: non-numeric duelId sends CHESS_GAME_NOT_FOUND, does NOT throw', () => {
    const ws = makeWs(PLAYER_A);

    expect(() => handleChessResign(ws, { duelId: NON_NUMERIC_DUEL_ID }, deps)).not.toThrow();

    const err = findMessageOrFail(sentMessages(ws), 'error');
    expect(err.payload.code).toBe(WsErrorCode.CHESS_GAME_NOT_FOUND);

    expect(chess.chessManager.handleResign).not.toHaveBeenCalled();
  });
});

// ── Finding #8 — Spurious chess:draw_offered on double draw offer ────────────
//
// Current code: After handleDrawOffer auto-accepts (double offer), the manager
// calls endGameDraw which queues removeGame asynchronously. getGameSnapshot
// still returns the snapshot (status: 'resolving'). The handler proceeds to
// call notifyPlayer(opponent, { type: 'chess:draw_offered' }).
//
// Desired: when snapshot.status === 'resolving', do NOT broadcast draw_offered.
//
// RED indicator: notifyPlayer IS called currently → the assertion
//   `expect(deps.sessions.notifyPlayer).not.toHaveBeenCalledWith(...)` will FAIL.
//
// NOTE for GREEN fix: ChessGameSnapshot type must expose `status` field.

describe('deepsec UX — spurious draw_offered on auto-accept (finding #8)', () => {
  let chess: ReturnType<typeof makeChessMocks>;
  let deps: HandlerDeps;

  beforeEach(() => {
    chess = makeChessMocks();
    deps = makeHandlerDeps({
      chessManager: chess.chessManager as unknown as HandlerDeps['chessManager'],
      chessBot: chess.chessBot as unknown as HandlerDeps['chessBot'],
    });
  });

  it('DRAW.1 — does NOT broadcast chess:draw_offered when game status is resolving (auto-accept path) (finding #8)', () => {
    const ws = makeWs(PLAYER_A);

    // Simulate double-draw auto-accept: handleDrawOffer succeeds,
    // but game is already resolving when getGameSnapshot is called.
    chess.chessManager.handleDrawOffer.mockReturnValue(undefined);
    chess.chessManager.getGameSnapshot.mockReturnValue(makeResolvingSnapshot());

    handleChessDrawOffer(ws, { duelId: '42' }, deps);

    // MUST NOT notify the opponent with a draw offer for a resolved game
    const notifyPlayerCalls = (deps.sessions.notifyPlayer as ReturnType<typeof vi.fn>).mock
      .calls as unknown as ReadonlyArray<[unknown, { type?: string }]>;
    const drawOfferedCall = notifyPlayerCalls.find(([, msg]) => msg?.type === 'chess:draw_offered');
    expect(drawOfferedCall).toBeUndefined();

    // No error should be sent either — this is a silent short-circuit
    const err = findSent(ws, 'error');
    expect(err).toBeUndefined();
  });
});

// ── Finding #10 — chess:move_made broadcast on clock-timeout race ─────────────
//
// Current code: applyMove detects clock <= 0, calls endGameWin('timeout'),
// returns without applying the move. getGameSnapshot returns a resolving
// snapshot (not null). Handler proceeds to broadcast chess:move_made with
// the never-applied move and the pre-move FEN.
//
// Desired: when snapshot.status === 'resolving' after applyMove, do NOT
// broadcast chess:move_made.
//
// RED indicator: notifyPlayers IS called currently → the assertion
//   `expect(deps.sessions.notifyPlayers).not.toHaveBeenCalledWith(...)` FAILS.
//
// NOTE for GREEN fix: Same snapshot.status exposure needed as finding #8.

describe('deepsec UX — move_made broadcast on clock-timeout race (finding #10)', () => {
  let chess: ReturnType<typeof makeChessMocks>;
  let deps: HandlerDeps;

  beforeEach(() => {
    chess = makeChessMocks();
    deps = makeHandlerDeps({
      chessManager: chess.chessManager as unknown as HandlerDeps['chessManager'],
      chessBot: chess.chessBot as unknown as HandlerDeps['chessBot'],
    });
  });

  it('MOVE.1 — does NOT broadcast chess:move_made when clock-timeout fired during applyMove (resolving status) (finding #10)', () => {
    const ws = makeWs(PLAYER_A);

    // Simulate clock-timeout path: applyMove returns normally (timeout handled
    // internally), but snapshot reflects the game is already resolving.
    chess.chessManager.applyMove.mockReturnValue(undefined);
    chess.chessManager.getGameSnapshot.mockReturnValue(makeResolvingSnapshot());

    handleChessMove(ws, { duelId: '42', move: MOVE, fen: FEN_START }, deps);

    // MUST NOT broadcast a move for a game that has already ended via timeout
    const notifyPlayersCalls = (deps.sessions.notifyPlayers as ReturnType<typeof vi.fn>).mock
      .calls as unknown as ReadonlyArray<[unknown, { type?: string }]>;
    const moveMadeCall = notifyPlayersCalls.find(([, msg]) => msg?.type === 'chess:move_made');
    expect(moveMadeCall).toBeUndefined();

    // No error either — silent short-circuit like game ended (null snapshot path)
    const err = findSent(ws, 'error');
    expect(err).toBeUndefined();
  });
});
