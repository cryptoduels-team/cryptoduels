import { describe, it, expect } from 'vitest';
import { codeHygieneHook } from '../hooks/code-hygiene';
import type { HookInput } from '../types';

// Helper to create content of specific line count
function lines(n: number): string {
  return Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n');
}

describe('code-hygiene', () => {
  // ── Happy paths ──────────────────────────────────────────

  it('allows clean code', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'const greeting = "hello";\nexport function hello() { return greeting; }',
      filePath: 'src/app.ts',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles empty content gracefully', async () => {
    const input: HookInput = { tool: 'write' };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows console.error and console.warn', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'console.error("something went wrong");\nconsole.warn("deprecated");',
      filePath: 'src/app.ts',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows TODO with issue reference', async () => {
    const input: HookInput = {
      tool: 'write',
      content: '// TODO(#123): implement pagination',
      filePath: 'src/app.ts',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows files over 400 lines if test file', async () => {
    const input: HookInput = {
      tool: 'write',
      content: lines(450),
      filePath: 'src/app.test.ts',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Warn: console.log ────────────────────────────────────

  it('warns on console.log', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'console.log("debug info");',
      filePath: 'src/app.ts',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/console\.log/i);
  });

  it('warns on debugger statement', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'function test() { debugger; return 42; }',
      filePath: 'src/app.ts',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/debugger/i);
  });

  it('warns on TODO without issue reference', async () => {
    const input: HookInput = {
      tool: 'write',
      content: '// TODO: fix this later',
      filePath: 'src/app.ts',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/TODO|FIXME/i);
  });

  it('warns on forwardRef usage', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'import { forwardRef } from "react";',
      filePath: 'src/components/Input.tsx',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/forwardRef/i);
  });

  // ── Warn: file size (post-edit never blocks; the hard gate is pre-push F3-G7) ──

  it('warns on files over 400 lines', async () => {
    const input: HookInput = {
      tool: 'write',
      content: lines(401),
      filePath: 'src/app.ts',
    };
    const result = await codeHygieneHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/400|lines|size/i);
  });
});