import { describe, it, expect } from 'vitest';
import { formatOnSaveHook, _FILE_FORMATTERS, _execFileAsync } from '../hooks/format-on-save';
import type { HookInput } from '../types';

describe('format-on-save', () => {
  // ── Always allow (never blocks) ──────────────────────────

  it('allows any edit (never blocks)', async () => {
    const input: HookInput = { tool: 'edit', filePath: 'test.ts', content: 'let x=1' };
    const result = await formatOnSaveHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows empty content', async () => {
    const input: HookInput = { tool: 'edit' };
    const result = await formatOnSaveHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows non-matching file types silently', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'readme.md',
      content: '# hello',
    };
    const result = await formatOnSaveHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows .sol file even if solhint missing', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/Vault.sol',
      content: 'pragma solidity ^0.8.0;',
    };
    const result = await formatOnSaveHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── File → formatter mapping ────────────────────────────

  it('maps .ts to biome check', () => {
    expect(_FILE_FORMATTERS['.ts']).toEqual(['biome', 'check', '--write']);
  });

  it('maps .tsx to biome check', () => {
    expect(_FILE_FORMATTERS['.tsx']).toEqual(['biome', 'check', '--write']);
  });

  it('maps .js to biome check', () => {
    expect(_FILE_FORMATTERS['.js']).toEqual(['biome', 'check', '--write']);
  });

  it('maps .jsx to biome check', () => {
    expect(_FILE_FORMATTERS['.jsx']).toEqual(['biome', 'check', '--write']);
  });

  it('maps .sol to solhint', () => {
    expect(_FILE_FORMATTERS['.sol']).toEqual(['solhint']);
  });

  // ── Error handling ──────────────────────────────────────

  it('handles execFile rejection gracefully', async () => {
    const input: HookInput = { tool: 'edit', filePath: 'test.ts', content: '' };
    const result = await formatOnSaveHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles .tsx extension', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'src/components/Button.tsx',
      content: '<div>test</div>',
    };
    const result = await formatOnSaveHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles .js extension', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'src/app.js',
      content: 'const x=1',
    };
    const result = await formatOnSaveHook.hook(input);
    expect(result?.action).toBe('allow');
  });
});