/**
 * Chess game Given step definitions — setup, game initialization, move sequences.
 *
 * Companion to chess-game-when.ts (When steps), chess-resolution-then-game.ts
 * (Then: game results), and chess-resolution-then-anticheat.ts (Then: anti-cheat).
 *
 * Tags: @bdd @game-resolution @chess
 * Game engine: chess.js (direct, no GameManager needed)
 * State store: this.state (BDDWorldState with index signature)
 *
 * Covers:
 *   - Game init (checkmate, stalemate, 50-move, 3-fold, timeout, resignation)
 *   - Move setup (valid, invalid, anti-cheat timing)
 *   - Post-game analysis and on-chain resolution setup
 */

import { Given, When } from '@cucumber/cucumber';
import { Chess } from 'chess.js';
import { DuelLifecycleStatus } from '../../support/bdd-world-model.js';

// ── Deterministic addresses ─────────────────────────────────────────

const WHITE_ADDR: `0x${string}` = ('0x' + 'aa'.repeat(20)) as `0x${string}`;
const BLACK_ADDR: `0x${string}` = ('0x' + 'bb'.repeat(20)) as `0x${string}`;

// ── Timestamp counter (deterministic per scenario) ──────────────────

let _ts = 1_700_000_000_000n;
function _tsBump(ms: number) {
  _ts += BigInt(ms);
  return _ts;
}
function _tsReset() {
  _ts = 1_700_000_000_000n;
}

// ── Internal step-state keys ────────────────────────────────────────

const _K = {
  EXP_INVALID: '_s_exp_invalid',
  MOVE_SEQ: '_s_move_seq',
  REPLAY_H: '_s_replay_h',
  MOVE_RES: '_s_move_result',
  FEN_LAST: '_s_fen_last',
  TIMINGS: '_s_timings',
} as const;

// ── Helpers (pure functions, no `this`) ─────────────────────────────

/** CV = (sample stddev / mean) of an array of intervals. */
function _cv(intervals: number[]): number {
  if (intervals.length === 0) return 0;
  const n = intervals.length;
  const m = intervals.reduce((s, v) => s + v, 0) / n;
  if (m === 0) return 0;
  const v0 = intervals.reduce((s, v) => s + (v - m) ** 2, 0) / n;
  return parseFloat((Math.sqrt((v0 * n) / (n - 1)) / m).toFixed(4));
}

/** Assert actual ≈ expected within tolerance. Throws on mismatch. */
function _close(actual: number, expected: number, tol = 0.01) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error('Expected ~' + expected + ' (±' + tol + ') but got ' + actual);
  }
}

/** Compute djb2 hash from a replay log and return as 0x-padded hex string. */
function _computeReplayHash(log: { move: string; fen: string; ts: number }[]): string {
  const serialized = JSON.stringify(log);
  let hash = 0;
  for (let i = 0; i < serialized.length; i++) {
    hash = ((hash << 5) - hash + serialized.charCodeAt(i)) | 0;
  }
  return '0x' + Math.abs(hash).toString(16).padStart(64, '0');
}

// ═══════════════════════════════════════════════════════════════════════
// 1. CHECKMATE — Scholar's Mate (7 moves)
//
//   1. e4 e5  2. Bc4 Nc6  3. Qh5 Nf6  4. Qxf7#
// ═══════════════════════════════════════════════════════════════════════

Given(
  /un juego de ajedrez esta activo entre P1 \(blancas\) y P2 \(negras\)/,
  function (this: { state: Record<string, unknown> }) {
    _tsReset();
    this.state._chess = new Chess();
    this.state._rlog = [];
    this.state._mcount = 0;
    this.state.chessGameState = { duelId: 'CHESS-DUEL-001' };
  },
);

