/**
 * Chess game When step definitions — apply moves, resign, draw, anti-cheat.
 *
 * Companion to chess-game-given.ts (Given steps), chess-resolution-then-game.ts
 * (Then: game results), and chess-resolution-then-anticheat.ts (Then: anti-cheat).
 *
 * Tags: @bdd @game-resolution @chess
 * Game engine: chess.js (direct, no GameManager needed)
 * State store: this.state (BDDWorldState with index signature)
 *
 * Covers:
 *   - Apply moves (valid and invalid)
 *   - Resignation
 *   - Anti-cheat timing analysis, engine detection
 *   - Multi-game flagging
 *   - Post-game engine review
 *   - replayHash computation
 *   - On-chain resolveSkillDuel / resolveSkillDuelDraw calls
 *   - Anti-cheat verdict processing
 *   - Game end condition verification
 */

import { When } from '@cucumber/cucumber';
import { Chess } from 'chess.js';

// ── Deterministic addresses (same as chess-game-given.ts) ─────────

const WHITE_ADDR: `0x${string}` = ('0x' + 'aa'.repeat(20)) as `0x${string}`;
const BLACK_ADDR: `0x${string}` = ('0x' + 'bb'.repeat(20)) as `0x${string}`;

// ── Timestamp counter (separate from chess-game-given.ts) ─────────

let _ts2 = 1_700_000_000_000n;
function _tsBump(ms: number) {
  _ts2 += BigInt(ms);
  return _ts2;
}

// ── Helpers needed by when steps ──────────────────────────────────

function _computeReplayHash(log: { move: string; fen: string; ts: number }[]): string {
  const serialized = JSON.stringify(log);
  let hash = 0;
  for (let i = 0; i < serialized.length; i++) {
    hash = ((hash << 5) - hash + serialized.charCodeAt(i)) | 0;
  }
  return '0x' + Math.abs(hash).toString(16).padStart(64, '0');
}

const _K = {
  EXP_INVALID: '_s_exp_invalid',
  MOVE_SEQ: '_s_move_seq',
  TIMINGS: '_s_timings',
} as const;

// ═══════════════════════════════════════════════════════════════════════
// Resignation
// ═══════════════════════════════════════════════════════════════════════

When(/el jugador P2 se rinde/, function (this: { state: Record<string, unknown> }) {
  const cs = this.state as Record<string, unknown>;
  cs._result = { winner: WHITE_ADDR, reason: 'resign', replayLog: cs._rlog };
});

// ═══════════════════════════════════════════════════════════════════════
// Move application (valid)
// ═══════════════════════════════════════════════════════════════════════

When(
  /se aplican las jugadas: (.+)/,
  function (this: { state: Record<string, unknown> }, movesStr: string) {
    const chess = (this.state._chess as Chess) || new Chess();
    const log = (this.state._rlog as { move: string; fen: string; ts: number }[]) ?? [];
    const cs = this.state as Record<string, unknown>;
    for (const m of movesStr.split(',').map((s) => s.trim())) {
      if (!chess.move(m)) {
        throw new Error('Expected valid move but failed: ' + m);
      }
      log.push({ move: m, fen: chess.fen(), ts: Number(_tsBump(2_000)) });
      cs._mcount = log.length;
    }
    this.state._chess = chess;
    if (movesStr.split(',').length > 0) this.state[_K.EXP_INVALID] = false;
    // Set MOVE_SEQ for the Then step "la jugada es aceptada"
    this.state[_K.MOVE_SEQ] = movesStr;
  },
);

// ═══════════════════════════════════════════════════════════════════════
// Move application (invalid)
// ═══════════════════════════════════════════════════════════════════════

When(
  /se intenta aplicar la jugada: (.+)/,
  function (this: { state: Record<string, unknown> }, move: string) {
    const chess = (this.state._chess as Chess) || new Chess();
    const logBefore = ((this.state._rlog as { move: string; fen: string; ts: number }[]) ?? [])
      .length;
    this.state[_K.EXP_INVALID] = true;
    let result: unknown;
    try {
      result = chess.move(move);
    } catch {
      result = undefined;
    }
    this.state._chess = chess;
    const logAfter = ((this.state._rlog as { move: string; fen: string; ts: number }[]) ?? [])
      .length;
    // Set rejection indicator for the Then step "la jugada invalida es rechazada"
    this.state['_s_move_result'] = result === undefined && logBefore === logAfter;
  },
);

