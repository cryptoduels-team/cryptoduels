/**
 * search-rules.ts — which text-search command a shell line is allowed to run.
 *
 * Measured on this tree (3 151 files, 2026-11-01, best of 3, warm cache):
 *   tgrep  27-36 ms   rg  38-42 ms   git grep  46-47 ms   grep -r  29 545 ms
 * Recursive GNU grep walks node_modules/.git/.tgrep/.next and is ~800x slower
 * than the alternatives, so it is the only form worth refusing; every other
 * tool stays allowed because each covers a case the others do not.
 *
 * Sources (all HTTP 200 when authored):
 *   GNU grep manual 3.11 (--recursive is a directory walk, not a stdin filter)
 *   https://www.gnu.org/software/grep/manual/grep.html
 *   Bash Reference Manual §3.2.3 (command lists: ; && || |)
 *   https://www.gnu.org/software/bash/manual/html_node/Lists.html
 *   microsoft/tgrep README (index lags without a running server)
 *   https://github.com/microsoft/tgrep
 *
 * Limitations (documented in docs/HOOKS-INVENTORY.md):
 *   Shell expansion is not resolved, so `$CMD -r` and `$(echo grep) -r` are invisible.
 *   Aliases and functions are not resolved; only the literal command word counts.
 *   A grep inside `bash -c "grep -r ..."` is seen as one argument to bash.
 */

import { execFileSync } from 'node:child_process';

const SEGMENT_SEPARATORS = new Set([';', '|', '&', '\n']);
const ENV_ASSIGNMENT_RE = /^[A-Za-z_][A-Za-z0-9_]*=/;
const RECURSIVE_LONG = '--recursive';

/* ------------------------------------------------------------------ */
/*  Tokenizing                                                         */
/* ------------------------------------------------------------------ */

interface Token {
  value: string;
  /** True when the token was fully inside quotes: words, never a command. */
  quoted: boolean;
}

/**
 * Splits a shell line into command segments, quoting-aware.
 *
 * Only what the guard needs is modelled: quote boundaries, whitespace, and the
 * list separators of Bash §3.2.3. Redirections and substitutions are left in
 * place — they cannot turn a non-grep into grep.
 */
