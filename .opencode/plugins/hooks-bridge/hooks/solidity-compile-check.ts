import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { registerHook } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

const execFileAsync = promisify(execFile);
const COMPILE_TIMEOUT = 15_000;

async function check(input: HookInput): Promise<HookResult> {
  const filePath = input.filePath ?? '';
  if (!filePath) return { action: 'allow' };
  if (!filePath.toLowerCase().endsWith('.sol')) {
    return { action: 'allow' };
  }
  try {
    await execFileAsync('hardhat', ['compile'], { timeout: COMPILE_TIMEOUT });
  } catch {
    return { action: 'warn', message: 'Solidity compilation check failed or hardhat not available.' };
  }
  return { action: 'allow' };
}

export const solidityCompileCheckHook: HookConfig = {
  name: 'solidity-compile-check',
  events: ['post-edit'],
  hook: check,
  timeout: COMPILE_TIMEOUT,
};

registerHook(solidityCompileCheckHook);
