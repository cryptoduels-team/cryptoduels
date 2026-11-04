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
 * 15 retired hooks is recorded in docs/HOOKS-INVENTORY.md. The ECC-adapted
 * rules (config-guard, no-verify-guard, evidence-gate) live in
 * `ecc-adapted-rules.ts` — pattern port only, zero ECC code (ADR-0020).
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

import {
  findBlockedConfigPath,
  findGitHookBypass,
  findUngatedDestructive,
} from './ecc-adapted-rules.ts';
import { findLockfileMutation, isGeneratedLockfilePath } from './lockfile-rules.ts';
import { findRecursiveGrep, searchesWithTgrep, tgrepFreshnessWarning } from './search-rules.ts';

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
  if (isGeneratedLockfilePath(filePath)) {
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

/** Split a compound command so `cd repo && git push origin main` is caught.
 * The regex splits on newline, `&&`, `||`, `;`, and single-`|`.
 * The single-`|` alternative carries a negative lookbehind `(?<!>)` so the
 * clobber operators `>|` and `>>|` (and `n>|`) are never split away from
 * their target — `cmd >| pnpm-lock.yaml` stays one segment and is detected.
 * Note: spaced `> |` needs no special handling; bash rejects it as a
 * syntax error so no valid command depends on keeping it whole. */
function commandSegments(command: string): string[] {
  return command
    .split(/\r?\n|&&|\|\||;|(?<!>)\|/)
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

/**
 * Detects shell-side lockfile mutation: redirection into it, an in-place
 * editor (`sed -i`, `perl -pi`), `tee`, or a `cp`/`mv` whose destination is
 * the lockfile. Readers (`git diff`, `grep`, `pnpm install`) stay untouched.
 * Grammar-precise per Bash Manual §3.6, GNU sed 4.10 §2.2, perlrun (Perl 5.44).
 * Heuristic by design: an arbitrary `node -e fs.writeFileSync` is not parsed.
 */
function inspectSegment(segment: string): string | undefined {
  const tokens = segment.split(/\s+/);
  const binary = tokens[0];
  const hookBypass = findGitHookBypass(segment);
  if (hookBypass !== undefined) return hookBypass;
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
    const secretRead = findSecretPathRead(segment);
    if (secretRead !== undefined) return secretRead;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/*  secret-path reads — `cat .env` must not bypass the read deny-list  */
/* ------------------------------------------------------------------ */

/** Binaries that print or copy a file's contents. `ls`/`stat` are absent on
 * purpose: they reveal existence, not material. */
const SECRET_READERS: ReadonlySet<string> = new Set([
  'cat',
  'head',
  'tail',
  'less',
  'more',
  'grep',
  'egrep',
  'awk',
  'sed',
  'base64',
  'xxd',
  'od',
  'strings',
  'hexdump',
  'cp',
  'scp',
  'rsync',
  'tar',
  'zip',
  'source',
  '.',
]);

/** Committed on purpose (env-sync CI keeps them current). */
const SECRET_TEMPLATE = /^\.env\.(?:example|sample|template)$/i;

/** True when the token names a file whose contents are secret material. */
function isSecretPath(token: string): boolean {
  const normalized = token.replace(/\\/g, '/').replace(/^["']|["']$/g, '');
  if (normalized.length === 0 || normalized.startsWith('-')) return false;
  const segments = normalized.split('/');
  const basename = segments.at(-1) ?? '';
  if (/^\.env(?:\..+)?$/i.test(basename)) return !SECRET_TEMPLATE.test(basename);
  if (segments.includes('.ssh')) return true;
  if (segments.includes('secrets')) return true;
  if (normalized.endsWith('.aws/credentials')) return true;
  return /\.(?:pem|key)$/i.test(basename);
}

/**
 * Detects a bash command that prints a secret file. Layer 2's deny-list only
 * covers the `read` tool, so `cat .env` reached the same bytes unguarded.
 * Deliberately narrow: the token must BE a path (not a pattern or prose), and
 * the binary must be a reader, so `rg "cat .env" docs/` stays allowed.
 */
export function findSecretPathRead(segment: string): string | undefined {
  const tokens = segment.split(/\s+/).filter((token) => token.length > 0);
  if (tokens.length === 0) return undefined;
  const binary = tokens[0].replace(/\\/g, '/').split('/').at(-1) ?? tokens[0];
  if (!SECRET_READERS.has(binary)) return undefined;

  // `cp`/`mv` copy FROM the first path TO the rest, so only the source can leak.
  // Without this, `cp .env.example .env` — ordinary setup — looked like a read.
  const operands = tokens.slice(1);
  const candidates =
    binary === 'cp' || binary === 'mv' || binary === 'scp' || binary === 'rsync'
      ? operands.filter((token) => !token.startsWith('-')).slice(0, 1)
      : operands;

  let previous = '';
  for (const token of candidates) {
    // A token after a redirect is a destination, not a source.
    const isRedirectTarget = previous === '>' || previous === '>>' || token.startsWith('>');
    if (!isRedirectTarget && isSecretPath(token)) {
      return `reading a secret file through bash is blocked (${token}) — use an environment variable`;
    }
    previous = token;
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
  const blockedConfig = findBlockedConfigPath(filePath);
  if (blockedConfig !== undefined) {
    return { block: true, reason: `hooks-guard: editing ${filePath} is denied (${blockedConfig})` };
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
  // Session-scoped evidence for the destructive-bash gate (ecc-adapted-rules):
  // paths the session read before attempting a destructive command. Capped to
  // keep memory bounded; a read older than the cap simply stops counting.
  const sessionReads: string[] = [];
  const MAX_SESSION_READS = 100;

  pi.on('tool_call', (event, ctx) => {
    const readPath = stringField(event.input, 'path');
    if (
      readPath.length > 0 &&
      (event.toolName === 'read' || event.toolName === 'grep' || event.toolName === 'glob')
    ) {
      sessionReads.push(readPath);
      if (sessionReads.length > MAX_SESSION_READS) sessionReads.shift();
    }

    if (event.toolName === 'bash') {
      try {
        const command = stringField(event.input, 'command');
        const blocked = findBlockedCommand(command);
        if (blocked !== undefined) {
          return { block: true, reason: `hooks-guard: ${blocked}` };
        }
        const ungated = findUngatedDestructive(command, sessionReads);
        if (ungated !== undefined) return { block: true, reason: `hooks-guard: ${ungated}` };
        const recursiveGrep = findRecursiveGrep(command);
        if (recursiveGrep !== undefined) {
          return { block: true, reason: `hooks-guard: ${recursiveGrep}` };
        }
        if (searchesWithTgrep(command)) {
          const stale = tgrepFreshnessWarning();
          if (stale !== undefined) ctx.ui?.notify(stale, 'warning');
        }
        return undefined;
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
