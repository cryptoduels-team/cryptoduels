import type { HookInput, HookAction, HookResult } from '../types';

export interface Rule {
  pattern: RegExp;
  action: HookAction;
  message: string;
  fileFilter?: (path: string) => boolean;
}

/**
 * Check if a file path matches the given extension.
 */
export function isFileType(path: string | undefined, ext: string): boolean {
  if (!path) return false;
  return path.toLowerCase().endsWith(ext.toLowerCase());
}

/**
 * Extract staged file paths from a git commit command.
 * Handles: `git commit -m "msg"`, `git commit`, `git commit --amend`
 */
export function extractStagedFiles(command: string | undefined): string[] {
  if (!command) return [];
  // Not a git commit → no staged files to extract
  if (!command.startsWith('git commit')) return [];
  // We can't easily extract staged files without running `git diff --cached`,
  // but we can detect the intent from the command
  return command.includes('--amend') ? ['--amend'] : [];
}

/**
 * Test content or command against a list of rules.
 * Returns first matching rule's result, or undefined if no match.
 */
export function matchRules(
  input: HookInput,
  rules: Rule[],
): HookResult | undefined {
  const target = input.content ?? input.command ?? '';
  for (const rule of rules) {
    if (rule.fileFilter && !rule.fileFilter(input.filePath ?? '')) {
      continue;
    }
    if (rule.pattern.test(target)) {
      return { action: rule.action, message: rule.message };
    }
  }
  return undefined;
}

/**
 * Test a simple string (content or command) against rules.
 * Useful when you already extracted the string to check.
 */
export function matchString(
  content: string,
  rules: Rule[],
  filePath?: string,
): HookResult | undefined {
  for (const rule of rules) {
    if (rule.fileFilter && !rule.fileFilter(filePath ?? '')) {
      continue;
    }
    if (rule.pattern.test(content)) {
      return { action: rule.action, message: rule.message };
    }
  }
  return undefined;
}