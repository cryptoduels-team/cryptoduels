import { describe, it, expect } from 'vitest';
import { dependencyWatchHook } from '../hooks/dependency-watch';
import type { HookInput } from '../types';

describe('dependency-watch', () => {
  it('allows package.json with deps and lists sample names in message', async () => {
    const input: HookInput = {
      tool: 'write',
      content: JSON.stringify({
        dependencies: { react: '^19.0.0', typescript: '^5.0.0', vitest: '^2.0.0' },
        devDependencies: { '@types/react': '^19.0.0' },
      }),
      filePath: 'package.json',
    };
    const result = await dependencyWatchHook.hook(input);
    expect(result.action).toBe('allow');
    expect(result.message).toMatch(/DEPENDENCY WATCH/);
    expect(result.message).toMatch(/4 deps/);
    expect(result.message).toMatch(/react/);
  });

  it('allows package.json with empty deps and shows "0 deps"', async () => {
    const input: HookInput = {
      tool: 'write',
      content: JSON.stringify({ name: 'test', dependencies: {}, devDependencies: {} }),
      filePath: 'package.json',
    };
    const result = await dependencyWatchHook.hook(input);
    expect(result.action).toBe('allow');
    expect(result.message).toMatch(/0 deps/);
  });

  it('allows non-package.json files without message field', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const x = 1;',
      filePath: 'src/app.ts',
    };
    const result = await dependencyWatchHook.hook(input);
    expect(result.action).toBe('allow');
    expect(result.message).toBeUndefined();
  });

  it('allows invalid JSON content (fail-safe)', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'not valid json {{{',
      filePath: 'package.json',
    };
    const result = await dependencyWatchHook.hook(input);
    expect(result.action).toBe('allow');
  });

  it('allows package.json missing deps fields with "0 deps"', async () => {
    const input: HookInput = {
      tool: 'write',
      content: JSON.stringify({ name: 'test', version: '1.0.0' }),
      filePath: 'package.json',
    };
    const result = await dependencyWatchHook.hook(input);
    expect(result.action).toBe('allow');
    expect(result.message).toMatch(/0 deps/);
  });
});
