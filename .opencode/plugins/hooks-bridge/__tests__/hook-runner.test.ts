import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HookConfig, HookResult } from '../types';
import { runHooks } from '../lib/hook-runner';

// ── Tests ────────────────────────────────────────────

describe('HookRunner', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns undefined when all hooks allow', async () => {
    const hooks: HookConfig[] = [
      { name: 'hook-a', events: ['pre-edit'], hook: () => ({ action: 'allow' as const }) },
      { name: 'hook-b', events: ['pre-edit'], hook: () => ({ action: 'allow' as const }) },
    ];
    const result = await runHooks(hooks, { tool: 'edit' });
    expect(result).toBeUndefined();
  });

  it('short-circuits on first deny', async () => {
    const hookB = vi.fn<(...args: unknown[]) => HookResult | Promise<HookResult>>(() => ({
      action: 'allow' as const,
    }));

    const hooks: HookConfig[] = [
      { name: 'hook-a', events: ['pre-edit'], hook: () => ({ action: 'deny' as const, message: 'blocked' }) },
      { name: 'hook-b', events: ['pre-edit'], hook: hookB },
    ];

    const result = await runHooks(hooks, { tool: 'edit' });

    expect(result).toEqual({ action: 'deny', message: 'blocked' });
    expect(hookB).not.toHaveBeenCalled();
  });

  it('continues on warn', async () => {
    const hookB = vi.fn<(...args: unknown[]) => HookResult | Promise<HookResult>>(() => ({
      action: 'allow' as const,
    }));

    const hooks: HookConfig[] = [
      { name: 'hook-a', events: ['pre-edit'], hook: () => ({ action: 'warn' as const, message: 'advisory' }) },
      { name: 'hook-b', events: ['pre-edit'], hook: hookB },
    ];

    await runHooks(hooks, { tool: 'edit' });
    expect(hookB).toHaveBeenCalledTimes(1);
  });

  it('handles exceptions via fail-safe allow', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const hooks: HookConfig[] = [
      {
        name: 'throws',
        events: ['pre-edit'],
        hook: () => { throw new TypeError('unexpected'); },
        isSecurityGuard: false,
      },
    ];

    const result = await runHooks(hooks, { tool: 'edit' });
    expect(result).toBeUndefined();
    expect(consoleSpy).toHaveBeenCalled();
    const logged = JSON.parse(consoleSpy.mock.calls[0][0]);
    expect(logged.hook).toBe('throws');
    expect(logged.action).toBe('allow');
    expect(logged.error).toContain('unexpected');
  });

  it('handles timeout by returning allow', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const hooks: HookConfig[] = [
      {
        name: 'slow',
        events: ['pre-edit'],
        hook: () => new Promise<HookResult>((resolve) => setTimeout(() => resolve({ action: 'deny' as const }), 5000)),
        timeout: 50,
      },
    ];

    const result = await runHooks(hooks, { tool: 'edit' });
    expect(result).toBeUndefined();
    expect(consoleSpy).toHaveBeenCalled();
    const logged = JSON.parse(consoleSpy.mock.calls[0][0]);
    expect(logged.hook).toBe('slow');
    expect(logged.action).toBe('allow');
  });

  it('returns undefined with empty hooks array', async () => {
    const result = await runHooks([], { tool: 'edit' });
    expect(result).toBeUndefined();
  });

  it('processes all hooks when none deny', async () => {
    const hookA = vi.fn<(...args: unknown[]) => HookResult | Promise<HookResult>>(() => ({
      action: 'allow' as const,
    }));
    const hookB = vi.fn<(...args: unknown[]) => HookResult | Promise<HookResult>>(() => ({
      action: 'allow' as const,
    }));

    const hooks: HookConfig[] = [
      { name: 'a', events: ['pre-edit'], hook: hookA },
      { name: 'b', events: ['pre-edit'], hook: hookB },
    ];

    await runHooks(hooks, { tool: 'edit' });
    expect(hookA).toHaveBeenCalledTimes(1);
    expect(hookB).toHaveBeenCalledTimes(1);
  });

  it('logs duration for slow hooks', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Hook that's artificially slow (>10ms) to trigger logging
    const hooks: HookConfig[] = [
      {
        name: 'slow-log',
        events: ['pre-edit'],
        hook: () => new Promise<HookResult>((resolve) =>
          setTimeout(() => resolve({ action: 'allow' as const }), 20),
        ),
      },
    ];

    await runHooks(hooks, { tool: 'edit' });
    expect(consoleSpy).toHaveBeenCalled();
    const logged = JSON.parse(consoleSpy.mock.calls[0][0]);
    expect(logged.hook).toBe('slow-log');
    expect(typeof logged.duration).toBe('number');
    expect(logged.duration).toBeGreaterThanOrEqual(15);
  });

  it('skips fast allow logging (<10ms)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const hooks: HookConfig[] = [
      { name: 'fast', events: ['pre-edit'], hook: () => ({ action: 'allow' as const }) },
    ];

    await runHooks(hooks, { tool: 'edit' });
    // fast allow (<10ms) should not log
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  // ── #908: security guard exceptions → deny (fail-closed) ──────────

  it('returns deny when a security guard throws an exception', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const hooks: HookConfig[] = [
      {
        name: 'security-guard-x',
        events: ['pre-edit'],
        hook: () => { throw new Error('guard busted'); },
        isSecurityGuard: true,
      },
    ];

    const result = await runHooks(hooks, { tool: 'edit' });
    // security guard exceptions must be fail-closed: deny, not allow
    expect(result).toEqual({ action: 'deny' as const });
  });

  it('does NOT deny when a non-security guard throws (still fail-safe allow)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const hooks: HookConfig[] = [
      {
        name: 'non-security-hook',
        events: ['pre-edit'],
        hook: () => { throw new Error('oops'); },
        isSecurityGuard: false,
      },
    ];

    const result = await runHooks(hooks, { tool: 'edit' });
    // non-security hooks remain fail-safe (allow)
    expect(result).toBeUndefined();
  });

  it('returns deny when a security guard times out (fail-closed)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const hooks: HookConfig[] = [
      {
        name: 'security-guard-slow',
        events: ['pre-edit'],
        hook: () => new Promise<HookResult>((resolve) => setTimeout(() => resolve({ action: 'allow' as const }), 5000)),
        timeout: 50,
        isSecurityGuard: true,
      },
    ];

    const result = await runHooks(hooks, { tool: 'edit' });
    // security guard timeouts must be fail-closed: deny, not allow
    expect(result?.action).toBe('deny');
  });
});