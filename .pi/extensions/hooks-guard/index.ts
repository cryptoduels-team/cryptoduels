/**
 * hooks-guard.ts — project-level Pi enforcement hooks for CryptoDuels.
 *
 * A hook is an automation wired into the execution of a step: it blocks a push
 * to a protected branch, a secret-bearing write, or a destructive path. It is
 * not knowledge — knowledge lives in skills. Anything here must block or warn
 * at runtime, without the model deciding whether to comply.
 *
 * Scope: project-local (.pi/extensions/) so it travels with the repository and
 * its rules stay reviewable in the same diff as the code they protect.
 *
 * Ported from the retired OpenCode plugin `.opencode/plugins/hooks-bridge/`
 * (backup: Desktop/opencode-backup-20260909). The per-guard disposition of all
 * 15 retired hooks is recorded in docs/HOOKS-INVENTORY.md.
 *
 * Layering: the global extension permission-guard.ts still owns the OpenCode
 * permission table (bash ask-list, read deny-list). This guard deliberately
 * does not duplicate those rules; it adds the edit/write and git-convention
 * enforcement that only existed in the retired plugin.
 */

/* ------------------------------------------------------------------ */
/*  Extension API (structural — no package-specific import)            */
/* ------------------------------------------------------------------ */

export interface ToolCallEvent {
  toolName: string;
  input: Record<string, unknown>;
}

export interface ExtensionUi {
  notify(message: string, level?: 'info' | 'warning' | 'error'): void;
}

export interface ExtensionContext {
  hasUI?: boolean;
  ui?: ExtensionUi;
}

export type ToolCallResult = { block: true; reason: string } | undefined;

export type ToolCallHandler = (
  event: ToolCallEvent,
  ctx: ExtensionContext,
) => Promise<ToolCallResult> | ToolCallResult;

export interface PiExtensionApi {
  on(eventName: 'tool_call', handler: ToolCallHandler): void;
}

/* ------------------------------------------------------------------ */
/*  secrets-guard — content written through write/edit                 */
/* ------------------------------------------------------------------ */

interface ContentRule {
  pattern: RegExp;
  label: string;
}

const EXEMPT_CONTENT_EXT = /\.(?:md|mdx)$/i;

/**
 * Ordered specific-before-generic: the first match wins, so a provider-specific
 * key is reported by name rather than as a generic `sk-` key.
 */