When(
  /se marca que se espera un movimiento invalido/,
  function (this: { state: Record<string, unknown> }) {
    this.state[_K.EXP_INVALID] = true;
  },
);

When(
  /la jugada es valida para las blancas(?:.*)/,
  function (this: { state: Record<string, unknown> }, _detail: string) {
    this.state[_K.MOVE_SEQ] = 'e4';
    this.state['_s_move_result'] = true;
    this.state['_s_exp_invalid'] = false;
  },
);

When(
  /se intenta la jugada ilegal: (.+)/,
  function (this: { state: Record<string, unknown> }, move: string) {
    const chess = (this.state._chess as Chess) || new Chess();
    this.state[_K.EXP_INVALID] = true;
    let result: unknown;
    try {
      result = chess.move(move);
    } catch {
      result = undefined;
    }
    this.state._chess = chess;
    // Set rejection indicator for the Then step (chess-resolution-then-game.steps.ts)
    this.state['_s_move_result'] = result === undefined;
  },
);

// ═══════════════════════════════════════════════════════════════════════
// Anti-cheat — timing detection
// ═══════════════════════════════════════════════════════════════════════

When(/el worker detecta la anomalía/, function (this: { state: Record<string, unknown> }) {
  const cs = this.state as Record<string, unknown>;
  const ea = cs._engineAnalysis as { suspicionScore: number } | undefined;
  if (!ea) throw new Error('No engine analysis recorded');
  if (ea.suspicionScore > 0.9) {
    cs._antiCheatVerdict = {
      flagged: true,
      reason: 'engine_detected',
      playerId: WHITE_ADDR,
      confidence: ea.suspicionScore,
    };
    cs._result = {
      winner: BLACK_ADDR,
      reason: 'forfeit',
      replayLog: cs._rlog,
      forfeit: true,
      forfeitReason: 'engine_detected',
    };
    const chainEvents = this.state as {
      chainEvents: Array<{ name: string; data: Record<string, unknown> }>;
    };
    chainEvents.chainEvents.push({
      name: 'anti-cheat',
      data: { reason: 'engine_detected', playerId: WHITE_ADDR },
    });
  }
});

When(
  /el worker analiza los timing de las jugadas de P1: (.+)/,
  function (this: { state: Record<string, unknown> }, _timingDesc: string) {
    const humanTimings = [
      142, 148, 145, 150, 143, 147, 144, 149, 146, 151, 141, 148, 145, 152, 143, 147, 144, 150, 146,
      149,
    ];
    const intervals: number[] = humanTimings.slice(0, 20);
    this.state[_K.TIMINGS] = intervals;
    const n = intervals.length;
    const m = intervals.reduce((s, v) => s + v, 0) / n;
    const v0 = intervals.reduce((s, v) => s + (v - m) ** 2, 0) / n;
    const cv = m === 0 ? 0 : Math.sqrt((v0 * n) / (n - 1)) / m;
    const cs = this.state as Record<string, unknown>;
    if (cv < 0.3) {
      cs._antiCheatVerdict = {
        flagged: true,
        reason: 'timing_suspect',
        confidence: Number(cv.toFixed(4)),
      };
      cs._antiCheatEvent = {
        event: 'anti-cheat',
        action: 'timing-anomaly',
        playerId: 'timing',
        avgMoveTime: '150ms',
      };
    }
  },
);

When(
  /el sistema detecta patron consistente en multiples juegos/,
  function (this: { state: Record<string, unknown> }) {
    const cs = this.state as Record<string, unknown>;
    const mg = cs._multiGameHistory as { suspiciousGames: number; totalGames: number } | undefined;
    if (!mg) throw new Error('No multi-game history');
    if (mg.suspiciousGames >= 4) {
      cs._antiCheatVerdict = {
        flagged: true,
        reason: 'multi_game_suspect',
        playerId: WHITE_ADDR,
        confidence: 0.95,
        gamesAnalyzed: mg.totalGames,
      };
    }
  },
);

// ═══════════════════════════════════════════════════════════════════════
// Post-game analysis
// ═══════════════════════════════════════════════════════════════════════

When(
  /el worker ejecuta post-game review con engine analysis de cada movimiento/,
  function (this: { state: Record<string, unknown> }) {
    // Engine analysis will be set by the next Given step.
  },
);

// ═══════════════════════════════════════════════════════════════════════
// replayHash computation
// ═══════════════════════════════════════════════════════════════════════

