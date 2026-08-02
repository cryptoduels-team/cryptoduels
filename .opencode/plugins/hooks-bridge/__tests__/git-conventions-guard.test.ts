import { describe, it, expect } from 'vitest';
import { gitConventionsGuardHook } from '../hooks/git-conventions-guard';
import type { HookInput } from '../types';

describe('git-conventions-guard', () => {
  // ── Happy paths: valid conventional commits ─────────────

  it('allows conventional commit with scope', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git commit -m "feat(hooks): add git conventions guard"',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows conventional commit without scope', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git commit -m "fix: resolve timeout in matchmaking"',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows chore type commits', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git commit -m "chore(deps): bump lodash to 4.18"',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows revert type commits', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git commit -m "revert: rollback feature flag change"',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Happy paths: push / clean commands ─────────────────

  it('allows git push to feature branch', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin feature/my-feature',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows pnpm commands', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'pnpm build',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Deny: non-conventional commit messages ────────────

  it('denies non-conventional commit message', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git commit -m "fixed stuff"',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/conventional|commit/i);
  });

  it('denies WIP commit message', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git commit -m "WIP"',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Deny: push to protected branches ───────────────────

  it('denies git push to main', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin main',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/main|master|protected/i);
  });

  it('denies git push to master', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin master',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Regression (review/hooks-enterprise-2026-08-01 R1): ───
  // The old pattern /git\s+push.*(main|master)/ crossed command
  // separators (; && |) and blocked chained commands that merely
  // referenced main later (e.g. `gh pr create --base main`).
  // The pattern is now anchored to the start and bounded.

  it('allows git push to feature branch followed by chained main reference', async () => {
    const input: HookInput = {
      tool: 'bash',
      command:
        'git push -u origin fix/hooks-enterprise-fixes 2>&1; if ($?) { gh pr create --base main }',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows git push with && chained command referencing main later', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push -u origin feat/x && git branch -r --list origin/main',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('denies git push to main even with a redirect before the branch', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push -u origin main 2>&1 | Select-Object -Last 3',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('allows git push to a branch that contains main as substring', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin feature/main',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows git push to main-branch (not the protected main)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin main-branch',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('denies git push with explicit main ref destination', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin fix/x main',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Deny: npm/yarn instead of pnpm ─────────────────────

  it('denies npm command', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'npm install react',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/npm|pnpm/i);
  });

  it('denies yarn command', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'yarn add lodash',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/yarn|pnpm/i);
  });

  // ── Edge cases ─────────────────────────────────────────

  it('allows git commit without -m flag (no message to check)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git commit --amend',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles empty command gracefully', async () => {
    const input: HookInput = { tool: 'bash' };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── #908: push to origin/main (with slash notation) ──────────────────

  it('denies git push origin/main (slash notation)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin/main',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/main|master|protected/i);
  });

  it('denies git push -u origin/main', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push -u origin/main',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/main|master|protected/i);
  });

  it('denies git push origin master (space notation)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin master',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('allows git push origin feature/main (not protected main)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin feature/main',
    };
    const result = await gitConventionsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });
});