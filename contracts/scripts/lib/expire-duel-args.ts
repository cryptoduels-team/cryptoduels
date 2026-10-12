/**
 * Strict, pure argument parser for the duel-expiration CLI.
 *
 * No side-effects: no `process.exit`, no printing, no `dotenv`.
 * The caller decides the exit strategy.
 */

/* ------------------------------------------------------------------ */
/*  Types                                                             */
/* ------------------------------------------------------------------ */

export type ExpireMode = 'scan' | 'duel' | 'execute';

export type ParsedExpireArgs =
  | { ok: true; mode: ExpireMode; duelId?: bigint }
  | { ok: false; error: string };

/* ------------------------------------------------------------------ */
/*  Parser                                                            */
/* ------------------------------------------------------------------ */

/**
 * Parse CLI arguments into a mode and an optional duel ID.
 *
 * Rules:
 *   --help / -h        → { ok: false, error: '__help__' }
 *   --scan             → { ok: true, mode: 'scan' }
 *   --duel <id>        → { ok: true, mode: 'duel', duelId: <n> }
 *   --execute --duel n → { ok: true, mode: 'execute', duelId: <n> }
 *   --duel n --execute → same (order-independent)
 *   --execute (no id)  → error: missing target
 *   --duel (no id)     → error: missing value
 *   --duel <non-num>   → error: not a positive integer
 *   --scan + --duel    → error: contradictory
 *   unknown flag       → error
 *   no flags           → { ok: true, mode: 'scan' }
 */
export function parseExpireArgs(raw: readonly string[]): ParsedExpireArgs {
  let mode: ExpireMode | undefined;
  let duelIdStr: string | undefined;

  for (let i = 0; i < raw.length; i++) {
    const token = raw[i];

    // ── help ─────────────────────────────────────────────────────
    if (token === '--help' || token === '-h') {
      return { ok: false, error: '__help__' };
    }

    // ── --scan ───────────────────────────────────────────────────
    if (token === '--scan') {
      if (mode !== undefined) {
        return {
          ok: false,
          error:
            'Conflicting flags: --scan combined with another mode. Use only one: --scan, --duel <id>, or --execute --duel <id>.',
        };
      }
      mode = 'scan';
      continue;
    }

    // ── --execute ────────────────────────────────────────────────
    if (token === '--execute') {
      if (mode === 'execute') {
        return {
          ok: false,
          error:
            'Conflicting flags: duplicate --execute. Use only one: --scan, --duel <id>, or --execute --duel <id>.',
        };
      }
      // --duel was already seen — this upgrades to execute (valid combo).
      // --scan was seen — that is a real conflict.
      if (mode === 'scan') {
        return {
          ok: false,
          error:
            'Conflicting flags: --execute combined with --scan. Use only one: --scan, --duel <id>, or --execute --duel <id>.',
        };
      }
      // mode === 'duel' after --duel <id>: upgrade to execute. OK.
      // mode === undefined: nothing seen yet, just set execute.
      mode = 'execute';
      continue;
    }

    // ── --duel ───────────────────────────────────────────────────
    if (token === '--duel') {
      if (mode === 'execute') {
        // --execute was already seen — fine, we'll resolve at the end.
      } else if (mode !== undefined) {
        return {
          ok: false,
          error:
            'Conflicting flags: --duel <id> combined with another mode. Use only one: --scan, --duel <id>, or --execute --duel <id>.',
        };
      }
      // We store the mode as 'duel' unless --execute was already set.
      if (mode === undefined) {
        mode = 'duel';
      }

      const next = raw[++i];
      if (next === undefined) {
        return {
          ok: false,
          error: '--duel requires a positive integer ID, but no value was provided.',
        };
      }
      if (!/^\d+$/.test(next)) {
        return {
          ok: false,
          error: `--duel expects a positive integer ID, got '${next}'.`,
        };
      }
      duelIdStr = next;
      continue;
    }

    // ── unknown flag ─────────────────────────────────────────────
    if (token.startsWith('--')) {
      return {
        ok: false,
        error: `Unknown flag: ${token}. Supported flags: --scan, --duel <id>, --execute, --help.`,
      };
    }
  }

  // ── Post-processing ────────────────────────────────────────────

  // No flags → scan
  if (mode === undefined) {
    return { ok: true, mode: 'scan' };
  }

  // --execute without --duel → error (never silently downgrade)
  if (mode === 'execute' && duelIdStr === undefined) {
    return {
      ok: false,
      error:
        'Refusing to guess the target: --execute requires --duel <id>. Cannot execute without a duel ID.',
    };
  }

  return {
    ok: true,
    mode,
    duelId: duelIdStr !== undefined ? BigInt(duelIdStr) : undefined,
  };
}