const SECRET_RULES: readonly ContentRule[] = [
  {
    pattern:
      /\b(?:(?:private|secret|signer|operator|wallet|deployer)_?key|key|mnemonic|pk)\b\s*[:=]\s*["']0x[0-9a-fA-F]{64}["']/i,
    label: 'private key material assigned to a key-like identifier',
  },
  { pattern: /(?<![A-Z0-9])AKIA[0-9A-Z]{16}(?![A-Z0-9])/, label: 'AWS access key' },
  { pattern: /ghp_[0-9a-zA-Z]{36}/, label: 'GitHub personal access token' },
  { pattern: /github_pat_[A-Za-z0-9_]{16,}/, label: 'GitHub fine-grained token' },
  { pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/, label: 'Anthropic API key' },
  { pattern: /\bsk-[A-Za-z0-9]{20,}/, label: 'sk- prefixed provider API key' },
  { pattern: /AIza[0-9A-Za-z_-]{35}/, label: 'Google API key' },
  { pattern: /SG\.[A-Za-z0-9_-]{16,64}\.[A-Za-z0-9_-]{16,64}/, label: 'SendGrid API key' },
  { pattern: /xox[baprs]-[A-Za-z0-9-]{10,}/, label: 'Slack token' },
  {
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,
    label: 'PEM private key block',
  },
  {
    pattern: /eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/,
    label: 'hardcoded JWT',
  },
  {
    pattern: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^/\s:@]+:[^/\s@]+@/,
    label: 'connection string with embedded credentials',
  },
  { pattern: /hooks\.slack\.com\/services\//, label: 'Slack webhook URL' },
  { pattern: /discord\.com\/api\/webhooks\/\d+\//, label: 'Discord webhook URL' },
  { pattern: /(?:api_key|apiKey|apikey)\s*=\s*['"][^'"]+/i, label: 'hardcoded API key' },
  {
    pattern: /\b\w*(?:password|passwd|pwd|secret|credential)s?\w*\b\s*[:=]\s*["'][^"']{6,}["']/i,
    label: 'hardcoded password or credential',
  },
  {
    pattern: /eval\(\s*(?:\w+\s*\+|['"][^'"]*['"]\s*\+|`[^`]*\$\{)/,
    label: 'eval() with dynamic content',
  },
  {
    pattern: /innerHTML\s*(?:=\s*[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)/,
    label: 'innerHTML with dynamic content',
  },
];

/**
 * Returns the matched secret label, or undefined when the content is clean.
 * Markdown is exempt: docs legitimately quote token formats and key examples.
 */
export function detectSecret(content: string, filePath?: string): string | undefined {
  if (content.length === 0) return undefined;
  if (filePath !== undefined && EXEMPT_CONTENT_EXT.test(filePath)) return undefined;
  for (const rule of SECRET_RULES) {
    if (rule.pattern.test(content)) return rule.label;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/*  file-guard — paths that must never be written                      */
/* ------------------------------------------------------------------ */

const ENV_BASENAME = /^(?:\.env(?:\..+)?|.+\.env)$/i;
/** Documented templates are committed on purpose (env-sync CI keeps them current). */
const ENV_TEMPLATE_BASENAME = /^\.env\.(?:example|sample|template)$/i;

/**
 * Lockfiles are generated artifacts: their only legitimate writer is the
 * package manager itself (`pnpm install`), never a hand edit. Basename match
 * at any depth, so nested lockfiles (.deepsec/pnpm-lock.yaml) are covered too.
 */
const LOCKFILE_BASENAME =
  /^(?:pnpm-lock\.ya?ml|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?)$/i;

/** Normalize any path shape (absolute Windows included) to `/`-joined segments. */
function pathSegments(filePath: string): string[] {
  return filePath
    .replace(/\\/g, '/')
    .toLowerCase()
    .split('/')
    .filter((part) => part.length > 0);
}

/**
 * Returns the violated policy, or undefined when the path is writable.
 * Matching is segment/basename based on purpose: the retired plugin anchored
 * patterns to the start of a relative path, so absolute paths bypassed it.
 */
export function findBlockedWritePath(filePath: string): string | undefined {
  if (filePath.length === 0) return undefined;
  const segments = pathSegments(filePath);
  const basename = segments.at(-1) ?? '';
  const joined = segments.join('/');

  if (ENV_BASENAME.test(basename) && !ENV_TEMPLATE_BASENAME.test(basename)) {
    return 'environment files hold secrets (*.env, .env*)';
  }
  if (LOCKFILE_BASENAME.test(basename)) {
    return 'generated lockfile — edit package.json and run `pnpm install` instead';
  }
  if (segments.includes('node_modules')) return 'generated dependencies (node_modules)';
  if (segments.includes('.next')) return 'build output (.next)';
  if (segments.includes('dist')) return 'build output (dist)';
  // Prose about keys is documentation, not key material.
  const isProse = EXEMPT_CONTENT_EXT.test(basename);
  if (segments.includes('keystore') || (!isProse && joined.includes('private-key'))) {
    return 'keys and keystores';
  }
  if (/contracts\/deployments\/[^/]+\/solcinputs\//.test(joined))
    return 'solcInputs deployment input';
  if (joined.includes('contracts/artifacts/')) return 'compiler artifacts';
  if (joined.includes('contracts/cache/')) return 'compiler cache';
  return undefined;
}

/* ------------------------------------------------------------------ */
/*  git-conventions-guard — commands that must not run                 */
/* ------------------------------------------------------------------ */

const PROTECTED_REFS: readonly string[] = ['main', 'master'];

/** Split a compound command so `cd repo && git push origin main` is caught. */
function commandSegments(command: string): string[] {
  return command
    .split(/\r?\n|&&|\|\||;|\|/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

/** True when the refspec pushes onto `main`/`master` itself. */
function targetsProtectedRef(arg: string): boolean {
  // `+ref` is the force-push shorthand: strip it before comparing.
  const refspec = arg.startsWith('+') ? arg.slice(1) : arg;
  const destination = refspec.includes(':') ? refspec.slice(refspec.lastIndexOf(':') + 1) : refspec;
  const ref = destination.replace(/^refs\/heads\//, '');
  return PROTECTED_REFS.includes(ref);
}

const LOCKFILE_SHELL_MUTATION =
  'hand-editing a lockfile from the shell is blocked — lockfiles are generated, run `pnpm install`';

/** Last path component of a shell token, with quoting stripped. */
function tokenBasename(token: string): string {
  const clean = token.replace(/^["']+|["']+$/g, '');
  return clean.split(/[\\/]/).at(-1) ?? '';
}

/** Flags that make sed/perl rewrite the file in place (`-i`, `-i.bak`, `-pi`, `--in-place`). */
function hasInPlaceFlag(tokens: readonly string[]): boolean {
  return tokens.some(
    (token) => /^--in-place(?:=|$)/.test(token) || /^-[a-z]*i[a-z.]*$/.test(token),
  );
}

/**
 * Detects shell-side lockfile mutation: redirection into it, an in-place
 * editor (`sed -i`, `perl -pi`), `tee`, or a `cp`/`mv` whose destination is
 * the lockfile. Readers (`git diff`, `grep`, `pnpm install`) stay untouched.
 * Heuristic by design: an arbitrary `node -e fs.writeFileSync` is not parsed.
 */
function findLockfileMutation(segment: string): string | undefined {
  const tokens = segment.split(/\s+/);
  const binary = tokenBasename(tokens[0] ?? '').toLowerCase();

  for (let i = 0; i < tokens.length; i += 1) {
    const redirect = /(\d*)>{1,2}(.*)$/.exec(tokens[i] ?? '');
    if (redirect === null) continue;
    const inlineTarget = (redirect[2] ?? '').replace(/^["']+|["']+$/g, '');
    const target = inlineTarget.length > 0 ? inlineTarget : (tokens[i + 1] ?? '');
    if (LOCKFILE_BASENAME.test(tokenBasename(target))) return LOCKFILE_SHELL_MUTATION;
  }

  const positionals = tokens.slice(1).filter((token) => !token.startsWith('-'));
  const isLockfile = (token: string | undefined): boolean =>
    token !== undefined && LOCKFILE_BASENAME.test(tokenBasename(token));

  if (binary === 'tee' && positionals.some(isLockfile)) return LOCKFILE_SHELL_MUTATION;
  if (binary === 'sed' || binary === 'perl') {
    if (hasInPlaceFlag(tokens) && positionals.some(isLockfile)) return LOCKFILE_SHELL_MUTATION;
  }
  if ((binary === 'cp' || binary === 'mv') && isLockfile(positionals.at(-1))) {
    return LOCKFILE_SHELL_MUTATION;
  }
  return undefined;
}

function inspectSegment(segment: string): string | undefined {
  const tokens = segment.split(/\s+/);
  const binary = tokens[0];
  const lockfileMutation = findLockfileMutation(segment);
  if (lockfileMutation !== undefined) return lockfileMutation;
  if (binary === 'npm' || binary === 'yarn') {
    return `${binary} is blocked in this repository — use pnpm instead`;
  }
  if (binary !== 'git' || tokens[1] !== 'push') return undefined;
  for (const arg of tokens.slice(2)) {
    if (arg.startsWith('-')) continue;
    if (targetsProtectedRef(arg)) {
      return `pushing to a protected branch (${arg}) is blocked — use a feature branch and a PR`;
    }
  }
  return undefined;
}

/** Returns the blocking reason, or undefined when the command may run. */
export function findBlockedCommand(command: string): string | undefined {
  for (const segment of commandSegments(command)) {
    const blocked = inspectSegment(segment);
    if (blocked !== undefined) return blocked;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/*  code-hygiene — advisory only, never blocks                         */
/* ------------------------------------------------------------------ */

const EXEMPT_FILE_EXT = /\.(?:md|mdx|test\.ts|spec\.ts|test\.tsx|spec\.tsx)$/i;
const CODE_FILE_EXT = /\.(?:ts|tsx|js|jsx|sol)$/i;
// AGENTS.md caps files at 400 lines; the hard block lives in the pre-push
// F3-G7 gate (scripts/check-file-size.mjs), which is differential so pre-existing
// violators stay silent. This guard only warns early, while the file is written.
const MAX_FILE_LINES = 400;

/** Collection warnings for the content being written (empty when clean). */
export function findHygieneWarnings(content: string, filePath: string): string[] {
  if (content.length === 0 || EXEMPT_FILE_EXT.test(filePath)) return [];
  const warnings: string[] = [];
  const lines = content.split('\n');

  if (CODE_FILE_EXT.test(filePath) && lines.length > MAX_FILE_LINES) {
    warnings.push(
      `file would reach ${lines.length} lines, above the ${MAX_FILE_LINES}-line convention — split the module`,
    );
  }
  if (/\bconsole\.log\s*\(/.test(content)) {
    warnings.push('console.log left in source — remove it or use structured logging');
  }
  if (/\bdebugger\s*;/.test(content)) warnings.push('debugger statement');
  if (/\.(?:tsx|ts)$/i.test(filePath) && /\bforwardRef\b/.test(content)) {
    warnings.push('forwardRef — React 19 passes ref as a regular prop');
  }
  for (const line of lines) {
    if (/\b(?:TODO|FIXME|XXX|HACK)\b/i.test(line) && !/[(#]\d+\)?/.test(line)) {
      warnings.push('TODO/FIXME without a tracking issue reference (TODO(#123): ...)');
      break;
    }
  }
  return warnings;
}

/* ------------------------------------------------------------------ */
/*  wiring                                                             */
/* ------------------------------------------------------------------ */

function stringField(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  return typeof value === 'string' ? value : '';
}

/** Text an edit/write would put on disk (edit carries its payload in edits[]). */
function writtenContent(input: Record<string, unknown>): string {
  const direct = stringField(input, 'content');
  const legacy = stringField(input, 'newText');
  const edits = Array.isArray(input.edits) ? input.edits : [];
  const blocks = edits
    .filter(
      (entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null,
    )
    .map((entry) => stringField(entry, 'newText'));
  return [direct, legacy, ...blocks].filter((part) => part.length > 0).join('\n');
}

function report(ctx: ExtensionContext, warnings: readonly string[]): void {
  if (warnings.length === 0) return;
  const message = `hooks-guard: ${warnings.join('; ')}`;
  if (ctx.hasUI !== false && ctx.ui !== undefined) {
    ctx.ui.notify(message, 'warning');
    return;
  }
  console.error(message);
}

function guardWrite(filePath: string, content: string): ToolCallResult | undefined {
  const blockedPath = findBlockedWritePath(filePath);
  if (blockedPath !== undefined) {
    return { block: true, reason: `hooks-guard: writing ${filePath} is denied (${blockedPath})` };
  }
  const secret = detectSecret(content, filePath);
  if (secret !== undefined) {
    return {
      block: true,
      reason: `hooks-guard: ${secret} detected in ${filePath} — move it to an environment variable`,
    };
  }
  return undefined;
}

export default function hooksGuard(pi: PiExtensionApi): void {
  pi.on('tool_call', (event, ctx) => {
    if (event.toolName === 'bash') {
      try {
        const blocked = findBlockedCommand(stringField(event.input, 'command'));
        return blocked === undefined
          ? undefined
          : { block: true, reason: `hooks-guard: ${blocked}` };
      } catch (error) {
        // Security guards fail closed: an unusable guard must not become a bypass.
        return { block: true, reason: `hooks-guard failed closed: ${String(error)}` };
      }
    }

    if (event.toolName === 'write' || event.toolName === 'edit') {
      const filePath = stringField(event.input, 'path');
      let content = '';
      let blocked: ToolCallResult;
      try {
        content = writtenContent(event.input);
        blocked = guardWrite(filePath, content);
      } catch (error) {
        return { block: true, reason: `hooks-guard failed closed: ${String(error)}` };
      }
      if (blocked !== undefined) return blocked;

      // Advisory only: a defect in the hygiene scan must never block a valid write.
      try {
        report(ctx, findHygieneWarnings(content, filePath));
      } catch (error) {
        console.error(`hooks-guard: hygiene scan failed: ${String(error)}`);
      }
      return undefined;
    }

    return undefined;
  });
}
