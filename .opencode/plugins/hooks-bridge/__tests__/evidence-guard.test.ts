import { beforeEach, describe, expect, it, vi } from 'vitest';
import { _COMMAND_PATTERNS, check } from '../hooks/evidence-guard';
import type { HookInput } from '../types';

// ── Mock node:fs/promises ──────────────────────────────────
vi.mock('node:fs/promises', () => {
  const readFile = vi.fn();
  const writeFile = vi.fn();
  return { readFile, writeFile };
});

import { readFile, writeFile } from 'node:fs/promises';

const mockedRead = vi.mocked(readFile);
const mockedWrite = vi.mocked(writeFile);

describe('evidence-guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── Command matching ────────────────────────────────────

  it('matches all registered command patterns', () => {
    const commands = [
      'vitest run',
      'hardhat test',
      'npm test',
      'npm run build',
      'turbo run test',
      'turbo run build',
    ];

    for (const cmd of commands) {
      const matched = _COMMAND_PATTERNS.some((p) => p.test(cmd));
      expect(matched).toBe(true);
    }
  });

  it('allows "git status" without matching any pattern', () => {
    const nonMatching = ['git status', 'git commit -m "msg"', 'pnpm lint', 'echo hello'];

    for (const cmd of nonMatching) {
      const matched = _COMMAND_PATTERNS.some((p) => p.test(cmd));
      expect(matched).toBe(false);
    }
  });

  // ── check() integration ─────────────────────────────────

  it('records "vitest run" to evidence.json and returns allow', async () => {
    mockedRead.mockResolvedValue('[]' as string);
    mockedWrite.mockResolvedValue(undefined);

    const input: HookInput = { tool: 'bash', command: 'vitest run' };
    const result = await check(input);

    expect(result.action).toBe('allow');
    expect(mockedWrite).toHaveBeenCalledTimes(1);
    const written = JSON.parse(mockedWrite.mock.calls[0][1] as string);
    expect(written).toHaveLength(1);
    expect(written[0].command).toBe('vitest run');
    expect(typeof written[0].timestamp).toBe('string');
  });

  it('records "hardhat test" to evidence.json and returns allow', async () => {
    mockedRead.mockResolvedValue('[]' as string);

    const input: HookInput = { tool: 'bash', command: 'hardhat test' };
    const result = await check(input);

    expect(result.action).toBe('allow');
    expect(mockedWrite).toHaveBeenCalledTimes(1);
  });

  it('allows "git status" without any fs writes', async () => {
    const input: HookInput = { tool: 'bash', command: 'git status' };
    const result = await check(input);

    expect(result.action).toBe('allow');
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  // ── Evidence file handling ──────────────────────────────

  it('creates new array when readFile throws (missing file)', async () => {
    mockedRead.mockImplementation(() => {
      throw new Error('ENOENT');
    });

    const input: HookInput = { tool: 'bash', command: 'vitest run' };
    const result = await check(input);

    expect(result.action).toBe('allow');
    expect(mockedWrite).toHaveBeenCalledTimes(1);
    const written = JSON.parse(mockedWrite.mock.calls[0][1] as string);
    expect(written).toHaveLength(1);
    expect(written[0].command).toBe('vitest run');
  });

  it('trims to last 50 entries when file has 50+ entries', async () => {
    const existing = Array.from({ length: 50 }, (_, i) => ({
      command: `cmd-${i}`,
      timestamp: new Date().toISOString(),
    }));
    mockedRead.mockResolvedValue(JSON.stringify(existing));

    const input: HookInput = { tool: 'bash', command: 'vitest run' };
    await check(input);

    const written = JSON.parse(mockedWrite.mock.calls[0][1] as string);
    expect(written).toHaveLength(50);
    // Last entry should be our new command
    expect(written[49].command).toBe('vitest run');
  });

  it('creates new array when evidence.json has invalid JSON', async () => {
    mockedRead.mockResolvedValue('not valid json {{{' as string);

    const input: HookInput = { tool: 'bash', command: 'vitest run' };
    const result = await check(input);

    expect(result.action).toBe('allow');
    expect(mockedWrite).toHaveBeenCalledTimes(1);
    const written = JSON.parse(mockedWrite.mock.calls[0][1] as string);
    expect(written).toHaveLength(1);
    expect(written[0].command).toBe('vitest run');
  });

  it('returns allow when writeFile throws (fail-safe)', async () => {
    mockedRead.mockResolvedValue('[]' as string);
    mockedWrite.mockImplementation(() => {
      throw new Error('EACCES');
    });

    const input: HookInput = { tool: 'bash', command: 'vitest run' };
    const result = await check(input);

    expect(result.action).toBe('allow');
  });
});