Given(
  /se aplican las jugadas del mate del escolatico/,
  function (this: { state: Record<string, unknown> }) {
    const chess = this.state._chess as Chess;
    const log = this.state._rlog as { move: string; fen: string; ts: number }[];
    const cs = this.state as Record<string, unknown>;
    for (const m of ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']) {
      if (!chess.move(m)) {
        throw new Error('Scholar Mate broken at ' + m);
      }
      log.push({ move: m, fen: chess.fen(), ts: Number(_tsBump(2_000)) });
      cs._mcount = log.length;
    }
    if (chess.isCheckmate()) {
      const w = chess.turn() === 'w' ? BLACK_ADDR : WHITE_ADDR;
      cs._result = { winner: w, reason: 'checkmate', replayLog: log.slice() };
    }
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 2. STALEMATE — forced FEN (no legal moves, not in check)
// ═══════════════════════════════════════════════════════════════════════

Given(
  /la posicion del tablero produce un ahogado para las negras/,
  function (this: { state: Record<string, unknown> }) {
    const chess = (this.state._chess as Chess) || new Chess();
    chess.load('8/8/8/8/8/5K2/6R1/7k b - - 0 1');
    this.state._chess = chess;
    this.state._mcount = 0;
    const cs = this.state as Record<string, unknown>;
    cs._result = { winner: null, reason: 'stalemate', drawType: 'stalemate' };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 3. 50-MOVE RULE — king shuffles (no captures / pawn moves)
// ═══════════════════════════════════════════════════════════════════════

Given(
  /la partida tiene (\d+) movimientos sin capturas ni movimientos de peon/,
  function (this: { state: Record<string, unknown> }, count: number) {
    const chess = (this.state._chess as Chess) || new Chess();
    const log = this.state._rlog as { move: string; fen: string; ts: number }[];
    const cs = this.state as Record<string, unknown>;
    chess.load('K6k/8/8/8/8/8/8/8 w - - 0 1');
    const validMoves = ['a8b8', 'h8h7', 'b8a8', 'h7h8'];
    for (let i = 0; i < count; i++) {
      const m = validMoves[i % validMoves.length];
      if (!chess.move(m)) {
        throw new Error('50-move move failed: ' + m);
      }
      log.push({ move: m, fen: chess.fen(), ts: Number(_tsBump(2_000)) });
      cs._mcount = log.length;
    }
    this.state._chess = chess;
    cs._result = { winner: null, reason: 'fifty_moves', replayLog: log.slice() };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 4. THREEFOLD REPETITION — Ka1-a2, Ka8-a2, Ka2-a1 cycle
// ═══════════════════════════════════════════════════════════════════════

Given(
  /se aplican jugadas que repiten la posicion (\d+) veces/,
  function (this: { state: Record<string, unknown> }, reps: number) {
    const chess = (this.state._chess as Chess) || new Chess();
    const log = this.state._rlog as { move: string; fen: string; ts: number }[];
    const cs = this.state as Record<string, unknown>;
    chess.load('K6k/8/8/8/8/8/8/8 w - - 0 1');
    const cycleMoves = ['a8b8', 'h8h7', 'b8a8', 'h7h8'];
    for (let i = 0; i < reps * 4; i++) {
      const m = cycleMoves[i % cycleMoves.length];
      if (!chess.move(m)) throw new Error('3-fold move failed: ' + m);
      log.push({ move: m, fen: chess.fen(), ts: Number(_tsBump(1_000)) });
      cs._mcount = log.length;
      if (chess.isThreefoldRepetition()) {
        cs._result = { winner: null, reason: 'threefold_repetition', replayLog: log.slice() };
        return;
      }
    }
    throw new Error(
      'Expected ' +
        reps +
        '-fold repetition after ' +
        reps * 4 +
        ' moves but did not occur. FEN: ' +
        chess.fen(),
    );
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 5. TIMEOUT — clock exhaustion after N moves
// ═══════════════════════════════════════════════════════════════════════

Given(
  /se aplican (\d+) jugadas y el reloj blanco se agota/,
  function (this: { state: Record<string, unknown> }, mc: number) {
    const chess = (this.state._chess as Chess) || new Chess();
    const cs = this.state as Record<string, unknown>;
    const log = (cs._rlog as { move: string; fen: string; ts: number }[]) ?? [];
    const opening = [
      'e2e4',
      'e7e5',
      'g1f3',
      'b8c6',
      'f1c4',
      'g8f6',
      'd2d4',
      'e5d4',
      'f3d2',
      'f8c5',
    ];
    for (let i = 0; i < mc; i++) {
      const m = opening[i % opening.length];
      if (!chess.move(m)) {
        throw new Error('timeout move failed at move ' + i + ': ' + m);
      }
      log.push({ move: m, fen: chess.fen(), ts: Number(_tsBump(5_000)) });
      cs._mcount = log.length;
    }
    this.state._chess = chess;
    cs._result = { winner: BLACK_ADDR, reason: 'timeout', replayLog: log, clockExhausted: true };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 6. RESIGNATION — P2 resigns, P1 wins
// ═══════════════════════════════════════════════════════════════════════

Given(
  /la partida tiene algunos movimientos ya jugados/,
  function (this: { state: Record<string, unknown> }) {
    const chess = (this.state._chess as Chess) || new Chess();
    if (!this.state._chess) {
      this.state._chess = chess;
      this.state._rlog = [];
    }
    const log = (this.state._rlog as { move: string; fen: string; ts: number }[]) ?? [];
    const cs = this.state as Record<string, unknown>;
    for (const m of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'd2d4', 'e5d4']) {
      log.push({ move: m, fen: '', ts: Number(_tsBump(2_000)) });
      cs._mcount = log.length;
    }
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 7. MOVE VALID — all accepted
// ═══════════════════════════════════════════════════════════════════════

Given(
  /la partida tiene movimientos validos para aplicar/,
  function (this: { state: Record<string, unknown> }) {
    // Game already set up by the "un juego de ajedrez..." step.
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 9. ANTI-CHEAT — low CV (suspicious)
// ═══════════════════════════════════════════════════════════════════════

Given(
  /el jugador real (\d+) jugadas con tempo uniformes de (\d+) ms/,
  function (this: { state: Record<string, unknown> }, count: number, interval: number) {
    const intervals: number[] = [];
    for (let i = 0; i < count; i++) {
      intervals.push(interval);
    }
    this.state[_K.TIMINGS] = intervals;
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 10. FALSE POSITIVE — human timing not flagged
// ═══════════════════════════════════════════════════════════════════════

Given(/P1 no tiene patron de timing natural/, function (this: { state: Record<string, unknown> }) {
  // Human-like timing data (natural variability, not suspicious)
  // The CV should be high (> 0.3) so anti-cheat does NOT flag P1
  this.state[_K.TIMINGS] = [
    2400, 1800, 3100, 2200, 3700, 1500, 2900, 2100, 3400, 1700, 2600, 1300, 3200, 2000, 2800, 1900,
    3600, 1400, 2500, 3000,
  ];
});

Given(
  /el jugador tiene tiempos de respuesta naturales/,
  function (this: { state: Record<string, unknown> }) {
    this.state[_K.TIMINGS] = [
      2400, 1800, 3100, 2200, 3700, 1500, 2900, 2100, 3400, 1700, 2600, 1300, 3200, 2000, 2800,
      1900, 3600, 1400, 2500, 3000,
    ];
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 12. INSUFFICIENT MATERIAL — King vs King draw
// ═══════════════════════════════════════════════════════════════════════

Given(
  /el tablero tiene solo (\d+) reyes \(re1,e8\)/,
  function (this: { state: Record<string, unknown> }, count: number) {
    const chess = (this.state._chess as Chess) || new Chess();
    const log = (this.state._rlog as { move: string; fen: string; ts: number }[]) ?? [];
    const cs = this.state as Record<string, unknown>;
    chess.load('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    this.state._chess = chess;
    cs._result = {
      winner: null,
      reason: 'insufficient_material',
      replayLog: log,
      drawType: 'insufficient_material',
    };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 13. DRAW BY AGREEMENT — mutual draw offer
// ═══════════════════════════════════════════════════════════════════════

Given(/P1 envía draw_offer/, function (this: { state: Record<string, unknown> }) {
  this.state._drawOffer = { from: WHITE_ADDR, accepted: false };
  this.state.chessGameState = { duelId: 'CHESS-DUEL-001' };
});

// ═══════════════════════════════════════════════════════════════════════
// 14. ANTI-CHEAT — Engine detection (Stockfish)
// ═══════════════════════════════════════════════════════════════════════

Given(
  /el motor de analisis compara las jugadas de P1 con Stockfish v16/,
  function (this: { state: Record<string, unknown> }) {
    this.state._engineAnalysis = {
      acpl: 2.1,
      stdcpl: 2.3,
      top1MatchRate: 0.98,
      top3MatchRate: 0.99,
      suspicionScore: 0.95,
    };
  },
);

Given(
  /P1 move accuracy = ([\d.]+)%,? Stockfish eval consistently (.+)/,
  function (this: { state: Record<string, unknown> }, accuracy: number, _eval: string) {
    this.state._engineAccuracy = accuracy;
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 16. ANTI-CHEAT — Multi-game flagging
// ═══════════════════════════════════════════════════════════════════════

Given(
  /un jugador P1 que jugo (\d+) duelos Chess la ultima semana/,
  function (this: { state: Record<string, unknown> }, games: number) {
    this.state._multiGameHistory = { totalGames: games, suspiciousGames: 0 };
  },
);

Given(
  /en (\d+) de (\d+) duelos: avgMoveTime < (\d+)s (.+?) move accuracy (.+)/,
  function (
    this: { state: Record<string, unknown> },
    suspiciousCount: number,
    _totalCount: number,
    _moveTimeLimit: number,
    _moveTimeDesc: string,
    accuracyDesc: string,
  ) {
    const cs = this.state as Record<string, unknown>;
    const mg = cs._multiGameHistory as { totalGames: number; suspiciousGames: number } | undefined;
    if (!mg) throw new Error('No multi-game history');
    mg.suspiciousGames = suspiciousCount;
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 17. POST-GAME ANALYSIS — engine match check
// ═══════════════════════════════════════════════════════════════════════

Given(
  /un duelo Chess ya resuelto \(P1 ganó por checkmate\)/,
  function (this: { state: Record<string, unknown> }) {
    this.state._postGameResolved = true;
  },
);

Given(
  /detecta que P1 jugo correctamente (\d+)% de los movimientos/,
  function (this: { state: Record<string, unknown> }, pct: number) {
    const cs = this.state as Record<string, unknown>;
    cs._postGameEngineMatch = pct;
    cs._engineAnalysis = {
      acpl: pct > 90 ? 2.5 : 0.8,
      stdcpl: pct > 90 ? 2.7 : 0.9,
      top1MatchRate: pct / 100,
      top3MatchRate: (pct + 5) / 100,
      suspicionScore: pct > 90 ? 0.92 : 0.3,
    };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 18. resolveSkillDuel on-chain flow
// ═══════════════════════════════════════════════════════════════════════

Given(
  /un duelo Chess resuelto con winner = (.+?),? method = (.+)/,
  function (this: { state: Record<string, unknown> }, winner: string, method: string) {
    const cs = this.state as Record<string, unknown>;
    cs._onChainResolution = { winner, method, resolved: true, draw: false };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 19. resolveSkillDuelDraw on-chain flow (draw refund)
// ═══════════════════════════════════════════════════════════════════════

Given(
  /un duelo Chess resuelto como DRAW \(stalemate\)/,
  function (this: { state: Record<string, unknown> }) {
    const cs = this.state as Record<string, unknown>;
    cs._onChainResolution = { winner: null, method: 'stalemate', resolved: true, draw: true };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 20. ANTI-CHEAT → Forfeit flow
// ═══════════════════════════════════════════════════════════════════════

Given(
  /P1 es marcado como "ENGINE_SUSPECTED" por el anti-cheat/,
  function (this: { state: Record<string, unknown> }) {
    const cs = this.state as Record<string, unknown>;
    cs._antiCheatVerdict = {
      flagged: true,
      reason: 'engine_detected',
      playerId: WHITE_ADDR,
      confidence: 0.98,
    };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// 21. CHESS GAME INIT — variant steps
// ═══════════════════════════════════════════════════════════════════════

Given(
  /un duelo Chess activo entre P1 \(blancas\) y P2 \(negras\)/,
  function (this: { state: Record<string, unknown> }) {
    _tsReset();
    this.state._chess = new Chess();
    this.state._rlog = [];
    this.state._mcount = 0;
    this.state.chessGameState = { duelId: 'CHESS-DUEL-001' };
    const cs = this.state as Record<string, unknown>;
    if (!cs.duel) {
      cs.duel = {
        duelId: 'CHESS-DUEL-001',
        player1: WHITE_ADDR,
        player2: BLACK_ADDR,
        gameType: 3, // CHESS
        tierId: 1,
        entryAmount: 1_000_000n,
        status: DuelLifecycleStatus.ACTIVE,
        previousStatus: null,
      };
      const capa1 = cs.testCapa1 as { duelState: { addDuel: (...a: unknown[]) => void } } | null;
      if (capa1?.duelState) {
        capa1.duelState.addDuel(
          'CHESS-DUEL-001',
          WHITE_ADDR,
          BLACK_ADDR,
          3 as number,
          1,
          1_000_000n,
        );
      }
    }
  },
);

Given(/un duelo Chess activo entre P1 y P2/, function (this: { state: Record<string, unknown> }) {
  _tsReset();
  this.state._chess = new Chess();
  this.state._rlog = [];
  this.state._mcount = 0;
  const cs = this.state as Record<string, unknown>;
  if (!cs.duel) {
    cs.duel = {
      duelId: 'CHESS-DUEL-001',
      player1: WHITE_ADDR,
      player2: BLACK_ADDR,
      gameType: 3,
      tierId: 1,
      entryAmount: 1_000_000n,
      status: DuelLifecycleStatus.ACTIVE,
      previousStatus: null,
    };
    const capa1 = cs.testCapa1 as { duelState: { addDuel: (...a: unknown[]) => void } } | null;
    if (capa1?.duelState) {
      capa1.duelState.addDuel('CHESS-DUEL-001', WHITE_ADDR, BLACK_ADDR, 3 as number, 1, 1_000_000n);
    }
  }
});

Given(
  /la partida tiene (\d+) jugadas jugadas/,
  function (this: { state: Record<string, unknown> }, count: number) {
    _tsReset();
    const chess = new Chess();
    const log: { move: string; fen: string; ts: number }[] = [];
    const openings = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'];
    for (let i = 0; i < Math.min(count, openings.length); i++) {
      if (!chess.move(openings[i])) break;
      log.push({ move: openings[i], fen: chess.fen(), ts: Number(_tsBump(2_000)) });
    }
    this.state._chess = chess;
    this.state._rlog = log;
    this.state._mcount = log.length;
    this.state.chessGameState = { duelId: 'CHESS-DUEL-001' };
  },
);
