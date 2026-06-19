import { describe, it, expect } from 'vitest';
import { outputSecretsScannerHook } from '../hooks/output-secrets-scanner';
import type { HookInput } from '../types';

describe('output-secrets-scanner', () => {
  it('warns on OpenAI key in commandOutput', async () => {
    const input: HookInput = {
      tool: 'bash',
      commandOutput: 'echo sk-abcdefghijklmnopqrstuvwxyz012345',
    };
    const result = await outputSecretsScannerHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/OpenAI/i);
  });

  it('warns on Anthropic key in commandOutput', async () => {
    const input: HookInput = {
      tool: 'bash',
      commandOutput: 'export ANTHROPIC_KEY=sk-ant-AABBCCDD11223344aabbccdd55667788eeffgg',
    };
    const result = await outputSecretsScannerHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/Anthropic/i);
  });

  it('warns on AWS Access Key in commandOutput', async () => {
    const input: HookInput = {
      tool: 'bash',
      commandOutput: 'aws configure set aws_access_key_id AKIAIOSFODNN7EXAMPLE',
    };
    const result = await outputSecretsScannerHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/AWS/i);
  });

  it('warns on GitHub PAT in commandOutput', async () => {
    const input: HookInput = {
      tool: 'bash',
      commandOutput: 'git remote add origin https://ghp_abcdefghijklmnopqrstuvwxyABCDEFGH1234@github.com/org/repo.git',
    };
    const result = await outputSecretsScannerHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/GitHub/i);
  });

  it('warns on private key (0x + 64 hex) in commandOutput', async () => {
    const input: HookInput = {
      tool: 'bash',
      commandOutput: 'PRIVATE_KEY=0x4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c08',
    };
    const result = await outputSecretsScannerHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/private/i);
  });

  it('warns on JWT in commandOutput', async () => {
    const input: HookInput = {
      tool: 'bash',
      commandOutput: 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
    };
    const result = await outputSecretsScannerHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/JWT/i);
  });

  it('allows clean command output', async () => {
    const input: HookInput = {
      tool: 'bash',
      commandOutput: 'ls -la\nTotal 24\ndrwxr-xr-x  5 user  staff  160 Jan 15 10:00 .',
    };
    const result = await outputSecretsScannerHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows when commandOutput is undefined', async () => {
    const input: HookInput = {
      tool: 'bash',
    };
    const result = await outputSecretsScannerHook.hook(input);
    expect(result?.action).toBe('allow');
  });
});
