import { registerHook } from '../lib/registry';
import { matchString, type Rule } from '../lib/patterns';
import type { HookConfig, HookInput, HookResult } from '../types';

// Conventional commit types per spec
const CONVENTIONAL_TYPES =
  'feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert';

// Rules that always deny on match (no special override needed)
const GIT_DENY_RULES: Rule[] = [
  // Push to main/master.
  // Anchored to the start and bounded by command separators so chained
  // commands like `git push ...; gh pr create --base main` are NOT blocked.
  // Lookbehind/lookahead make main/master a complete ref segment, so
  // feature/main, main-branch, main2, dev/main are all allowed.
  {
    pattern: /^git\s+push\b[^;&|]*(?<![\w/])(?:main|master)(?![\w-])/,
    action: 'deny',
    message:
      'Push to protected branch (main/master) detected. Use a feature branch and PR instead.',
  },

  // npm/yarn instead of pnpm
  {
    pattern: /^(?:npm|yarn)\s/,
    action: 'deny',
    message:
      'npm/yarn detected. This project uses pnpm — use `pnpm` instead.',
  },
];

// Conventional commit message format: type(scope)!?: description
const COMMIT_MSG_RE = new RegExp(
  `^(?:${CONVENTIONAL_TYPES})(?:\\(\\w+\\))?!?:\\s.+`,
);

function extractCommitMsg(command: string): string | null {
  const match = command.match(
    /^git\s+commit\b.*-m\s+["']([^"']+)["']/,
  );
  return match?.[1] ?? null;
}

function check(input: HookInput): HookResult {
  const command = input.command ?? '';
  if (!command) return { action: 'allow' };

  // Check hard deny rules (push to main, npm/yarn)
  const denyResult = matchString(command, GIT_DENY_RULES);
  if (denyResult) return denyResult;

  // Check commit message format
  const msg = extractCommitMsg(command);
  if (msg !== null && !COMMIT_MSG_RE.test(msg)) {
    return {
      action: 'deny',
      message:
        'Non-conventional commit message. Use format: type(scope): description (e.g. feat(hooks): add guard)',
    };
  }

  return { action: 'allow' };
}

export const gitConventionsGuardHook: HookConfig = {
  name: 'git-conventions-guard',
  events: ['pre-bash', 'pre-commit', 'pre-npm'],
  hook: check,
};

registerHook(gitConventionsGuardHook);

// Export internals for testing
export const _denyRules = GIT_DENY_RULES;
export const _extractCommitMsg = extractCommitMsg;
export const _COMMIT_MSG_RE = COMMIT_MSG_RE;