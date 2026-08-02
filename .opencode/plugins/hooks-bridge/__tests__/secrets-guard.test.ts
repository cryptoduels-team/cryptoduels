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

  // ── Regression (review/hooks-enterprise-2026-08-01 R1): ──
  // A bare /0x[0-9a-fA-F]{64}/ deny pattern matches legitimate 32-byte
  // hashes (keccak256 digests, bytes32 literals, CREATE3 salts, merkle
  // roots) that are common in Solidity contracts and deploy scripts.
  // Distinguish a private key by context: an assignment/argument to a
  // key-like identifier, not any 64-hex literal.

  it('allows a keccak256 bytes32 literal in Solidity', async () => {
    const input: HookInput = {
      tool: 'edit',
      content:
        'bytes32 constant DOMAIN_SEPARATOR = 0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef;',
      filePath: 'contracts/src/CryptoDuelsVault.sol',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  it('allows a CREATE3 salt constant in deploy script', async () => {
    const input: HookInput = {
      tool: 'edit',
      content:
        'const SALT = "0x0000000000000000000000000000000000000000000000000000000000000001";',
      filePath: 'contracts/deploy/00_deploy.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  it('denies private key assigned to a key-like identifier', async () => {
    const input: HookInput = {
      tool: 'edit',
      content:
        'const privateKey = "0x4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c08";',
      filePath: 'src/config.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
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

  // ── #908: innerHTML without terminator or with member access (deny) ──

  it('denies innerHTML = with variable but no terminator (no semicolon)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = dynamicContent',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML|xss/i);
  });

  it('denies innerHTML = obj.prop', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = obj.prop',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML|xss/i);
  });

  it('denies innerHTML = arr[0]', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = arr[0]',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML|xss/i);
  });

  it('denies innerHTML = fn()', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = fn()',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML|xss/i);
  });
});