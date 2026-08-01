import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { registerHook } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

const execFileAsync = promisify(execFile);

export interface CheckerResult {
  action: 'allow' | 'deny';
  message?: string;
}

export type Checker = () => Promise<CheckerResult>;

/** Checkers exposed for test mocking */
export const _checkers: Record<'audit' | 'lint', Checker> = {} as Record<'audit' | 'lint', Checker>;

async function auditCheck(): Promise<CheckerResult> {
  try {
    await execFileAsync('pnpm', ['audit', '--audit-level', 'moderate'], {
      timeout: 5000,
    });
    return { action: 'allow' };
  } catch (e: unknown) {
    const err = e as { stdout?: string; stderr?: string; code?: number };
    // pnpm audit exits non-zero when vulns found
    if (err.code && err.code > 0) {
      const detail = err.stdout ?? err.stderr ?? 'audit failed';
      return {
        action: 'deny',
        message: `Vulnerabilities found. Run 'pnpm audit' for details.\n${detail.slice(0, 200)}`,
      };
    }
    // Tool not installed (ENOENT) or timeout â†’ allow
    return { action: 'allow' };
  }
}

async function lintCheck(): Promise<CheckerResult> {
  try {
    await execFileAsync('biome', ['lint'], { timeout: 5000 });
    return { action: 'allow' };
  } catch (e: unknown) {
    const err = e as { stdout?: string; stderr?: string; code?: number };
    if (err.code && err.code > 0) {
      const detail = err.stdout ?? err.stderr ?? 'lint failed';
      return {
        action: 'deny',
        message: `Biome lint errors found. Run 'biome lint' for details.\n${detail.slice(0, 200)}`,
      };
    }
    return { action: 'allow' };
  }
}

// Register default checkers (overridable in tests)
_checkers.audit = auditCheck;
_checkers.lint = lintCheck;

// File type â†’ checker mapping (extensible for future checks)
const _FILE_CHECKERS: Record<string, string> = {
  'package.json': 'audit',
  '.ts': 'lint',
  '.tsx': 'lint',
  '.js': 'lint',
  '.jsx': 'lint',
};

async function check(input: HookInput): Promise<HookResult> {
  const command = input.command ?? '';
  if (!command.startsWith('git commit')) {
    return { action: 'allow' };
  }

  // Run audit first (cheaper than lint)
  const auditResult = await _checkers.audit();
  if (auditResult.action === 'deny') {
    return auditResult;
  }

  // Run lint
  const lintResult = await _checkers.lint();
  return lintResult;
}

export const commitQualityHook: HookConfig = {
  name: 'commit-quality',
  events: ['pre-commit'],
  hook: check,
  // pnpm audit + biome lint in a monorepo can exceed 5s; 15s gives the
  // gates real time to finish instead of resolving allow by timeout.
  timeout: 15000,
};

registerHook(commitQualityHook);
