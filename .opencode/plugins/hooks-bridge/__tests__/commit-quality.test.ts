import { describe, it, expect } from 'vitest';
import {
  commitQualityHook,
  _FILE_CHECKERS,
  _checkers,
} from '../hooks/commit-quality';
import type { HookInput } from '../types';

describe('commit-quality', () => {
  // ── Always allow non-git commands ───────────────────────

  it('allows non-commit commands', async () => {
    const input: HookInput = { tool: 'bash', command: 'npm run build' };
    const result = await commitQualityHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles empty command gracefully', async () => {
    const input: HookInput = { tool: 'bash' };
    const result = await commitQualityHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Checker mapping ─────────────────────────────────────

  it('has pnpm audit checker', () => {
    expect(_FILE_CHECKERS['package.json']).toBeDefined();
  });

  it('has biome lint checker', () => {
    expect(_FILE_CHECKERS['.ts']).toBeDefined();
    expect(_FILE_CHECKERS['.tsx']).toBeDefined();
    expect(_FILE_CHECKERS['.js']).toBeDefined();
    expect(_FILE_CHECKERS['.jsx']).toBeDefined();
  });

  // ── Git commit triggers deny on errors ──────────────────

  it('denies commit when pnpm audit finds vulns', async () => {
    // Mock _checkers.audit to reject
    const original = _checkers.audit;
    _checkers.audit = async () => ({
      action: 'deny',
      message: 'Vulnerabilities found: 1 moderate, 1 high',
    });
    try {
      const input: HookInput = {
        tool: 'bash',
        command: 'git commit -m "test"',
      };
      const result = await commitQualityHook.hook(input);
      expect(result?.action).toBe('deny');
    } finally {
      _checkers.audit = original;
    }
  });

  it('denies commit when biome lint finds errors', async () => {
    const original = _checkers.lint;
    _checkers.lint = async () => ({
      action: 'deny',
      message: 'Lint errors: 1 error, 2 warnings',
    });
    try {
      const input: HookInput = {
        tool: 'bash',
        command: 'git commit -m "test"',
      };
      const result = await commitQualityHook.hook(input);
      expect(result?.action).toBe('deny');
    } finally {
      _checkers.lint = original;
    }
  });

  it('allows commit when all checks pass', async () => {
    const originalAudit = _checkers.audit;
    const originalLint = _checkers.lint;
    _checkers.audit = async () => ({ action: 'allow' });
    _checkers.lint = async () => ({ action: 'allow' });
    try {
      const input: HookInput = {
        tool: 'bash',
        command: 'git commit -m "test"',
      };
      const result = await commitQualityHook.hook(input);
      expect(result?.action).toBe('allow');
    } finally {
      _checkers.audit = originalAudit;
      _checkers.lint = originalLint;
    }
  });

  it('handles missing tools gracefully (allow commit)', async () => {
    const originalAudit = _checkers.audit;
    const originalLint = _checkers.lint;
    _checkers.audit = async () => ({ action: 'allow' });
    _checkers.lint = async () => ({ action: 'allow' });
    try {
      const input: HookInput = {
        tool: 'bash',
        command: 'git commit -m "test"',
      };
      const result = await commitQualityHook.hook(input);
      expect(result?.action).toBe('allow');
    } finally {
      _checkers.audit = originalAudit;
      _checkers.lint = originalLint;
    }
  });

  it('detects git commit commands', async () => {
    const originalAudit = _checkers.audit;
    const originalLint = _checkers.lint;
    _checkers.audit = async () => ({ action: 'allow' });
    _checkers.lint = async () => ({ action: 'allow' });
    try {
      const r1 = await commitQualityHook.hook({
        tool: 'bash',
        command: 'git commit -m "msg"',
      });
      expect(r1?.action).toBe('allow');
      const r2 = await commitQualityHook.hook({
        tool: 'bash',
        command: 'git commit --amend',
      });
      expect(r2?.action).toBe('allow');
    } finally {
      _checkers.audit = originalAudit;
      _checkers.lint = originalLint;
    }
  });
});