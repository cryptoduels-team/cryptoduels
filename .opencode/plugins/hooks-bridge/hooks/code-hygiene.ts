import { registerHook } from '../lib/registry';
import { matchString, type Rule } from '../lib/patterns';
import type { HookConfig, HookInput, HookResult } from '../types';

const EXEMPTED_EXT = /\.(?:md|test\.ts|spec\.ts|test\.tsx|spec\.tsx)$/i;

const WARN_RULES: Rule[] = [
  // 1. console.log (but not console.error/warn)
  {
    pattern: /\bconsole\.log\s*\(/,
    action: 'warn',
    message: 'console.log detected. Remove before committing or use console.error for structured logging.',
    fileFilter: (p) => !EXEMPTED_EXT.test(p),
  },

  // 2. debugger statement
  {
    pattern: /\bdebugger\s*;/,
    action: 'warn',
    message: 'debugger statement detected. Remove before committing.',
    fileFilter: (p) => !EXEMPTED_EXT.test(p),
  },

  // 3. forwardRef (React 19 — pass ref as prop)
  {
    pattern: /\bforwardRef\b/,
    action: 'warn',
    message: 'forwardRef detected. React 19 passes ref as a regular prop — use ref prop directly instead.',
    fileFilter: (p) =>
      !EXEMPTED_EXT.test(p) && /\.(tsx|ts)$/i.test(p),
  },
];

/** Check if any line has a TODO/FIXME without an issue reference. */
function hasStaleTodo(content: string): boolean {
  for (const line of content.split('\n')) {
    if (/\b(?:TODO|FIXME|XXX|HACK)\b/i.test(line)) {
      // If there's a #number or issue ref, it's tracked
      if (!/[(#]\d+\)?/.test(line)) return true;
    }
  }
  return false;
}

function check(input: HookInput): HookResult {
  const target = input.content ?? '';
  if (!target) return { action: 'allow' };

  const filePath = input.filePath ?? '';

  // Check file size — advisory only. Post-edit results cannot block
  // (the router discards nothing but cannot revert an applied edit); the
  // hard 400-line gate is the pre-push F3-G7 hook.
  if (
    !EXEMPTED_EXT.test(filePath) &&
    /\.(ts|tsx|js|jsx|sol)$/i.test(filePath)
  ) {
    const lineCount = target.split('\n').length;
    if (lineCount > 400) {
      return {
        action: 'warn',
        message: `File exceeds 400 lines (${lineCount}). Split into smaller modules per AGENTS.md convention.`,
      };
    }
  }

  // Check TODO/FIXME without issue reference
  if (!EXEMPTED_EXT.test(filePath) && hasStaleTodo(target)) {
    return {
      action: 'warn',
      message:
        'TODO/FIXME without issue reference. Add a tracking issue number: TODO(#123): description',
    };
  }

  // Check warn rules
  const warnResult = matchString(target, WARN_RULES, filePath);
  return warnResult ?? { action: 'allow' };
}

export const codeHygieneHook: HookConfig = {
  name: 'code-hygiene',
  // post-edit only: pre-commit receives bash input without file content,
  // so the deny checks (file size, console.log) cannot run there.
  events: ['post-edit'],
  hook: check,
};

registerHook(codeHygieneHook);

// Export internals for testing
export const _warnRules = WARN_RULES;
export const _EXEMPTED_EXT = EXEMPTED_EXT;