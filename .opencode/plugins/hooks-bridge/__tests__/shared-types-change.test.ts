import { describe, it, expect } from 'vitest';
import { sharedTypesChangeHook } from '../hooks/shared-types-change';
import type { HookInput } from '../types';

describe('shared-types-change', () => {
  // ── Post-edit: always allows, never blocks ────────────────

  it('warns when editing packages/shared files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'packages/shared/types.ts',
      content: 'export type Foo = string;',
    };
    const result = await sharedTypesChangeHook.hook(input);
    expect(result?.action).toBe('allow');
    expect(result?.message).toMatch(/SHARED TYPES CHANGED/i);
  });

  it('warns when editing packages/shared subdirectories', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'packages/shared/lib/motion.ts',
      content: 'export const spring = {}',
    };
    const result = await sharedTypesChangeHook.hook(input);
    expect(result?.action).toBe('allow');
    expect(result?.message).toMatch(/SHARED TYPES CHANGED/i);
  });

  it('warns when writing to packages/shared files', async () => {
    const input: HookInput = {
      tool: 'write',
      filePath: 'packages/shared/constants.ts',
      content: 'export const MAX = 100;',
    };
    const result = await sharedTypesChangeHook.hook(input);
    expect(result?.action).toBe('allow');
    expect(result?.message).toMatch(/SHARED TYPES CHANGED/i);
  });

  // ── Non-matching paths ────────────────────────────────────

  it('allows editing non-shared files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'src/components/Button.tsx',
      content: 'export function Button() {}',
    };
    const result = await sharedTypesChangeHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows editing apps/web files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'apps/web/src/pages/index.tsx',
      content: 'export default function Home() {}',
    };
    const result = await sharedTypesChangeHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows editing contracts files', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'contracts/GameResolver.sol',
      content: '// SPDX-License-Identifier: MIT',
    };
    const result = await sharedTypesChangeHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Edge cases ────────────────────────────────────────────

  it('handles missing filePath gracefully', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'some content',
    };
    const result = await sharedTypesChangeHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows empty content', async () => {
    const input: HookInput = {
      tool: 'edit',
      filePath: 'packages/shared/types.ts',
    };
    const result = await sharedTypesChangeHook.hook(input);
    expect(result?.action).toBe('allow');
  });
});
