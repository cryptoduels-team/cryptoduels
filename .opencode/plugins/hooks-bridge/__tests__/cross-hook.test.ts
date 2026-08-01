// Import all hooks so registerHook() fires before we check the arrays
import '../hooks/secrets-guard';
import '../hooks/destructive-command-guard';
import '../hooks/git-conventions-guard';
import '../hooks/code-hygiene';
import '../hooks/solidity-guard';
import '../hooks/design-tokens';
import '../hooks/format-on-save';
import '../hooks/commit-quality';
import '../hooks/solidity-compile-check';
import '../hooks/output-secrets-scanner';
import '../hooks/auto-test-runner';
import '../hooks/dependency-watch';
import '../hooks/evidence-guard';
import '../hooks/file-guard';
import '../hooks/shared-types-change';

import { describe, it, expect } from 'vitest';
import {
  preEditHooks,
  postEditHooks,
  preBashHooks,
  postBashHooks,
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
    expect(names).toContain('auto-test-runner');
    expect(names).toContain('dependency-watch');
    expect(names).toContain('shared-types-change');
  });

  it('registers all expected pre-bash hooks', () => {
    const names = preBashHooks.map((h) => h.name);
    expect(names).toContain('destructive-command-guard');
    expect(names).toContain('git-conventions-guard');
  });

  it('registers all expected post-bash hooks', () => {
    const names = postBashHooks.map((h) => h.name);
    expect(names).toContain('output-secrets-scanner');
    expect(names).toContain('evidence-guard');
  });

  it('registers pre-commit hooks (git conventions + commit quality)', () => {
    const names = preGitCommitHooks.map((h) => h.name);
    expect(names).toContain('git-conventions-guard');
    expect(names).toContain('commit-quality');
  });

  it('registers pre-npm hook (git-conventions-guard npm/yarn rule)', () => {
    const names = preNpmHooks.map((h) => h.name);
    expect(names).toContain('git-conventions-guard');
  });

  it('registers exactly 15 hooks total', () => {
    const all = new Set([
      ...preEditHooks,
      ...postEditHooks,
      ...preBashHooks,
      ...postBashHooks,
      ...preGitCommitHooks,
      ...preNpmHooks,
    ]);
    expect(all.size).toBe(15);
  });

  it('each hook has a non-empty name', () => {
    const all = [
      ...preEditHooks,
      ...postEditHooks,
      ...preBashHooks,
      ...postBashHooks,
      ...preGitCommitHooks,
      ...preNpmHooks,
    ];
    for (const h of all) {
      expect(h.name).toBeTruthy();
    }
  });
});