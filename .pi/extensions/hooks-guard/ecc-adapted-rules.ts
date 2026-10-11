/**
 * ecc-adapted-rules.ts — guard rules ported from ECC's Claude Code hooks.
 *
 * Three enforcement patterns from the ECC catalog (MIT, v2.2.3) reimplemented
 * against the CryptoDuels extension API with zero ECC code or dependencies
 * (ADR-0020: port the pattern, not the code):
 *
 *   1. config-guard   ← ECC scripts/hooks/config-protection.js
 *      Agents must not modify linter/formatter/commitlint configs to make
 *      checks pass instead of fixing the code they flag.
 *
 *   2. no-verify-guard ← ECC scripts/hooks/block-no-verify.js
 *      Git hooks (our layer 3) are enforcement; `--no-verify` and
 *      `core.hooksPath` overrides must not bypass them.
 *
 *   3. evidence-gate  ← minimal port of ECC scripts/hooks/gateguard-fact-force.js
 *      Destructive bash demands evidence that the session investigated the
 *      targets first. The full gateguard (1.960 lines, pip gateguard-ai
 *      dependency, session state dir) is deliberately not ported: the
 *      Edit/Write fact gates are covered at process level by ODD and the
 *      native RDD review; only the destructive-bash subset fits a hook.
 *
 * All rules are pure functions; session read tracking lives in index.ts.
 */

/* ------------------------------------------------------------------ */
/*  config-guard                                                       */
/* ------------------------------------------------------------------ */

/**
 * Active linter/formatter/commitlint config basenames. Anchored regex so
 * `my-eslint-config.ts` or `docs/eslint-guide.md` never matches.
 */
const BLOCKED_CONFIG_BASENAMES: readonly RegExp[] = [
  /^\.eslintrc(?:\.(?:js|cjs|mjs|json|ya?ml))?$/i,
  /^eslint\.config\.(?:js|mjs|cjs|ts|mts|cts)$/i,
  /^\.prettierrc(?:\.(?:js|cjs|mjs|json|toml|ya?ml))?$/i,
  /^prettier\.config\.(?:js|mjs|cjs|ts|mts|cts)$/i,
  /^\.stylelintrc(?:\.(?:js|cjs|mjs|json|ya?ml))?$/i,
  /^stylelint\.config\.(?:js|mjs|cjs|ts|mts|cts)$/i,
  /^commitlint\.config\.(?:js|mjs|cjs|ts|mts|cts)$/i,
  /^oxlint\.config\.(?:js|mjs|cjs|json)$/i,
];

