import { registerHook } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

/**
 * Pre-edit hook that denies writes to sensitive file paths.
 * Pattern-based deny-list matching on filePath only (not content).
 * Limited to pre-edit event — can block edits/writes.
 */

const DENY_PATTERNS: RegExp[] = [
  // 1. .env files (exact match + .local + .production + .staging + .*.local)
  /^\.env(\.(local|production|staging))?$/i,
  /^\.env\..+\.local$/i,

  // 2. Contract deployment solcInputs
  /contracts\/deployments\/[^/]+\/solcInputs\//,

  // 3. Private keys and keystores
  /private-key/i,
  /\/keystore\//,

  // 4. Claude/OpenCode local settings
  /\.(?:claude|opencode)\/settings\.local\.json$/,

  // 5. Build artifacts / generated dirs
  /^node_modules\//,
  /^\.next\//,
  /^dist\//,
  /contracts\/artifacts\//,
  /contracts\/cache\//,
];

function check(input: HookInput): HookResult {
  const filePath = input.filePath;
  if (!filePath) return { action: 'allow' };

  for (const pattern of DENY_PATTERNS) {
    if (pattern.test(filePath)) {
      return {
        action: 'deny',
        message: `Blocked: writing to ${filePath} is denied by file-guard policy.`,
      };
    }
  }

  return { action: 'allow' };
}

export const fileGuardHook: HookConfig = {
  name: 'file-guard',
  events: ['pre-edit'],
  hook: check,
  isSecurityGuard: true,
};

registerHook(fileGuardHook);
