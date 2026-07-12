import { describe, it, expect } from 'vitest';
import { fileGuardHook } from '../hooks/file-guard';
import type { HookInput } from '../types';

describe('file-guard', () => {
  // ── .env files ────────────────────────────────────────────

  it('denies editing .env files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: '.env',
      content: 'DB_HOST=localhost',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/\.env/i);
  });

  it('denies editing .env.local files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: '.env.local',
      content: 'API_KEY=secret',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing .env.production files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: '.env.production',
      content: 'DATABASE_URL=postgres://...',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing .env.staging files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: '.env.staging',
      content: 'STAGING_KEY=secret',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing .env.development.local files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: '.env.development.local',
      content: 'DEV_KEY=secret',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Contract deployment artifacts ─────────────────────────

  it('denies editing solcInputs files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/deployments/mainnet/solcInputs/input1.json',
      content: '{"language":"Solidity"}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Private keys ──────────────────────────────────────────

  it('denies editing private-key files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'wallet/private-key.txt',
      content: '0xabc123',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing private-key files with different extensions', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'keys/private-key.pem',
      content: '-----BEGIN PRIVATE KEY-----',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing keystore directory files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'wallet/keystore/UTC--1234567890',
      content: '{"address":"abc"}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Claude settings ───────────────────────────────────────

  it('denies editing .opencode/settings.local.json', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: '.opencode/settings.local.json',
      content: '{"settings":{}}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Build artifacts / node_modules ────────────────────────

  it('denies editing node_modules files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'node_modules/package/index.js',
      content: 'module.exports = {}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing .next files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: '.next/server/pages/index.js',
      content: 'export default () => {}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing dist files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'dist/bundle.js',
      content: '/* minified */',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing contracts/artifacts files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/artifacts/MyContract.json',
      content: '{"abi":[],"bytecode":"0x"}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies editing contracts/cache files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/cache/solidity-files-cache.json',
      content: '{"files":{}}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Safe paths (should allow) ─────────────────────────────

  it('allows editing regular source files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'src/app.ts',
      content: 'export default function App() {}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows editing .env.example files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: '.env.example',
      content: 'DB_HOST=localhost',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows editing config files in packages/shared', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'packages/shared/config.ts',
      content: 'export const config = {}',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles missing filePath gracefully', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'some content',
    };
    const result = await fileGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });
});
