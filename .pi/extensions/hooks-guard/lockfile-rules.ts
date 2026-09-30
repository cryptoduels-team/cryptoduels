/**
 * lockfile-rules.ts — grammar-precise lockfile mutation detection for the
 * hooks-guard shell-side guard.
 *
 * Primary sources (all HTTP 200 when authored):
 *   Bash Reference Manual §3.6 Redirections
 *   https://www.gnu.org/software/bash/manual/html_node/Redirections.html
 *   GNU sed manual 4.10 §2.2 (in-place)
 *   https://www.gnu.org/software/sed/manual/sed.html
 *   perlrun (Perl 5.44) switch documentation
 *   https://perldoc.perl.org/perlrun
 *
 * Limitations (documented in docs/HOOKS-INVENTORY.md):
 *   Backslash escapes inside quotes are NOT parsed (simplified tokenizer).
 *   Wrappers (e.g. `xargs tee`) are not detected.
 *   Perl switches appearing AFTER the program file are not detected.
 *   An arbitrary `node -e fs.writeFileSync` is not parsed.
 *   Targets built from variable expansion or command substitution
 *   (`$LOCKFILE`, `$(...)`) are not resolved.
 *
 * Design notes:
 *   - index.ts is a hard 400 LoC gate (AGENTS.md / F3-G7). Splitting here
 *     keeps index.ts under the limit while concentrating mutation logic.
 *   - The lockfile basename regex and helper are exported so findBlockedWritePath
 *     in index.ts can reuse them (single source of truth).
 */

const HEX_CHAR_RE = /^[0-9a-fA-F]$/;
const OCTAL_CHAR_RE = /^[0-9]$/;

/* ------------------------------------------------------------------ */
/*  Lockfile basename matching                                         */
/* ------------------------------------------------------------------ */

const LOCKFILE_BASENAME =
  /^(?:pnpm-lock\.ya?ml|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?)$/i;

/**
 * Returns true when `filePath` is a generated lockfile (basename match at any
 * depth, case-insensitive).  Normalizes backslashes and lowercases before test.
 */
export function isGeneratedLockfilePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase().split('/').at(-1) ?? '';
  return LOCKFILE_BASENAME.test(normalized);
}

/* ------------------------------------------------------------------ */
/*  Quote-aware tokenizer                                              */
/* ------------------------------------------------------------------ */

/**
 * Split at unquoted whitespace (space, tab, etc.).  Quotes toggle state;
 * unclosed quote at end-of-string → trailing token emitted as-is.
 */
