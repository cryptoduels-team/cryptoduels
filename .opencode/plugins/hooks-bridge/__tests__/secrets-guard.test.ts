import { describe, it, expect } from 'vitest';
import { secretsGuardHook } from '../hooks/secrets-guard';
import type { HookInput } from '../types';

describe('secrets-guard', () => {
  it('denies private key (0x + 64 hex chars)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const key = "0x4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c08";',
      filePath: 'src/config.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/private|secret/i);
  });

  it('denies AWS API key (AKIA...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const awsKey = "AKIAIOSFODNN7EXAMPLE";',
      filePath: 'src/aws.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/api key/i);
  });

  it('denies GitHub token (ghp_...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const token = "ghp_123456789012345678901234567890123456";',
      filePath: 'src/github.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/token|api key/i);
  });

  it('denies eval() with string concatenation', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'eval("alert(" + userInput + ")");',
      filePath: 'src/app.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/eval/i);
  });

  it('denies eval() with template literal', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'eval(`alert(${userInput})`);',
      filePath: 'src/app.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/eval/i);
  });

  it('denies innerHTML with variable assignment', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = userContent;',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML/i);
  });

  it('allows innerHTML with static string literal', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = "<p>Hello</p>";',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  it('allows eval() with static string only', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'eval("2 + 2");',
      filePath: 'src/app.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  it('allows clean code without secrets', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const greeting = "hello world";\nexport function hello() { return greeting; }',
      filePath: 'src/app.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles empty content gracefully', async () => {
    const input: HookInput = { tool: 'edit' };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });
});