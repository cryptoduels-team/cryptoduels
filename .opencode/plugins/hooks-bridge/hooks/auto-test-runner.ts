import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { registerHook } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

const execFileAsync = promisify(execFile);

// Test file name conventions
export const _TEST_CONVENTIONS = ['.test.ts', '.test.tsx', '.spec.ts'] as const;

// Files to skip entirely
export const _TEST_SKIP = /\.(test|spec)\.|\.d\.ts$/;

// Source file extensions that trigger test runs
export const _TS_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx'];

/** Derive candidate test file paths from a source file path */
function deriveTestPaths(sourcePath: string): string[] {
  const dir = path.dirname(sourcePath);
  const base = path.basename(sourcePath, path.extname(sourcePath));
  const candidates: string[] = [];

  // Same directory: foo.test.ts, foo.test.tsx, foo.spec.ts
  for (const ext of _TEST_CONVENTIONS) {
    candidates.push(path.join(dir, base + ext));
  }

  // __tests__/foo.test.ts, __tests__/foo.test.tsx, __tests__/foo.spec.ts
  for (const ext of _TEST_CONVENTIONS) {
    candidates.push(path.join(dir, '__tests__', base + ext));
  }

  return candidates;
}

/** Check if a test file exists for the given source */
function findTestFile(sourcePath: string): string | null {
  const candidates = deriveTestPaths(sourcePath);
  for (const testPath of candidates) {
    if (fs.existsSync(testPath)) {
      return testPath;
    }
  }
  return null;
}

export async function check(input: HookInput): Promise<HookResult> {
  const filePath = input.filePath ?? '';
  if (!filePath) return { action: 'allow' };

  // Skip test files themselves
  if (_TEST_SKIP.test(filePath)) return { action: 'allow' };

  // Only run on TS/JS source files
  const isTS = _TS_EXTENSIONS.some((ext) => filePath.toLowerCase().endsWith(ext));
  if (!isTS) return { action: 'allow' };

  // Find existing test file
  const testPath = findTestFile(filePath);
  if (!testPath) return { action: 'allow' };

  // Run vitest — fail-safe: errors are caught and ignored
  try {
    await execFileAsync('npx', ['vitest', 'run', testPath, '--reporter=verbose'], {
      timeout: 10000,
    });
  } catch {
    // vitest not installed, test failed, timeout, etc. — never block
  }

  return { action: 'allow' };
}

export const autoTestRunnerHook: HookConfig = {
  name: 'auto-test-runner',
  events: ['post-edit'],
  hook: check,
  timeout: 10000,
};

registerHook(autoTestRunnerHook);