function splitSegments(command: string): Token[][] {
  const segments: Token[][] = [];
  let tokens: Token[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let quotedChars = 0;

  const pushToken = (): void => {
    if (current === '') return;
    tokens.push({ value: current, quoted: quotedChars > 0 && quotedChars === current.length });
    current = '';
    quotedChars = 0;
  };
  const pushSegment = (): void => {
    pushToken();
    if (tokens.length > 0) segments.push(tokens);
    tokens = [];
  };

  for (const char of command) {
    if (quote !== null) {
      if (char === quote) {
        quote = null;
        continue;
      }
      current += char;
      quotedChars += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (SEGMENT_SEPARATORS.has(char)) {
      pushSegment();
      continue;
    }
    if (/\s/.test(char)) {
      pushToken();
      continue;
    }
    current += char;
  }
  pushSegment();
  return segments;
}

/** First token of a segment that can name an executable, skipping `FOO=bar` prefixes. */
function commandWord(tokens: Token[]): string | undefined {
  for (const token of tokens) {
    if (token.quoted) return undefined; // a quoted word is an argument, never the program
    if (ENV_ASSIGNMENT_RE.test(token.value)) continue;
    return token.value.replace(/^.*[\\/]/, '').toLowerCase();
  }
  return undefined;
}

function flagsOf(tokens: Token[]): string[] {
  return tokens.filter((t) => !t.quoted && t.value.startsWith('-')).map((t) => t.value);
}

function isRecursiveFlag(flag: string): boolean {
  if (flag === RECURSIVE_LONG) return true;
  // Short-flag cluster: -r, -R, -rn, -rE, -Rn ...
  return /^-[A-Za-z]*[rR][A-Za-z]*$/.test(flag);
}

/* ------------------------------------------------------------------ */
/*  recursive grep — the one form this guard refuses                    */
/* ------------------------------------------------------------------ */

/**
 * Returns a block reason when the line runs a recursive GNU grep, or undefined.
 *
 * Recursive grep is refused outright rather than by target: a targeted
 * `grep -r foo apps/` still walks the bulk of the tree, and tgrep, ripgrep and
 * `git grep` each answer the same question faster without a heuristic about
 * which directories are "small enough".
 */
export function findRecursiveGrep(command: string): string | undefined {
  if (command === '') return undefined;
  for (const tokens of splitSegments(command)) {
    if (commandWord(tokens) !== 'grep' && commandWord(tokens) !== 'grep.exe') continue;
    if (!flagsOf(tokens).some(isRecursiveFlag)) continue;
    return (
      'recursive grep is refused: it walks node_modules, .git and .next, and measured ' +
      '29.5 s on this tree against 35 ms for the alternatives. Use `tgrep <pattern> .` ' +
      '(indexed, preferred), `rg <pattern>` (hidden/ignored paths, or when no tgrep ' +
      'server is running), or `git grep <pattern>` (tracked files only). A non-recursive ' +
      'grep in a pipeline is still allowed.'
    );
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/*  tgrep — detect the invocations whose freshness must be checked      */
/* ------------------------------------------------------------------ */

/** Lifecycle subcommands act on the index, so freshness is their job, not a warning. */
const TGREP_LIFECYCLE = new Set(['serve', 'index', 'status', 'shared', 'count-files', 'help']);

/**
 * True when any segment runs a tgrep *search* — the case whose freshness is worth
 * checking. `tgrep serve .` and friends are excluded: warning "no server, run
 * tgrep serve ." while the operator is starting that very server is pure noise.
 */
export function searchesWithTgrep(command: string): boolean {
  if (command === '') return false;
  return splitSegments(command).some((tokens) => {
    const word = commandWord(tokens);
    if (word !== 'tgrep' && word !== 'tgrep.exe') return false;
    const subcommand = tokens.slice(1).find((t) => !t.quoted && !t.value.startsWith('-'));
    return subcommand === undefined || !TGREP_LIFECYCLE.has(subcommand.value.toLowerCase());
  });
}

/* ------------------------------------------------------------------ */
/*  tgrep freshness — the silent-stale-index failure mode               */
/* ------------------------------------------------------------------ */

const TGREP_STATUS_TTL_MS = 60_000;

/**
 * Verbatim from microsoft/tgrep's README: "Indexes can lag filesystem changes.
 * The server updates asynchronously; without a server, rerun `tgrep index .`
 * after changes." Measured here on 2026-11-01: with an index built and no
 * server watching, a token appended to a file was NOT found, and the search
 * reported success. A silent wrong answer is worse than a slow one, so the
 * invocation is warned about once a minute rather than blocked — `--no-index`
 * and `rg` are one keystroke away and the server is one command away.
 *
 * Advisory by design: a defect in this probe must never block a valid search.
 */
let tgrepProbe: { checkedAt: number; warning: string } = { checkedAt: 0, warning: '' };

function readTgrepStatus(): string | undefined {
  const attempts = [['tgrep.exe'], ['tgrep']] as const;
  for (const [binary, ...args] of attempts) {
    try {
      return execFileSync(binary, [...args, 'status', '.'], {
        encoding: 'utf8',
        timeout: 5_000,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      // try the next binary name; a missing tgrep is not this guard's problem
    }
  }
  return undefined;
}

/** Returns a warning when tgrep would answer from an index nothing is refreshing. */
export function tgrepFreshnessWarning(): string | undefined {
  const now = Date.now();
  if (now - tgrepProbe.checkedAt < TGREP_STATUS_TTL_MS) return tgrepProbe.warning || undefined;

  const status = readTgrepStatus();
  let warning = '';
  if (status !== undefined) {
    if (/Server:\s*not running/i.test(status)) {
      warning =
        'tgrep has an index but no server watching it: any file you created or edited may be missing from results, including a wrong "no matches". Run `tgrep serve .` (or `tgrep index .` for a one-shot refresh), or search with `rg` instead.';
    } else if (/No index found/i.test(status)) {
      warning =
        'tgrep has no index for this tree and is scanning every file, which is slow on large trees. Run `tgrep serve .` to build and watch one.';
    }
  }
  tgrepProbe = { checkedAt: now, warning };
  return warning || undefined;
}
