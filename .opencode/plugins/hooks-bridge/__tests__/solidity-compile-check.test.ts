import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HookInput } from '../types';

// Shared callback reference — set per-test via beforeEach.
// Semantics: a function that receives the real promisified callback and
// invokes it (or not), simulating execFile's callback behavior.
let _compileCb: ((cb: (err: Error | null) => void) => void) | null = null;

// Create the mocked execFile that uses the shared callback
const mockedExecFile = (
  _cmd: string,
  _args: string[],
  _opts: unknown,
  cb: (err: Error | null) => void,
) => {
  _compileCb?.(cb);
};

vi.mock('node:child_process', () => ({
  execFile: mockedExecFile,
}));

// Import after mocks — must be top-level await
const { solidityCompileCheckHook } = await import('../hooks/solidity-compile-check');

describe('solidity-compile-check', () => {
  beforeEach(() => {
    _compileCb = null;
  });

  // ── .sol files trigger compile check ─────────────────────

  it('allows .sol edit when hardhat compile succeeds', async () => {
    _compileCb = (cb: (err: Error | null) => void) => cb(null);

    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/Vault.sol',
      content: 'pragma solidity ^0.8.28;',
    };
    const result = await solidityCompileCheckHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('warns on .sol edit when hardhat compile fails', async () => {
    _compileCb = (cb: (err: Error | null) => void) =>
      cb(new Error('CompilationError: Expected ";" but got "{"'));

    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/Broken.sol',
      content: 'pragma solidity ^0.8.28; this is invalid',
    };
    const result = await solidityCompileCheckHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/compilation|hardhat/i);
  });

  // ── Non-.sol files skip compile ──────────────────────────

  it('allows non-.sol files without running compile', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'src/App.tsx',
      content: 'export default function App() {}',
    };
    const result = await solidityCompileCheckHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows .ts files silently', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'src/utils.ts',
      content: 'export const x = 1;',
    };
    const result = await solidityCompileCheckHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Fail-safe behavior ──────────────────────────────────

  it('allows when hardhat is not installed (fail-safe)', async () => {
    const err = new Error('spawn hardhat ENOENT');
    (err as NodeJS.ErrnoException).code = 'ENOENT';
    _compileCb = (cb: (err: Error | null) => void) => cb(err);

    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/Uninstall.sol',
      content: 'pragma solidity ^0.8.28;',
    };
    const result = await solidityCompileCheckHook.hook(input);
    expect(result?.action).toBe('warn');
  });

  it('allows when compilation times out (fail-safe)', async () => {
    const err = new Error('spawn hardhat ETIMEDOUT');
    (err as NodeJS.ErrnoException).code = 'ETIMEDOUT';
    _compileCb = (cb: (err: Error | null) => void) => cb(err);

    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/Slow.sol',
      content: 'pragma solidity ^0.8.28;',
    };
    const result = await solidityCompileCheckHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  // ── Edge cases ──────────────────────────────────────────

  it('allows empty filePath', async () => {
    const input: HookInput = { tool: 'edit' };
    const result = await solidityCompileCheckHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows undefined filePath', async () => {
    const input: HookInput = { tool: 'edit', filePath: undefined };
    const result = await solidityCompileCheckHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Event config ────────────────────────────────────────

  it('registers as post-edit hook', () => {
    expect(solidityCompileCheckHook.events).toContain('post-edit');
  });

  it('has 15s timeout', () => {
    expect(solidityCompileCheckHook.timeout).toBe(15_000);
  });
});