/** Returns the violated policy, or undefined when the path is writable. */
export function findBlockedConfigPath(filePath: string): string | undefined {
  if (filePath.length === 0) return undefined;
  const basename = filePath.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? '';
  if (BLOCKED_CONFIG_BASENAMES.some((pattern) => pattern.test(basename))) {
    return 'lint/format config is protected — agents must fix the flagged code, not relax the check';
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/*  no-verify-guard                                                    */
/* ------------------------------------------------------------------ */

/**
 * Detects git commands that bypass the repository's git hooks: `--no-verify`
 * (commit/merge/push) and `core.hooksPath` overrides via `git -c` (both the
 * separated `git -c core.hooksPath=x` and attached `git -ccore.hooksPath=x`
 * forms). The caller segments compound commands before dispatching; a whole
 * line is still handled defensively because the scan is token-based.
 *
 * Returns the blocking reason, or undefined when the command may run.
 */
export function findGitHookBypass(segment: string): string | undefined {
  const tokens = segment.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === '--no-verify' || token.startsWith('--no-verify=')) {
      return 'git --no-verify bypasses the repository hooks — fix the failing hook instead';
    }
    if (/^-c(?:.*)?core\.hooksPath/i.test(token)) {
      return 'core.hooksPath override bypasses the repository hooks — run the hooks instead';
    }
    // Separated form: `-c core.hooksPath=...` — the value rides the next token.
    if (token === '-c' && /^core\.hooksPath/i.test(tokens[i + 1] ?? '')) {
      return 'core.hooksPath override bypasses the repository hooks — run the hooks instead';
    }
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/*  evidence-gate — destructive bash demands prior reads               */
/* ------------------------------------------------------------------ */

/** Directories that are generated output: deleting them loses nothing. */
const GENERATED_DIR_SEGMENTS: readonly string[] = [
  'node_modules',
  '.next',
  'dist',
  'coverage',
  'artifacts',
  'cache',
  '.turbo',
  '.gas-snapshot',
];

function pathSegments(path: string): string[] {
  return path
    .replace(/\\/g, '/')
    .toLowerCase()
    .split('/')
    .filter((part) => part.length > 0 && part !== '.');
}

/** True when the read covered the target. Either direction counts:
 *  - the read is the target or an ancestor directory of it, or
 *  - the target is inside what the read covered (a read of an absolute
 *    Windows path covers its repo-relative subtree).
 *  Implementation: the shorter segment run must appear contiguously inside
 *  the longer one. */
function readCoversTarget(read: string, target: string): boolean {
  const readSegs = pathSegments(read);
  const targetSegs = pathSegments(target);
  if (readSegs.length === 0 || targetSegs.length === 0) return false;
  const [shorter, longer] =
    readSegs.length <= targetSegs.length ? [readSegs, targetSegs] : [targetSegs, readSegs];
  outer: for (let start = 0; start <= longer.length - shorter.length; start++) {
    for (let i = 0; i < shorter.length; i++) {
      if (longer[start + i] !== shorter[i]) continue outer;
    }
    return true;
  }
  return false;
}

function isGeneratedTarget(target: string): boolean {
  const segs = pathSegments(target);
  return segs.some((seg) => GENERATED_DIR_SEGMENTS.includes(seg));
}

/** Strip flag-looking tokens; what remains are the operand paths. */
function operandTargets(tokens: readonly string[]): string[] {
  return tokens.filter((token) => !token.startsWith('-'));
}

function targetsCovered(targets: readonly string[], reads: readonly string[]): boolean {
  return targets.every((target) => reads.some((read) => readCoversTarget(read, target)));
}

/**
 * Detects destructive bash commands whose targets the session has not
 * investigated. Two classes:
 *
 *   - Targeted (`rm`, `git checkout -- <paths>`, `git restore <paths>`):
 *     every non-generated target must be covered by a prior read of the file
 *     or one of its ancestor directories.
 *   - Repo-wide (`git reset --hard`, `git clean -f…`, whole-tree discard):
 *     at least one prior read must exist, proving the session inspected
 *     repository state before discarding it.
 *
 * The caller tracks session reads (read tool paths) and passes them in; this
 * function stays pure. Returns the blocking reason, or undefined when the
 * command may run.
 */
export function findUngatedDestructive(
  command: string,
  reads: readonly string[],
): string | undefined {
  const evidence = `investigate first: read the affected paths in this session, then retry`;
  const anyRead = reads.length > 0;

  for (const segment of command.split(/\r?\n|&&|\|\||;|(?<!>)\|/)) {
    const tokens = segment.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const binary = tokens[0];
    const args = tokens.slice(1);

    if (binary === 'rm') {
      const targets = operandTargets(args);
      if (targets.length === 0) continue;
      const ungated = targets.filter((target) => !isGeneratedTarget(target));
      if (ungated.length > 0 && !targetsCovered(ungated, reads)) {
        return `rm destroys unread paths (${ungated.join(', ')}) — ${evidence}`;
      }
      continue;
    }

    if (binary === 'git') {
      const sub = args[0];
      if (sub === 'reset' && args.includes('--hard')) {
        if (!anyRead) return `git reset --hard discards working tree state — ${evidence}`;
        continue;
      }
      if (sub === 'clean' && args.some((flag) => /^-\w*f/.test(flag))) {
        if (!anyRead) return `git clean -f deletes untracked files — ${evidence}`;
        continue;
      }
      if (sub === 'checkout' || sub === 'restore') {
        const rest = args.slice(1);
        if (sub === 'checkout' && !rest.includes('--')) continue; // branch switch form
        const operands = operandTargets(rest);
        if (operands.length === 0) continue;
        // `-- .`, `.` or `:/` discard the whole tree: repo-wide class.
        const wholeTree = operands.some((op) => op === '.' || op === ':/' || op === '*');
        if (wholeTree) {
          if (!anyRead) return `git ${sub} discards working tree changes — ${evidence}`;
          continue;
        }
        const separatorIndex = rest.indexOf('--');
        const targets = separatorIndex === -1 ? operands : rest.slice(separatorIndex + 1);
        if (!targetsCovered(targets, reads)) {
          return `git ${sub} discards unread changes (${targets.join(', ')}) — ${evidence}`;
        }
      }
    }
  }
  return undefined;
}
