import { describe, it, expect, vi } from 'vitest';
import {
  _buildInput,
  _handleBefore,
  _handleAfter,
} from '../index';
import { runHooksAll } from '../lib/hook-runner';
import { preEditHooks, postEditHooks } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

describe('plugin wiring (real OpenCode tool args)', () => {
  it('buildInput maps the edit tool newString to content', () => {
    const input = _buildInput('edit', {
      filePath: 'src/app.ts',
      oldString: 'const k = 1;',
      newString: 'const k = 2;',
    });
    expect(input.content).toBe('const k = 2;');
    expect(input.oldContent).toBe('const k = 1;');
    expect(input.filePath).toBe('src/app.ts');
  });

  it('buildInput maps the write tool content', () => {
    const input = _buildInput('write', {
      filePath: 'src/new.ts',
      content: 'export {};',
    });
    expect(input.content).toBe('export {};');
  });

  it('buildInput extracts filePath from apply_patch marker lines', () => {
    const patchText = [
      '*** Begin Patch',
      '*** Update File: src/existing.ts',
      '-old',
      '+new',
      '*** End Patch',
    ].join('\n');
    const input = _buildInput('apply_patch', { patchText });
    expect(input.filePath).toBe('src/existing.ts');
    expect(input.content).toBe(patchText);
  });

  it('buildInput ignores absolute and traversal paths from patch markers', () => {
    const absolute = _buildInput('apply_patch', {
      patchText: '*** Update File: C:\\Users\\x\\repo\\a.ts\n+content',
    });
    expect(absolute.filePath).toBeUndefined();
    expect(absolute.content).toContain('a.ts');

    const traversal = _buildInput('apply_patch', {
      patchText: '*** Update File: ../../outside/a.ts\n+content',
    });
    expect(traversal.filePath).toBeUndefined();

    const unc = _buildInput('apply_patch', {
      patchText: '*** Add File: \\\\server\\share\\a.ts\n+content',
    });
    expect(unc.filePath).toBeUndefined();
  });

  it('pre-edit security hooks see edit-tool content (deny reaches throw)', async () => {
    const spy: HookConfig = {
      name: 'wiring-spy',
      events: ['pre-edit'],
      hook: (input: HookInput): HookResult => {
        expect(input.content).toBe('const k = 2;');
        return { action: 'deny', message: 'seen by spy' };
      },
    };
    preEditHooks.push(spy);
    try {
      await expect(
        _handleBefore('edit', {
          filePath: 'src/app.ts',
          oldString: 'const k = 1;',
          newString: 'const k = 2;',
        }),
      ).rejects.toThrow(/seen by spy/);
    } finally {
      preEditHooks.pop();
    }
  });

  it('apply_patch routes through pre-edit hooks (no bypass)', async () => {
    const spy: HookConfig = {
      name: 'wiring-spy-patch',
      events: ['pre-edit'],
      hook: (input: HookInput): HookResult => {
        expect(input.filePath).toBe('src/guarded.ts');
        return { action: 'deny', message: 'patch denied' };
      },
    };
    preEditHooks.push(spy);
    try {
      const patchText = '*** Update File: src/guarded.ts\n+secret';
      await expect(
        _handleBefore('apply_patch', { patchText }),
      ).rejects.toThrow(/patch denied/);
    } finally {
      preEditHooks.pop();
    }
  });
});

describe('runHooksAll (post-event signal collection)', () => {
  it('collects warns and does not stop at them', async () => {
    const warns: HookResult[] = [];
    const denied = await runHooksAll(
      [
        {
          name: 'w1',
          events: ['post-edit'],
          hook: () => ({ action: 'warn', message: 'first warn' }),
        },
        {
          name: 'w2',
          events: ['post-edit'],
          hook: () => ({ action: 'warn', message: 'second warn' }),
        },
        {
          name: 'a1',
          events: ['post-edit'],
          hook: () => ({ action: 'allow' }),
        },
      ],
      { tool: 'write' },
      warns,
    );
    expect(denied).toBeUndefined();
    expect(warns.map((w) => w.message)).toEqual(['first warn', 'second warn']);
  });

  it('returns the first deny and keeps warns collected so far', async () => {
    const warns: HookResult[] = [];
    const denied = await runHooksAll(
      [
        {
          name: 'w1',
          events: ['post-edit'],
          hook: () => ({ action: 'warn', message: 'before deny' }),
        },
        {
          name: 'd1',
          events: ['post-edit'],
          hook: () => ({ action: 'deny', message: 'stopped' }),
        },
      ],
      { tool: 'write' },
      warns,
    );
    expect(denied?.message).toBe('stopped');
    expect(warns.map((w) => w.message)).toEqual(['before deny']);
  });
});

describe('post-event signal delivery (client.app.log)', () => {
  it('delivers warn messages through client.app.log', async () => {
    const appLog = vi.fn().mockResolvedValue(undefined);
    const client = { app: { log: appLog } };
    const spy: HookConfig = {
      name: 'post-warn-spy',
      events: ['post-edit'],
      hook: () => ({ action: 'warn', message: 'hex literal detected' }),
    };
    postEditHooks.push(spy);
    try {
      await _handleAfter(
        'write',
        { filePath: 'src/app.tsx', content: 'const c = "#ff0000";' },
        client,
      );
      expect(appLog).toHaveBeenCalled();
      // Real registered hooks (design-tokens) may signal before the spy —
      // assert the spy's message was delivered, regardless of order.
      const messages = appLog.mock.calls.map(
        (call) => (call[0] as { body: { message: string } }).body.message,
      );
      expect(messages).toContain('hex literal detected');
    } finally {
      postEditHooks.pop();
    }
  });
});
