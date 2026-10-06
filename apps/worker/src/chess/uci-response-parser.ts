/**
 * UCI engine response parser — pure, deterministic, zero I/O.
 *
 * Parses Stockfish-style `info` lines and extracts the deepest search score
 * plus the final `bestmove`. All functions are side-effect free and make no
 * system calls.
 *
 * ── Mate-convert arithmetic ─────────────────────────────────────────────
 * UCI expresses mate as distance-to-mate from the **side to move**'s perspective:
 *   - Positive `N` = mate FOR the side to move in N plies.
 *   - Negative `N` = mate AGAINST the side to move in |N| plies.
 *
 * Conversion to centipawns:
 *   scoreCp = sign(N) * (MATE_CP_BOUND - |N|)
 *
 * This keeps every mate eval strictly inside (−MATE_CP_BOUND, +MATE_CP_BOUND),
 * never hitting ±MATE_CP_BOUND itself because UCI mate distance N is always ≥ 1.
 *
 * The invariant: no finite eval can exceed ±MATE_CP_BOUND, so callers can use
 * it as a hard clamp ceiling without special-casing mate values separately.
 */

// ── Constants ───────────────────────────────────────────────────────────

/**
 * Centipawn bound used for mate conversion and loss clamping.
 *
 * All mate distances map into (−MATE_CP_BOUND, +MATE_CP_BOUND).
 * Shared between the parser, the process driver, and property tests.
 */
export const MATE_CP_BOUND = 5000;

// ── Types ───────────────────────────────────────────────────────────────

/**
 * Extracted data from a single UCI `info` line.
 * Only `depth` and `scoreCp` are captured; everything else is discarded.
 */
export interface UciInfoScore {
  depth?: number;
  scoreCp?: number;
}

// ── Helpers ─────────────────────────────────────────────────────────────

/**
 * Parse a single UCI `info` line and extract `depth` and `score` fields.
 *
 * Recognises only `info` lines (starts with `info`); returns `null` for
 * anything else.  Extracts the LAST `depth N` token and the first score
 * token found (`score cp X` or `score mate N`).  If an info line has no
 * recognisable score, `scoreCp` is omitted (undefined) — never defaulted
 * to 0 — so callers can distinguish "no score" from "score is 0.00".
 *
 * @param line — a single line from a UCI engine response.
 * @returns extracted fields or `null` for non-`info` lines.
 */
export function parseUciInfoLine(line: string): UciInfoScore | null {
  if (!line.startsWith('info ')) {
    return null;
  }

  const result: UciInfoScore = {};
  let lastDepth: number | undefined;

  // Tokenise the info line and walk tokens linearly.
  // We always keep the LAST `depth N` because deeper search
  // refines earlier shallow results.
  const tokens = line.split(/\s+/);
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];

    if (t === 'depth') {
      const next = tokens[++i];
      const d = Number(next);
      if (Number.isFinite(d) && d > 0) {
        lastDepth = d;
      }
      i++;
      continue;
    }

    if (t === 'score') {
      const kind = tokens[++i];
      const valStr = tokens[++i];
      const val = Number(valStr);
      if (!Number.isFinite(val)) {
        i++;
        continue;
      }

      if (kind === 'cp') {
        result.scoreCp = val;
      } else if (kind === 'mate') {
        // Mate for side-to-move: positive N → positive cp.
        // Mate against side-to-move: negative N → negative cp.
        result.scoreCp = Math.sign(val) * (MATE_CP_BOUND - Math.abs(val));
      }
      // Non-score, non-mate tokens (e.g. "nodes") are ignored.
      i++;
      continue;
    }

    i++;
  }

  if (lastDepth !== undefined) {
    result.depth = lastDepth;
  }

  return result;
}

// ── Public API ──────────────────────────────────────────────────────────

