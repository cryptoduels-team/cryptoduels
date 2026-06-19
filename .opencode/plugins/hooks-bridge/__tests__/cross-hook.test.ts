// Import all hooks so registerHook() fires before we check the arrays
import '../hooks/secrets-guard';
import '../hooks/destructive-command-guard';
import '../hooks/git-conventions-guard';
import '../hooks/code-hygiene';
import '../hooks/solidity-guard';
import '../hooks/design-tokens';
import '../hooks/format-on-save';
import '../hooks/commit-quality';

import { describe, it, expect } from 'vitest';
import {
  preEditHooks,
  postEditHooks,
  preBashHooks,
  preGitCommitHooks,
  preNpmHooks,
} from '../lib/registry';

describe('hook registration (cross-hook)', () => {
  it('registers all expected pre-edit hooks', () => {
    const names = preEditHooks.map((h) => h.name);
    expect(names).toContain('secrets-guard');
    expect(names).toContain('solidity-guard');
  });

  it('registers all expected post-edit hooks', () => {
    const names = postEditHooks.map((h) => h.name);
    expect(names).toContain('code-hygiene');
    expect(names).toContain('solidity-guard');
    expect(names).toContain('design-tokens');
    expect(names).toContain('format-on-save');
  });

  it('registers all expected pre-bash hooks', () => {
    const names = preBashHooks.map((h) => h.name);
    expect(names).toContain('destructive-command-guard');
    expect(names).toContain('git-conventions-guard');
    expect(names).toContain('commit-quality');
  });

  it('registers pre-commit hooks (code-hygiene)', () => {
    const names = preGitCommitHooks.map((h) => h.name);
    expect(names).toContain('code-hygiene');
  });

  it('pre-npm hooks are empty (no npm hooks yet)', () => {
    expect(preNpmHooks).toHaveLength(0);
  });

  it('registers exactly 8 hooks total', () => {
    const all = new Set([
      ...preEditHooks,
      ...postEditHooks,
      ...preBashHooks,
      ...preGitCommitHooks,
      ...preNpmHooks,
    ]);
    expect(all.size).toBe(8);
  });

  it('each hook has a non-empty name', () => {
    const all = [
      ...preEditHooks,
      ...postEditHooks,
      ...preBashHooks,
      ...preGitCommitHooks,
      ...preNpmHooks,
    ];
    for (const h of all) {
      expect(h.name).toBeTruthy();
    }
  });
});