function tokenize(segment: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let inDouble = false;
  let inSingle = false;

  for (const ch of segment) {
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      cur += ch;
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      cur += ch;
    } else if (/\s/.test(ch) && !inDouble && !inSingle) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

/* ------------------------------------------------------------------ */
/*  Redirect scan                                                      */
/* ------------------------------------------------------------------ */

/**
 * Given an operand token (the word part after `>` / `>>` / `>&` / `&>` / `&>>`),
 * classify it per Bash §3.6:
 *   - operand starts with `&`: rest = operand.slice(1).
 *     If rest is digits or `-` → fd duplication (NOT a path).
 *     If fd is empty and rest is not digits/dash → both-streams: rest IS a path.
 *     If fd is set and rest is not digits → bash redirection error (skip).
 *   - operand is `''` or `'|'` → bare operator, target is next token.
 *   - else → operand (stripped of surrounding quotes) is the path.
 *
 * Returns the resolved path (with quotes stripped) or undefined when not a path.
 */
function resolveRedirectOperand(
  operand: string,
  fd: string,
  nextToken: string,
): string | undefined {
  // &word: both-streams or fd-dup
  if (operand.startsWith('&')) {
    const rest = operand.slice(1);
    // fd-duplication: >&word where word is empty, dash, or digits
    if (rest === '' || rest === '-' || /^\d+$/.test(rest)) {
      return undefined;
    }
    if (fd === '') {
      // &>word or &>>word without n: both streams to file
      return rest.replace(/^["']+|["']+$/g, '');
    }
    // n>&word where n is present and rest is not digits/dash: bash error, skip
    return undefined;
  }

  // Bare operator: > or >> or >| with no inline target
  if (operand === '' || operand === '|') {
    return nextToken !== '' ? nextToken.replace(/^["']+|["']+$/g, '') : undefined;
  }

  // Ordinary redirect target
  return operand.replace(/^["']+|["']+$/g, '');
}

/**
 * Scan a token for ALL redirect operators (`>` / `>>` / `>|` / `>&` / `&>` / `&>>`).
 * Walks characters tracking quote state so an unquoted `>` inside quotes is
 * treated as literal text.  Returns every resolved path candidate (or undefined
 * list when no operator was found).
 *
 * Bash §3.6: evaluates EVERY `>` in the token — multiple operators in one
 * token each open a file independently (left-to-right).  For `>a>b`:
 *   first `>` → operand `a` (next unquoted `>` position),
 *   second `>` → operand `b` (rest of token).
 *
 * Uses the token index (`tokenIndex`) to resolve bare-operator targets
 * (`>` with no inline path) from the tokens array — the next token in the
 * stream is always `tokens[tokenIndex + 1]`, regardless of how many `>`
 * operators are inside the current token.
 */
function scanRedirect(
  token: string,
  tokens: readonly string[],
  tokenIndex: number,
): { path: string }[] | undefined {
  // Pass 1: find all unquoted `>` positions and determine each operator's
  // end position (exclusive).  Skips positions already inside a previously
  // detected operator.
  type Op = { start: number; end: number };
  const ops: Op[] = [];
  let inDouble = false;
  let inSingle = false;
  let skipUntil = 0;

  for (let i = 0; i < token.length; i += 1) {
    const ch = token[i];
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (inDouble || inSingle) continue;
    if (i < skipUntil) continue;

    if (ch !== '>') continue;

    // Check if next char extends the operator
    const next = i + 1 < token.length ? token[i + 1] : '';
    if (next === '>' || next === '|') {
      ops.push({ start: i, end: i + 2 });
      skipUntil = i + 2;
    } else {
      ops.push({ start: i, end: i + 1 });
    }
  }

  if (ops.length === 0) return undefined;

  // Pass 2: for each operator, compute fd (whole-digit prefix before `>`) and
  // operand (from operator end to next unquoted `>` or end of token).
  // Classify per §3.6 and collect path candidates.
  const paths: string[] = [];

  for (let j = 0; j < ops.length; j += 1) {
    const op = ops[j];
    const prefix = token.slice(0, op.start);
    const fd = /^\d+$/.test(prefix) ? prefix : '';

    // Operand: from operator end to the start of the next unquoted `>`
    // (for intermediate operators) or end of token (for the last one).
    const nextGtPos = j + 1 < ops.length ? ops[j + 1].start : token.length;
    const operand = token.slice(op.end, nextGtPos);

    // Bare-operator case: operator is at end of token or followed by another
    // operator with empty operand between them — the target is the NEXT
    // TOKEN from the tokens array (not from inside this token).
    // Edge: adjacent bare operators (`cmd >>> pnpm-lock.yaml`) all resolve
    // from the same next token by design; bash rejects `>>>file` as a
    // syntax error, so a conservative block on the shared target is safe.
    const nextToken = operand === '' || operand === '|' ? tokens[tokenIndex + 1] : undefined;

    const resolved = resolveRedirectOperand(operand, fd, nextToken ?? '');

    if (resolved !== undefined) {
      paths.push(resolved);
    }
  }

  if (paths.length === 0) return undefined;
  // Dedupe (lockfile-rules §3.6 multi-bare): multiple bare ops in one token
  // resolve from the same next token (bash rejects `>>>file`).
  return [...new Set(paths)].map((path) => ({ path }));
}

/* ------------------------------------------------------------------ */
/*  In-place switch detection (grammar-driven)                         */
/* ------------------------------------------------------------------ */

interface SwitchGrammar {
  requiredArg: ReadonlySet<string>;
  stringArg: ReadonlySet<string>;
  numericArg: ReadonlySet<string>;
  longInPlace: boolean;
}

// Module-private by design — no external file imports these (grep-verified).
const SED_GRAMMAR: SwitchGrammar = {
  requiredArg: new Set(['e', 'f']),
  stringArg: new Set(),
  numericArg: new Set(['l']),
  longInPlace: true,
};

const PERL_GRAMMAR: SwitchGrammar = {
  requiredArg: new Set(['e', 'E', 'I', 'M', 'm', 'F']),
  stringArg: new Set(['d', 'x', 'V', 'C', 'D']),
  numericArg: new Set(['0', 'l']),
  longInPlace: false,
};

/**
 * Determine whether tokens contain an in-place editing flag.
 * Grammar-driven per-token scan handles:
 *   - sed:  -i, -i.bak, -pi, -ni, -Ei, -E-i, --in-place, --in-place=foo
 *   - perl: -i, -pi, -ni, -pi.bak, -spi.orig, --in-place (perl 5.38+)
 *
 * Key grammar rules (per docs):
 *   sed: -e and -f consume the rest of the token or the NEXT token as their argument.
 *        `sed -fix` = -f ix (script file ix), NOT in-place.
 *        `-Ei` = -E -i (in-place); `-iE` = --in-place=E (backup suffix E).
 *   perl: -e, -E, -I, -M, -m, -F require next token or consume rest.
 *         -i's extension consumes the rest.
 *         -0 takes octal digits or x+hex; -l takes octal digits (cluster continues).
 */
function hasInPlaceSwitch(tokens: readonly string[], grammar: SwitchGrammar): boolean {
  for (let ti = 1; ti < tokens.length; ti += 1) {
    const token = tokens[ti];
    if (token === '--') return false; // end of options
    if (token.startsWith('--')) {
      if (grammar.longInPlace && /^--in-place(?:=|$)/.test(token)) return true;
      continue; // next token
    }
    if (!token.startsWith('-') || token === '-') continue; // not a switch

    const body = token.slice(1);
    let pos = 0;
    while (pos < body.length) {
      const ch = body[pos];

      if (ch === 'i') return true; // in-place; rest of token is backup suffix

      // String arg: consumes rest of token, cluster stops for this token
      if (grammar.stringArg.has(ch)) break;

      // Numeric arg: consume digits, cluster continues
      if (grammar.numericArg.has(ch)) {
        const nextCh = body[pos + 1];
        if (ch === '0' && nextCh === 'x') {
          // hex: -0x1FF
          let h = pos + 2;
          while (h < body.length && HEX_CHAR_RE.test(body[h])) h += 1;
          pos = h;
        } else {
          // octal digits
          let n = pos + 1;
          while (n < body.length && OCTAL_CHAR_RE.test(body[n])) n += 1;
          pos = n;
        }
        continue; // keep scanning
      }

      // Required arg: attached rest of token (e.g. -efix → code = fix)
      // or consumes the NEXT token entirely.
      if (grammar.requiredArg.has(ch)) {
        if (pos < body.length - 1) {
          // Attached argument: rest of token is consumed as arg.
          // Stop scanning THIS token only (like stringArg), let the
          // outer for loop continue with the next token.
          break;
        }
        // Bare flag: next token is the argument
        if (ti + 1 < tokens.length) ti += 1;
        break; // stop scanning this token
      }

      // Non-alphanumeric character: end of switch cluster
      if (!/^[a-zA-Z0-9]$/.test(ch)) break;

      pos += 1;
    }
    // Loop finished without i → continue with next token
  }
  return false;
}

/** Extract basename: strip quotes, split on / or \, take last segment. */
function pathBasename(value: string): string {
  return (
    value
      .replace(/^["']+|["']+$/g, '')
      .split(/[\\/]/)
      .at(-1) ?? ''
  );
}

/* ------------------------------------------------------------------ */
/*  Public API                                                         */
/* ------------------------------------------------------------------ */

// Shared reason for all lockfile shell-mutation blocks.
const LOCKFILE_MUTATION_REASON =
  'hand-editing a lockfile from the shell is blocked — lockfiles are generated, run `pnpm install`';

/**
 * Heuristic shell mutation guard — NOT a security boundary.  Expected bypasses:
 * `node -e fs.writeFileSync`, wrappers, variable expansion, command subst.
 * The actual safety boundary is the pre-commit chain + CI `pnpm install
 * --frozen-lockfile`.  Returns the block reason on mutation, or undefined.
 *
 * Bash §3.6 fd-dup/both-streams, GNU sed -Ei/-iE/-fix, perlrun -spi.orig.
 */
export function findLockfileMutation(segment: string): string | undefined {
  const tokens = tokenize(segment);
  const binary = tokens[0]?.replace(/^["']+|["']+$/g, '').toLowerCase() ?? '';

  // Scan every token for redirect operators
  for (let i = 0; i < tokens.length; i += 1) {
    const redirects = scanRedirect(tokens[i], tokens, i);
    if (redirects !== undefined) {
      for (const redirect of redirects) {
        if (LOCKFILE_BASENAME.test(pathBasename(redirect.path))) {
          return LOCKFILE_MUTATION_REASON;
        }
      }
    }
  }

  // Positionals (arguments not starting with -)
  const positionals = tokens.slice(1).filter((t) => !t.startsWith('-'));
  const isLockfile = (t: string): boolean => LOCKFILE_BASENAME.test(pathBasename(t));

  // Dispatch by binary
  switch (binary) {
    case 'tee':
      if (positionals.some(isLockfile)) {
        return LOCKFILE_MUTATION_REASON;
      }
      break;

    case 'sed':
    case 'perl':
      if (
        hasInPlaceSwitch(tokens, binary === 'sed' ? SED_GRAMMAR : PERL_GRAMMAR) &&
        positionals.some(isLockfile)
      ) {
        return LOCKFILE_MUTATION_REASON;
      }
      break;

    case 'cp':
    case 'mv': {
      const last = positionals.at(-1);
      if (last !== undefined && isLockfile(last)) {
        return LOCKFILE_MUTATION_REASON;
      }
      break;
    }
  }

  return undefined;
}