/**
 * Pick the final score from a collection of engine output lines.
 *
 * Scans every line, parses the `info` score/depth, and returns the score from
 * the **deepest** search (`depth` wins).  When multiple lines share the same
 * depth, the **last** one wins (the engine refines its evaluation upward).
 *
 * Returns `undefined` when no line contains a scored eval.  Never returns 0
 * as a fabrica-tion — the caller must handle `undefined` to know the engine
 * genuinely had no score (e.g. during early-search "unknown" phases).
 *
 * @param lines — raw output lines from the engine (e.g. from a `bestmove` run).
 * @returns the final score in centipawns, or `undefined` when absent.
 */
export function pickFinalScore(lines: readonly string[]): number | undefined {
  let bestDepth: number | undefined;
  let bestScore: number | undefined;

  for (let i = 0; i < lines.length; i++) {
    const parsed = parseUciInfoLine(lines[i]);
    if (parsed == null) continue;
    if (parsed.scoreCp == null) continue; // skip lines without a score

    const d = parsed.depth ?? 0;
    if (bestDepth == null || d > bestDepth || d === bestDepth) {
      // Deeper wins; at equal depth, last wins (engine refines upward).
      bestDepth = d;
      bestScore = parsed.scoreCp;
    }
  }

  return bestScore;
}

/**
 * Pick the final `bestmove` from engine output lines.
 *
 * Matches the last `bestmove <move>` token.  Returns `undefined` when absent.
 * Keeps this concern separate from score picking (single-responsibility).
 *
 * @param lines — raw output lines from the engine.
 * @returns the bestmove string or `undefined`.
 */
export function pickBestMove(lines: readonly string[]): string | undefined {
  let bestMove: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('bestmove ')) continue;
    // Everything after "bestmove " is the move token (may be "(none)" etc.).
    const move = line.slice('bestmove '.length).trim();
    if (move.length > 0) {
      bestMove = move;
    }
  }

  return bestMove;
}

/**
 * Compute centipawn loss per ply: how much worse was the played move vs
 * the best move at each position.
 *
 * `loss[i] = clamp(bestEvals[i] - playedEvals[i], 0, MATE_CP_BOUND)`
 *
 * All values are from the **mover's perspective** (higher eval = better for
 * the side that just moved).  A positive loss means the played move was
 * worse than the best move.
 *
 * **Why clamp at 0?** Two independent searches (engine best-line search
 * vs. a limited aspiration-window search for the played move) can
 * legitimately return a slightly *higher* eval for the played move due to
 * search-path noise.  Without clamping, one noisy ply would produce a
 * negative CPL and crash the consumer (`computeMoveMetrics` throws on
 * negative input).  Clamping turns search noise into a clean 0 loss.
 *
 * **Why cap at MATE_CP_BOUND?** If the best move is a mate-in-1 (+4999 cp)
 * and the played move is a mate-against (+−4999 cp), the difference is
 * 9998 cp — but that exceeds the bound.  The cap ensures every loss value
 * fits within the same centipawn universe used by the consumer's metrics,
 * preventing runaway values from corrupting ACPL/stdCPL.
 *
 * @param bestEvals — centipawn eval of the best move at each ply.
 * @param playedEvals — centipawn eval of the move the player actually played.
 * @returns per-ply centipawn loss, each in [0, MATE_CP_BOUND].
 * @throws on length mismatch or any non-finite input value.
 */
export function computeLossesCp(
  bestEvals: readonly number[],
  playedEvals: readonly number[],
): number[] {
  const n = bestEvals.length;

  if (n !== playedEvals.length) {
    throw new Error(
      `computeLossesCp: length mismatch — bestEvals=${n}, playedEvals=${playedEvals.length}`,
    );
  }

  // Validate all inputs are finite before any computation.
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(bestEvals[i])) {
      throw new Error(`computeLossesCp: bestEvals[${i}] is ${bestEvals[i]} — must be finite`);
    }
    if (!Number.isFinite(playedEvals[i])) {
      throw new Error(`computeLossesCp: playedEvals[${i}] is ${playedEvals[i]} — must be finite`);
    }
  }

  const losses: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const raw = bestEvals[i] - playedEvals[i];
    // Clamp to [0, MATE_CP_BOUND].
    losses[i] = raw < 0 ? 0 : raw > MATE_CP_BOUND ? MATE_CP_BOUND : raw;
  }

  return losses;
}
