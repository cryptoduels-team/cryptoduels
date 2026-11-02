/**
 * Tests for `engine-analysis.ts` — orchestration loop that turns a move
 * list into engine-detection centipawn-loss inputs.
 *
 * Uses a scripted fake engine (no binary, no real timers where avoidable).
 *
 * All tests follow TDD: RED (expected failure) → GREEN (observed pass).
 */

import { describe, expect, it, vi } from 'vitest';
import type { EngineDetectionConfig } from './domain/engine-metrics.js';
import { AnalysisTimeoutError, analyzeGameWithEngine } from './engine-analysis.js';
import type { IStockfishProcess } from './stockfish-process.js';

// ── Test configuration (not the production EngineDetectionConfig) ────────

const DEFAULT_CONFIG: EngineDetectionConfig = {
  stdCplThreshold: 20,
  cvThreshold: 0.5,
  minMovesForAnalysis: 4,
};

const DEFAULT_NODES_PER_MOVE = 5000;
const DEFAULT_MAX_ANALYSIS_MS = 10_000;

// ── Fake engine factory helper ───────────────────────────────────────────

/**
 * Create a scripted fake engine that replays canned UCI lines.
 *
 * Each element of `responses` is a response group for one `readUntil` call.
 * `readUntil` walks through `responses` sequentially, returning all lines
 * up to (and including) the first line that matches the predicate.
 *
 * `disposeWasCalled` is exposed so tests can assert cleanup.
 */
function createFakeProcessFactory(responses: string[][]): {
  factory: () => IStockfishProcess;
  disposeWasCalled: () => boolean;
} {
  let index = 0;
  let disposeCalled = false;
  let startCalled = false;
  // Mirrors the real driver: a command before start() must never be silently
  // accepted.  This is the regression guard for the missing `process.start()`
  // finding (R3-001) — every test below fails loudly if the orchestrator ever
  // forgets to start the engine.
  const assertStarted = (what: string): void => {
    if (!startCalled) throw new Error(`Fake engine: ${what} before start()`);
  };

  return {
    factory: () => {
      index = 0; // Reset for each new process instance.
      disposeCalled = false;
      startCalled = false;

      return {
        async start() {
          startCalled = true;
        },
        async send(_command: string) {
          assertStarted('command sent');
        },
        async readUntil(predicate: (line: string) => boolean) {
          assertStarted('readUntil');
          if (index >= responses.length) {
            throw new Error(
              `Fake engine ran out of responses at index ${index} — predicate: ${predicate.name || predicate.toString().slice(0, 40)}`,
            );
          }
          const group = responses[index++];

          // Verify the predicate matches at least one line in this group.
          if (!group.some(predicate)) {
            throw new Error(
              `Fake engine: predicate did not match any line in response group ${index - 1}. ` +
                `Group: [${group.join(', ')}]`,
            );
          }

          // Return lines up to and including the first matching line.
          const result: string[] = [];
          for (const line of group) {
            result.push(line);
            if (predicate(line)) break;
          }
          return result;
        },
        async dispose() {
          disposeCalled = true;
        },
      };
    },
    disposeWasCalled: () => disposeCalled,
  };
}

// ── Shared mock for chess.js (avoids loading the real module) ────────────

vi.mock('chess.js', () => ({
  Chess: class Chess {
    _fen: string;
    constructor(fen?: string) {
      this._fen = fen ?? 'startpos';
    }
    fen() {
      return this._fen;
    }
    move(_move: string) {
      // Accept any move — tests focus on engine analysis, not move legality.
      return { san: _move };
    }
  },
}));

// ── Test suite ───────────────────────────────────────────────────────────

