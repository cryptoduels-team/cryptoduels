import { describe, it, expect } from 'vitest';
import { _detectBashCategory } from '../index';

// Regression test for C1 (review/hooks-enterprise-2026-08-01):
// git commits were routed to pre-commit but the guards were registered
// only in pre-bash, so conventional-commit validation and commit-quality
// never ran. These tests pin the routing contract.
describe('routing (detectBashCategory)', () => {
  it('routes git commit to pre-commit', () => {
    expect(_detectBashCategory('git commit -m "feat(hooks): fix routing"')).toBe('pre-commit');
    expect(_detectBashCategory('git commit --amend -m "fix: x"')).toBe('pre-commit');
  });

  it('routes npm/yarn to pre-npm', () => {
    expect(_detectBashCategory('npm install')).toBe('pre-npm');
    expect(_detectBashCategory('yarn add lodash')).toBe('pre-npm');
  });

  it('routes everything else to pre-bash', () => {
    expect(_detectBashCategory('git push origin main')).toBe('pre-bash');
    expect(_detectBashCategory('pnpm build')).toBe('pre-bash');
    expect(_detectBashCategory('ls')).toBe('pre-bash');
  });
});
