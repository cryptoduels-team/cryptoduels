import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { registerHook } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

const execFileAsync = promisify(execFile);

/** File extension → [command, ...args] */
export const _FILE_FORMATTERS: Record<string, string[]> = {
  '.ts': ['biome', 'check', '--write'],
  '.tsx': ['biome', 'check', '--write'],
  '.js': ['biome', 'check', '--write'],
  '.jsx': ['biome', 'check', '--write'],
  '.sol': ['solhint'],
};

/** Exported for testing — the promisified execFile */
export const _execFileAsync = execFileAsync;

async function check(input: HookInput): Promise<HookResult> {
  const filePath = input.filePath ?? '';
  if (!filePath) return { action: 'allow' };

  const ext = Object.keys(_FILE_FORMATTERS).find((e) =>
    filePath.toLowerCase().endsWith(e),
  );
  if (!ext) return { action: 'allow' };

  const [cmd, ...args] = _FILE_FORMATTERS[ext];
  try {
    await execFileAsync(cmd, [...args, filePath], { timeout: 3000 });
  } catch {
    // Tool not installed, timeout, or other error — never block
  }
  return { action: 'allow' };
}

export const formatOnSaveHook: HookConfig = {
  name: 'format-on-save',
  events: ['post-edit'],
  hook: check,
  timeout: 3000,
};

registerHook(formatOnSaveHook);