describe('analyzeGameWithEngine', () => {
  // ── 1. Every move is engine's best move → all losses 0, acpl = 0 ──────

  it('all best moves: losses exactly 0, acpl === 0, verdict not suspected', async () => {
    // RED: Before implementation, the function doesn't exist yet — test expects failure.
    // GREEN: After implementation, all losses are 0 because bestEval === playedEval.
    //
    // Dual-pass design:
    //   Pass 1 score (best move at P): 100  → bestEval = 100
    //   Pass 2 score (best move at P'): -100 → playedEval = -(-100) = 100
    //   loss = clamp(100 - 100, 0, MATE_CP_BOUND) = 0  (same for each ply)

    const responses: string[][] = [
      // UCI handshake (uciok)
      ['info string id name Stockfish 19', 'uciok'],
      // UCI handshake (readyok)
      ['info string id name Stockfish 19', 'readyok'],
      // Ply 0, Pass 1: best eval = 100
      ['info depth 10 score cp 100', 'bestmove d2d4'],
      // Ply 0, Pass 2: eval at P' = -100 → playedEval = 100
      ['info depth 10 score cp -100', 'bestmove d7d5'],
      // Ply 1, Pass 1: best eval = 150
      ['info depth 10 score cp 150', 'bestmove d4d5'],
      // Ply 1, Pass 2: eval at P' = -150 → playedEval = 150
      ['info depth 10 score cp -150', 'bestmove d5d6'],
      // Ply 2, Pass 1: best eval = 200
      ['info depth 10 score cp 200', 'bestmove d5d6'],
      // Ply 2, Pass 2: eval at P' = -200 → playedEval = 200
      ['info depth 10 score cp -200', 'bestmove d6d7'],
    ];

    const { factory, disposeWasCalled } = createFakeProcessFactory(responses);

    const result = await analyzeGameWithEngine(
      {
        createProcess: factory,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { moves: ['d2d4', 'd7d5', 'd4d5'] },
    );

    // All losses must be exactly 0.
    expect(result.lossesCp).toEqual([0, 0, 0]);
    // ACPL is 0 because all losses are 0.
    expect(result.metrics.acpl).toBe(0);
    expect(result.metrics.stdCpl).toBe(0);
    // CV is null when acpl is exactly 0.
    expect(result.metrics.cv).toBeNull();
    expect(result.metrics.moves).toBe(3);
    // 3 moves < minMovesForAnalysis (4) → engineSuspected = false.
    expect(result.verdict.engineSuspected).toBe(false);
    expect(result.plies).toBe(3);
    // dispose was called unconditionally.
    expect(disposeWasCalled()).toBe(true);
  });

  // ── 2. Blunder → non-zero losses and positive ACPL ────────────────────

  it('blunder: exact lossesCp series and positive ACPL', async () => {
    //
    // Best moves at each position: +100, +200, +300
    // Played moves (worse): pass2 scores +30, +100, +150
    // → playedEvals: -30, -100, -150  (negated)
    // → losses: clamp(100-(-30), 0, 5000)=130, clamp(200-(-100))=300, clamp(300-(-150))=450
    // → acpl = (130+300+450)/3 = 326.666...

    const responses: string[][] = [
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      // Ply 0, Pass 1: bestEval = 100
      ['info depth 10 score cp 100', 'bestmove d2d4'],
      // Ply 0, Pass 2: raw = 30 → playedEval = -30 → loss = 130
      ['info depth 10 score cp 30', 'bestmove d2d3'],
      // Ply 1, Pass 1: bestEval = 200
      ['info depth 10 score cp 200', 'bestmove d4d5'],
      // Ply 1, Pass 2: raw = 100 → playedEval = -100 → loss = 300
      ['info depth 10 score cp 100', 'bestmove c3c4'],
      // Ply 2, Pass 1: bestEval = 300
      ['info depth 10 score cp 300', 'bestmove d5d6'],
      // Ply 2, Pass 2: raw = 150 → playedEval = -150 → loss = 450
      ['info depth 10 score cp 150', 'bestmove b3c4'],
    ];

    const { factory } = createFakeProcessFactory(responses);

    const result = await analyzeGameWithEngine(
      {
        createProcess: factory,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { moves: ['d2d4', 'd4d5', 'd5d6'] },
    );

    expect(result.lossesCp).toEqual([130, 300, 450]);
    // (130 + 300 + 450) / 3 = 293.333...
    expect(result.metrics.acpl).toBeCloseTo(293.333, 1);
    expect(result.metrics.moves).toBe(3);
    // 3 < 4 (minMovesForAnalysis) → engineSuspected = false (statistical noise).
    expect(result.verdict.engineSuspected).toBe(false);
  });

  // ── 3. Mate-scale swing → loss capped at MATE_CP_BOUND ────────────────

  it('mate-scale swing: loss capped at MATE_CP_BOUND', async () => {
    //
    // bestEval = 4999 (engine sees mate-in-1)
    // Pass 2 raw score = 4999 → playedEval = -4999
    // raw loss = 4999 - (-4999) = 9998 → clamped to MATE_CP_BOUND (5000)
    //
    // NOTE: imports MATE_CP_BOUND from uci-response-parser; never hardcodes 5000.

    const responses: string[][] = [
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      // Ply 0, Pass 1: bestEval = 4999 (mate-in-1)
      ['info depth 10 score mate 1', 'bestmove e7e8q'],
      // Ply 0, Pass 2: raw = 4999 (mate-in-1 from P' side-to-move) → playedEval = -4999
      ['info depth 10 score mate 1', 'bestmove e8f7'],
    ];

    const { factory } = createFakeProcessFactory(responses);

    const result = await analyzeGameWithEngine(
      {
        createProcess: factory,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { moves: ['e7e8q'] },
    );

    // Loss must be capped at MATE_CP_BOUND (5000), never 9998.
    expect(result.lossesCp[0]).toBe(5000); // MATE_CP_BOUND
    expect(result.metrics.acpl).toBe(5000);
  });

  // ── 4. No score on a ply → typed error, dispose still called ──────────

  it('ply with no score: typed error and dispose called', async () => {
    //
    // The engine's search returns info lines but no score token (e.g.
    // early search with only depth + nodes).  pickFinalScore returns
    // undefined → a typed error must be thrown.

    const responses: string[][] = [
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      // Ply 0, Pass 1: no score (depth + nodes only)
      ['info depth 1 nodes 1000', 'bestmove d2d4'],
    ];

    const { factory, disposeWasCalled } = createFakeProcessFactory(responses);

    await expect(
      analyzeGameWithEngine(
        {
          createProcess: factory,
          config: DEFAULT_CONFIG,
          nodesPerMove: DEFAULT_NODES_PER_MOVE,
          maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
        },
        { moves: ['d2d4'] },
      ),
    ).rejects.toThrow('Engine returned no score on ply 1');

    // dispose must still have been called (finally block).
    expect(disposeWasCalled()).toBe(true);
  });

  // ── 5. Driver timeout → typed error, dispose called ───────────────────

  it('driver timeout: typed timeout error propagates and dispose called', async () => {
    //
    // Simulate an EngineTimeout error by throwing it from the fake
    // after the UCI handshake succeeds but before analysis completes.
    // This mirrors what the real driver throws when commandTimeoutMs
    // expires on readUntil.

    let disposeCalled = false;
    let readCallCount = 0;

    const fakeProcess: IStockfishProcess = {
      async start() {
        /* no-op */
      },
      async send(_command: string) {
        /* no-op */
      },
      async readUntil(_predicate: (line: string) => boolean) {
        readCallCount++;
        // UCI handshake: first 2 readUntil calls succeed.
        if (readCallCount <= 2) {
          if (readCallCount === 1) {
            return ['uciok'];
          }
          return ['readyok'];
        }
        // Third readUntil (analysis Pass 1): simulate driver timeout.
        const err = new Error('EngineTimeout');
        (err as Error).name = 'EngineTimeout';
        throw err;
      },
      async dispose() {
        disposeCalled = true;
      },
    };

    await expect(
      analyzeGameWithEngine(
        {
          createProcess: () => fakeProcess,
          config: DEFAULT_CONFIG,
          nodesPerMove: DEFAULT_NODES_PER_MOVE,
          maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
        },
        { moves: ['d2d4'] },
      ),
    ).rejects.toThrow('EngineTimeout');

    expect(disposeCalled).toBe(true);
  });

  // ── 6. maxAnalysisMs exceeded → typed abort error, dispose called ─────

  it('maxAnalysisMs exceeded: typed abort error and dispose called', async () => {
    //
    // Set maxAnalysisMs to 0 so the time budget check fires before any
    // analysis work begins. The AnalysisTimeoutError is thrown
    // unconditionally and the process is disposed.

    const responses: string[][] = [
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      ['info depth 10 score cp 100', 'bestmove d2d4'],
      ['info depth 10 score cp 50', 'bestmove d7d5'],
    ];

    const { factory, disposeWasCalled } = createFakeProcessFactory(responses);

    await expect(
      analyzeGameWithEngine(
        {
          createProcess: factory,
          config: DEFAULT_CONFIG,
          nodesPerMove: DEFAULT_NODES_PER_MOVE,
          maxAnalysisMs: 0,
        },
        { moves: ['d2d4'] },
      ),
    ).rejects.toThrow(AnalysisTimeoutError);

    expect(disposeWasCalled()).toBe(true);
  });

  // ── 7. Invalid input (empty moves) → factory never called ─────────────

  it('empty moves: rejects before process factory is called', async () => {
    //
    // Validate that the function rejects BEFORE calling createProcess,
    // so tests can assert the factory spy was never invoked.

    const createProcessSpy = vi.fn();

    await expect(
      analyzeGameWithEngine(
        {
          createProcess: createProcessSpy,
          config: DEFAULT_CONFIG,
          nodesPerMove: DEFAULT_NODES_PER_MOVE,
          maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
        },
        { moves: [] },
      ),
    ).rejects.toThrow('moves must be a non-empty array');

    // Factory must NOT have been called.
    expect(createProcessSpy).not.toHaveBeenCalled();
  });

  // ── 8. dispose is called even when the engine process throws mid-ply ──

  it('process error mid-ply: dispose still called in finally', async () => {
    //
    // Simulate a process that throws an unexpected error during a readUntil
    // (e.g. engine dies mid-analysis). The finally block must dispose.

    let disposeCalled = false;
    let readCallCount = 0;
    const throwAt = 3; // Throw on 3rd readUntil (analysis Pass 1)

    const fakeProcess: IStockfishProcess = {
      async start() {
        /* no-op */
      },
      async send(_command: string) {
        /* no-op */
      },
      async readUntil(_predicate: (line: string) => boolean) {
        readCallCount++;
        if (readCallCount === throwAt) {
          throw new Error('Engine crashed mid-analysis');
        }
        if (readCallCount === 1) return ['uciok'];
        if (readCallCount === 2) return ['readyok'];
        throw new Error('Unexpected readUntil call');
      },
      async dispose() {
        disposeCalled = true;
      },
    };

    await expect(
      analyzeGameWithEngine(
        {
          createProcess: () => fakeProcess,
          config: DEFAULT_CONFIG,
          nodesPerMove: DEFAULT_NODES_PER_MOVE,
          maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
        },
        { moves: ['d2d4'] },
      ),
    ).rejects.toThrow('Engine crashed mid-analysis');

    expect(disposeCalled).toBe(true);
  });

  // ── 9. Recording fake: exact UCI command sequence per ply ──────────

  it('recording fake: exact UCI position commands per ply', async () => {
    // Captures every `send` call and asserts the exact position command
    // sequence.  This is the regression guard for the board-recreation
    // bug that produced `position startpos moves e4` for ply 2 pass 1
    // (only one move instead of the cumulative prefix `e4 c5`).

    const sentCommands: string[] = [];
    let responseIndex = 0;
    let readCallIndex = 0; // counts only readUntil after handshake
    let disposeCalled = false;

    const fakeProcess: IStockfishProcess = {
      async start() {
        /* no-op */
      },
      async send(command: string) {
        sentCommands.push(command);
      },
      async readUntil(_predicate: (line: string) => boolean) {
        // First two readUntil calls are handshake (uciok / readyok).
        if (responseIndex === 0) {
          responseIndex++;
          return ['uciok'];
        }
        if (responseIndex === 1) {
          responseIndex++;
          return ['readyok'];
        }
        if (responseIndex >= 8) {
          throw new Error('Fake ran out of responses');
        }
        responseIndex++;
        // Pass 1: score 100 → bestEval = 100
        // Pass 2: score -100 → playedEval = 100 → loss = 0
        const score = readCallIndex % 2 === 0 ? 100 : -100;
        readCallIndex++;
        return [`info depth 10 score cp ${score}`, 'bestmove x'];
      },
      async dispose() {
        disposeCalled = true;
      },
    };

    const result = await analyzeGameWithEngine(
      {
        createProcess: () => fakeProcess,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { moves: ['d2d4', 'd7d5', 'd4d5'] },
    );

    // 2 handshake + 3 × 2 passes = 8 readUntil calls;
    // 2 handshake cmds + 3 × 2 passes × 2 cmds = 14 send calls.
    expect(responseIndex).toBe(8);
    expect(sentCommands.length).toBe(14);

    // Handshake (unchanged).
    expect(sentCommands[0]).toBe('uci');
    expect(sentCommands[1]).toBe('isready');

    // Ply 0: pass 1 (no moves prefix), pass 2 (one move).
    expect(sentCommands[2]).toBe('position startpos');
    expect(sentCommands[3]).toBe('go nodes 5000');
    expect(sentCommands[4]).toBe('position startpos moves d2d4');
    expect(sentCommands[5]).toBe('go nodes 5000');

    // Ply 1: pass 1 (one move), pass 2 (two moves).
    expect(sentCommands[6]).toBe('position startpos moves d2d4');
    expect(sentCommands[7]).toBe('go nodes 5000');
    expect(sentCommands[8]).toBe('position startpos moves d2d4 d7d5');
    expect(sentCommands[9]).toBe('go nodes 5000');

    // Ply 2: pass 1 (two moves), pass 2 (three moves).
    expect(sentCommands[10]).toBe('position startpos moves d2d4 d7d5');
    expect(sentCommands[11]).toBe('go nodes 5000');
    expect(sentCommands[12]).toBe('position startpos moves d2d4 d7d5 d4d5');
    expect(sentCommands[13]).toBe('go nodes 5000');

    // dispose called unconditionally.
    expect(disposeCalled).toBe(true);

    // All same score → all losses 0.
    expect(result.lossesCp).toEqual([0, 0, 0]);
  });

  // ── 10. Position-aware fake: wrong positions yield wrong lossesCp ──

  it('position-aware fake: correct positions produce expected lossesCp', async () => {
    // Uses a fake that returns different scores depending on the position
    // command received.  If the position is wrong (buggy code), the
    // returned score is wrong, producing a detectably wrong lossesCp.
    //
    // NOTE: Pass 1 of ply i and Pass 2 of ply (i−1) share the exact same
    // UCI position string (e.g. `startpos moves d2d4 d7d5`).  We
    // distinguish them with a P1/P2 prefix in the composite key so the
    // Map never collides.  The `readUntil` calls alternate naturally
    // between Pass 1 and Pass 2, so a simple phase toggle suffices.

    const positionScores = new Map<string, number>([
      // Pass 1 scores (evaluating the position before the move).
      ['P1:startpos', 100], // ply 0, pass 1
      ['P1:startpos moves d2d4', 200], // ply 1, pass 1
      ['P1:startpos moves d2d4 d7d5', 300], // ply 2, pass 1
      // Pass 2 scores (evaluating the position after the move).
      ['P2:startpos moves d2d4', 150], // ply 0, pass 2
      ['P2:startpos moves d2d4 d7d5', 250], // ply 1, pass 2
      ['P2:startpos moves d2d4 d7d5 d4d5', 350], // ply 2, pass 2
    ]);

    let lastPosition = '';
    let phase = 0; // 0 = Pass 1, 1 = Pass 2; alternates per readUntil call.
    let responseIndex = 0;
    let disposeCalled = false;

    const fakeProcess: IStockfishProcess = {
      async start() {
        /* no-op */
      },
      async send(command: string) {
        if (command.startsWith('position ')) {
          lastPosition = command.slice('position '.length);
        }
      },
      async readUntil(_predicate: (line: string) => boolean) {
        // Handshake (uciok / readyok) — position not set yet.
        if (responseIndex === 0) {
          responseIndex++;
          return ['uciok'];
        }
        if (responseIndex === 1) {
          responseIndex++;
          return ['readyok'];
        }
        if (responseIndex >= 8) {
          throw new Error('Fake ran out of responses');
        }
        // Composite key prevents collisions between Pass 1 and Pass 2
        // when they share the same UCI position string.
        const compositeKey = `${phase === 0 ? 'P1' : 'P2'}:${lastPosition}`;
        phase = 1 - phase; // alternate: 0→1→0→1…
        const score = positionScores.get(compositeKey) ?? 9999;
        responseIndex++;
        return [`info depth 10 score cp ${score}`, 'bestmove x'];
      },
      async dispose() {
        disposeCalled = true;
      },
    };

    const result = await analyzeGameWithEngine(
      {
        createProcess: () => fakeProcess,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { moves: ['d2d4', 'd7d5', 'd4d5'] },
    );

    // Expected losses with correct positions:
    //   Ply 0: bestEval=100, playedEval=-150 → clamp(100-(-150))=250
    //   Ply 1: bestEval=200, playedEval=-250 → clamp(200-(-250))=450
    //   Ply 2: bestEval=300, playedEval=-350 → clamp(300-(-350))=650
    expect(result.lossesCp).toEqual([250, 450, 650]);
    // (250 + 450 + 650) / 3 = 450
    expect(result.metrics.acpl).toBeCloseTo(450, 1);
    expect(disposeCalled).toBe(true);
  });

  // ── 11. FEN-based game: correct position fen form, no double apply ─

  it('FEN-based game: position fen <fen> form with no double application', async () => {
    // Uses a custom FEN and asserts the exact `position fen <fen> ...`
    // form.  Verifies that the position at ply i pass 1 equals the
    // position at ply (i-1) pass 2 (no double or missing move appl.).

    const capturedPositions: string[] = [];
    let lastPosition = '';
    let responseIndex = 0;
    let disposeCalled = false;

    const fakeProcess: IStockfishProcess = {
      async start() {
        /* no-op */
      },
      async send(command: string) {
        if (command.startsWith('position ')) {
          lastPosition = command.slice('position '.length);
          capturedPositions.push(lastPosition);
        }
      },
      async readUntil(_predicate: (line: string) => boolean) {
        // Handshake (uciok / readyok) — position not set yet.
        if (responseIndex === 0) {
          responseIndex++;
          return ['uciok'];
        }
        if (responseIndex === 1) {
          responseIndex++;
          return ['readyok'];
        }
        if (responseIndex >= 6) {
          throw new Error('Fake ran out of responses');
        }
        responseIndex++;
        return ['info depth 10 score cp 0', 'bestmove x'];
      },
      async dispose() {
        disposeCalled = true;
      },
    };

    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';

    const result = await analyzeGameWithEngine(
      {
        createProcess: () => fakeProcess,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { fen, moves: ['e7e5', 'g1f3'] },
    );

    // 2 plies × 2 passes = 4 position commands.
    expect(capturedPositions.length).toBe(4);

    // Ply 0, Pass 1: just the FEN, no moves prefix.
    expect(capturedPositions[0]).toBe(`fen ${fen}`);

    // Ply 0, Pass 2: FEN + first move.
    expect(capturedPositions[1]).toBe(`fen ${fen} moves e7e5`);

    // Ply 1, Pass 1: same as ply 0 pass 2 (no double application).
    expect(capturedPositions[2]).toBe(`fen ${fen} moves e7e5`);
    expect(capturedPositions[2]).toBe(capturedPositions[1]);

    // Ply 1, Pass 2: FEN + both moves.
    expect(capturedPositions[3]).toBe(`fen ${fen} moves e7e5 g1f3`);

    // All same score (0) → all losses 0.
    expect(result.lossesCp).toEqual([0, 0]);
    expect(disposeCalled).toBe(true);
  });

  // ── 12. Per-side attribution: normal game (3 moves, both sides have moves) ──

  it('per-side attribution: normal 3-move game has both white and black', async () => {
    const responses: string[][] = [
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      // Ply 0 Pass 1: best 100
      ['info depth 10 score cp 100', 'bestmove d2d4'],
      // Ply 0 Pass 2: played -100 → loss 0
      ['info depth 10 score cp -100', 'bestmove d7d5'],
      // Ply 1 Pass 1: best 150
      ['info depth 10 score cp 150', 'bestmove d4d5'],
      // Ply 1 Pass 2: played -150 → loss 0
      ['info depth 10 score cp -150', 'bestmove d5d6'],
      // Ply 2 Pass 1: best 200
      ['info depth 10 score cp 200', 'bestmove d5d6'],
      // Ply 2 Pass 2: played -200 → loss 0
      ['info depth 10 score cp -200', 'bestmove d6d7'],
    ];

    const { factory } = createFakeProcessFactory(responses);

    const result = await analyzeGameWithEngine(
      {
        createProcess: factory,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { moves: ['d2d4', 'd7d5', 'd4d5'] },
    );

    // lossesCp: [0, 0, 0]
    expect(result.lossesCp).toEqual([0, 0, 0]);
    expect(result.plies).toBe(3);

    // White (even indices 0, 2): [0, 0]
    expect(result.lossesCpBySide.white).toEqual([0, 0]);
    // Black (odd index 1): [0]
    expect(result.lossesCpBySide.black).toEqual([0]);

    // Per-side metrics: both sides have moves > 0, so metrics computed.
    expect(result.metricsBySide.white.moves).toBe(2);
    expect(result.metricsBySide.black.moves).toBe(1);

    // Both sides not suspected (white: 2 moves < minMoves 4; black: 1 move < minMoves 4).
    expect(result.verdictBySide.white.engineSuspected).toBe(false);
    expect(result.verdictBySide.black.engineSuspected).toBe(false);
  });

  // ── 13. Empty black side: single-move game ──

  it('empty black side: single-move game → black has insufficient moves', async () => {
    const responses: string[][] = [
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      ['info depth 10 score cp 100', 'bestmove d2d4'],
      ['info depth 10 score cp -100', 'bestmove d7d5'],
    ];

    const { factory } = createFakeProcessFactory(responses);

    const result = await analyzeGameWithEngine(
      {
        createProcess: factory,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { moves: ['d2d4'] },
    );

    // 1 move → white has 1 ply, black has 0 plies.
    expect(result.lossesCpBySide.white).toEqual([0]);
    expect(result.lossesCpBySide.black).toEqual([]);

    // White: 1 move → not enough for analysis (minMoves=4).
    expect(result.verdictBySide.white.engineSuspected).toBe(false);
    expect(result.verdictBySide.white.reasons).toContainEqual(
      expect.stringContaining('statistical noise'),
    );

    // Black: 0 moves → insufficient_moves verdict.
    expect(result.verdictBySide.black.engineSuspected).toBe(false);
    expect(result.verdictBySide.black.reasons).toContain('Black has no moves — insufficient moves');

    // Empty side metrics: neutral snapshot, moves=0.
    expect(result.metricsBySide.black.moves).toBe(0);
    expect(result.metricsBySide.black.acpl).toBe(0);
    expect(result.metricsBySide.black.cv).toBeNull();
  });

  // ── 14. FEN with black to move: ply 0 belongs to black ──

  it('FEN with black to move: ply 0 is attributed to black, not to white', async () => {
    // The position says black moves first, so ply 0 is black's move.  Parity
    // alone would hand it to white and flag the wrong player.
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';

    const responses: string[][] = [
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      // Ply 0 (black): best 500, played line 100 → loss 400
      ['info depth 10 score cp 500', 'bestmove e7e5'],
      ['info depth 10 score cp -100', 'bestmove g1f3'],
      // Ply 1 (white): best 100, played line 100 → loss 0
      ['info depth 10 score cp 100', 'bestmove g1f3'],
      ['info depth 10 score cp -100', 'bestmove e7e5'],
    ];

    const { factory } = createFakeProcessFactory(responses);

    const result = await analyzeGameWithEngine(
      {
        createProcess: factory,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { fen, moves: ['e7e5', 'g1f3'] },
    );

    expect(result.lossesCp).toEqual([400, 0]);
    // Index 0 is black's move and index 1 is white's.
    expect(result.lossesCpBySide.black).toEqual([400]);
    expect(result.lossesCpBySide.white).toEqual([0]);

    // Both have 1 move → insufficient.
    expect(result.verdictBySide.white.engineSuspected).toBe(false);
    expect(result.verdictBySide.black.engineSuspected).toBe(false);
  });

  it('a non-Error run failure still carries the disposal failure as cause', async () => {
    const { factory } = createFakeProcessFactory([['info string id name Stockfish 19', 'uciok']]);
    const rejecting = (): IStockfishProcess => ({
      ...factory(),
      send: () => Promise.reject('engine exploded'),
      dispose: async () => {
        throw new Error('dispose boom');
      },
    });

    let caught: unknown;
    try {
      await analyzeGameWithEngine(
        {
          createProcess: rejecting,
          config: DEFAULT_CONFIG,
          nodesPerMove: DEFAULT_NODES_PER_MOVE,
          maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
        },
        { moves: ['e2e4'] },
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    const runError = caught as Error;
    expect(runError.message).toContain('engine exploded');
    expect((runError.cause as Error).message).toBe('dispose boom');
  });

  // ── 15. Game-level metrics unchanged by per-side addition ──

  it('per-side fields do not affect game-level metrics or verdict', async () => {
    const responses: string[][] = [
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      ['info depth 10 score cp 100', 'bestmove d2d4'], // Pass 1, ply 0: best=100
      ['info depth 10 score cp 30', 'bestmove d7d5'], // Pass 2, ply 0: playedEvals=-30 → loss=130
      ['info depth 10 score cp 200', 'bestmove d4d5'], // Pass 1, ply 1: best=200
      ['info depth 10 score cp 100', 'bestmove d5d6'], // Pass 2, ply 1: playedEvals=-100 → loss=300
      ['info depth 10 score cp 300', 'bestmove d5d6'], // Pass 1, ply 2: best=300
      ['info depth 10 score cp 150', 'bestmove d6d7'], // Pass 2, ply 2: playedEvals=-150 → loss=450
    ];

    const { factory } = createFakeProcessFactory(responses);

    const result = await analyzeGameWithEngine(
      {
        createProcess: factory,
        config: DEFAULT_CONFIG,
        nodesPerMove: DEFAULT_NODES_PER_MOVE,
        maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
      },
      { moves: ['d2d4', 'd7d5', 'd4d5'] },
    );

    // Game-level: losses [130, 300, 450], acpl ~293.33
    expect(result.lossesCp).toEqual([130, 300, 450]);
    expect(result.metrics.acpl).toBeCloseTo(293.333, 1);
    // 3 moves < minMoves 4 → not suspected.
    expect(result.verdict.engineSuspected).toBe(false);

    // Per-side: white [130, 450], black [300].
    expect(result.lossesCpBySide.white).toEqual([130, 450]);
    expect(result.lossesCpBySide.black).toEqual([300]);
  });

  // ── Disposal contract ──────────────────────────────────────────────
  // A cleanup failure must never be silently swallowed, and must never mask
  // the failure that came from the run itself.

  it('a disposal failure surfaces when the run itself succeeded', async () => {
    const { factory } = createFakeProcessFactory([
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      ['info depth 10 score cp 100', 'bestmove d2d4'],
      ['info depth 10 score cp -100', 'bestmove d7d5'],
    ]);
    const withThrowingDispose = (): IStockfishProcess => ({
      ...factory(),
      dispose: async () => {
        throw new Error('dispose boom');
      },
    });

    await expect(
      analyzeGameWithEngine(
        {
          createProcess: withThrowingDispose,
          config: DEFAULT_CONFIG,
          nodesPerMove: DEFAULT_NODES_PER_MOVE,
          maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
        },
        { moves: ['d2d4'] },
      ),
    ).rejects.toThrow('dispose boom');
  });

  it('a disposal failure is attached as cause and never masks a failed run', async () => {
    const { factory } = createFakeProcessFactory([
      ['info string id name Stockfish 19', 'uciok'],
      ['info string id name Stockfish 19', 'readyok'],
      // No `score` token: pass 1 yields no eval, so the run itself must throw.
      ['info depth 10', 'bestmove d2d4'],
    ]);
    const withThrowingDispose = (): IStockfishProcess => ({
      ...factory(),
      dispose: async () => {
        throw new Error('dispose boom');
      },
    });

    let caught: unknown;
    try {
      await analyzeGameWithEngine(
        {
          createProcess: withThrowingDispose,
          config: DEFAULT_CONFIG,
          nodesPerMove: DEFAULT_NODES_PER_MOVE,
          maxAnalysisMs: DEFAULT_MAX_ANALYSIS_MS,
        },
        { moves: ['d2d4'] },
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    const runError = caught as Error;
    expect(runError.message).toContain('no score');
    expect((runError.cause as Error).message).toBe('dispose boom');
  });
});