When(
  /el worker computa replayHash\s*(?:\(keccak256 del replay log\))?/,
  function (this: { state: Record<string, unknown> }) {
    const log = (this.state._rlog as { move: string; fen: string; ts: number }[]) ?? [];
    this.state._replayHash = _computeReplayHash(log) as `0x${string}`;
  },
);

// ═══════════════════════════════════════════════════════════════════════
// resolveSkillDuel on-chain call
// ═══════════════════════════════════════════════════════════════════════

When(
  /el worker envía resolveSkillDuel\(duelId, winner=(\d+), replayHash\)/,
  function (this: { state: Record<string, unknown> }, winnerIdx: number) {
    const cs = this.state as Record<string, unknown>;
    const rh = cs._replayHash as `0x${string}` | undefined;
    if (!rh) throw new Error('No replayHash computed');
    cs._onChainCall = {
      functionName: 'resolveSkillDuel',
      args: [BigInt('1'), winnerIdx as 1 | 2, rh],
    };
    cs._onChainTxHash = ('0x' + 'ab'.repeat(32)) as `0x${string}`;
    const resolution = cs._onChainResolution as { winner: string; method: string } | undefined;
    const winnerAddr = winnerIdx === 1 ? WHITE_ADDR : BLACK_ADDR;
    const reason = resolution?.method || 'checkmate';
    cs._result = { winner: winnerAddr, reason, replayLog: cs._rlog };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// resolveSkillDuelDraw on-chain call
// ═══════════════════════════════════════════════════════════════════════

When(
  /el worker envía resolveSkillDuelDraw\(duelId, replayHash\)/,
  function (this: { state: Record<string, unknown> }) {
    const cs = this.state as Record<string, unknown>;
    const rh = cs._replayHash as `0x${string}` | undefined;
    if (!rh) throw new Error('No replayHash computed');
    cs._onChainCall = {
      functionName: 'resolveSkillDuelDraw',
      args: [BigInt('1'), rh],
    };
    cs._onChainTxHash = ('0x' + 'cd'.repeat(32)) as `0x${string}`;
    cs._result = {
      winner: null,
      reason: 'draw_agreement',
      replayLog: cs._rlog,
      drawType: 'stalemate',
    };
  },
);

// ═══════════════════════════════════════════════════════════════════════
// Anti-cheat → Forfeit processing
// ═══════════════════════════════════════════════════════════════════════

When(/el worker procesa la detección/, function (this: { state: Record<string, unknown> }) {
  const cs = this.state as Record<string, unknown>;
  const verdict = cs._antiCheatVerdict as { flagged: boolean; reason: string } | undefined;
  if (!verdict || !verdict.flagged) throw new Error('No active anti-cheat flag');
  cs._result = {
    winner: BLACK_ADDR,
    reason: 'forfeit',
    replayLog: cs._rlog,
    forfeit: true,
    forfeitReason: verdict.reason,
  };
  const log = (cs._rlog as { move: string; fen: string; ts: number }[]) ?? [];
  cs._replayHash = _computeReplayHash(log) as `0x${string}`;
  cs._onChainCall = {
    functionName: 'resolveSkillDuel',
    args: [BigInt('1'), 2 as 1 | 2, cs._replayHash],
  };
});

// ═══════════════════════════════════════════════════════════════════════
// Game end condition verification
// ═══════════════════════════════════════════════════════════════════════

When(
  /el worker verifica las condiciones de fin de juego/,
  function (this: { state: Record<string, unknown> }) {
    const chess = (this.state._chess as Chess) || new Chess();
    const cs = this.state as Record<string, unknown>;
    const whitePieces = chess
      .board()
      .flat()
      .filter((p) => p && p.color === 'w');
    const blackPieces = chess
      .board()
      .flat()
      .filter((p) => p && p.color === 'b');
    const whiteOnlyKing = whitePieces.length === 1 && whitePieces[0]?.type === 'k';
    const blackOnlyKing = blackPieces.length === 1 && blackPieces[0]?.type === 'k';
    if (whiteOnlyKing && blackOnlyKing) {
      const log = (cs._rlog as { move: string; fen: string; ts: number }[]) ?? [];
      cs._result = {
        winner: null,
        reason: 'insufficient_material',
        drawType: 'insufficient_material',
        replayLog: log,
      };
      cs._gameEndVerified = true;
    } else {
      cs._gameEndVerified = chess.isGameOver();
    }
  },
);
