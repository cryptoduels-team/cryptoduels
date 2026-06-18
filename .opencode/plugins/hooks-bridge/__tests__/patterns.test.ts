import { describe, it, expect } from 'vitest';
import { isFileType, matchRules, matchString, extractStagedFiles } from '../lib/patterns';
import type { Rule } from '../lib/patterns';
import type { HookInput } from '../types';

describe('patterns', () => {
  describe('isFileType', () => {
    it('returns true for matching extension', () => {
      expect(isFileType('src/foo.ts', '.ts')).toBe(true);
    });

    it('returns true for case-insensitive match', () => {
      expect(isFileType('src/foo.TS', '.ts')).toBe(true);
    });

    it('returns false for non-matching extension', () => {
      expect(isFileType('src/foo.ts', '.sol')).toBe(false);
    });

    it('returns false for undefined path', () => {
      expect(isFileType(undefined, '.ts')).toBe(false);
    });
  });

  describe('extractStagedFiles', () => {
    it('returns empty array for non-git command', () => {
      expect(extractStagedFiles('pnpm install')).toEqual([]);
    });

    it('returns empty array for git commands other than commit', () => {
      expect(extractStagedFiles('git push')).toEqual([]);
    });

    it('detects --amend flag', () => {
      expect(extractStagedFiles('git commit --amend')).toContain('--amend');
    });

    it('returns empty array for undefined command', () => {
      expect(extractStagedFiles(undefined)).toEqual([]);
    });
  });

  describe('matchRules', () => {
    const rules: Rule[] = [
      {
        pattern: /TODO|FIXME/,
        action: 'deny',
        message: 'No TODO/FIXME in code',
        fileFilter: (path) => !path.endsWith('.md'),
      },
      {
        pattern: /console\.log\(/,
        action: 'warn',
        message: 'console.log detected',
      },
    ];

    it('returns matching deny rule', () => {
      const input: HookInput = {
        tool: 'edit',
        content: 'function foo() { /* TODO: implement */ }',
        filePath: 'src/foo.ts',
      };
      const result = matchRules(input, rules);
      expect(result).toEqual({ action: 'deny', message: 'No TODO/FIXME in code' });
    });

    it('returns matching warn rule', () => {
      const input: HookInput = {
        tool: 'edit',
        content: 'console.log("debug")',
        filePath: 'src/foo.ts',
      };
      const result = matchRules(input, rules);
      expect(result).toEqual({ action: 'warn', message: 'console.log detected' });
    });

    it('respects fileFilter', () => {
      const input: HookInput = {
        tool: 'edit',
        content: '/* TODO: update docs */',
        filePath: 'README.md',
      };
      const result = matchRules(input, rules);
      // First rule filtered out by fileFilter, second doesn't match
      expect(result).toBeUndefined();
    });

    it('returns undefined on no match', () => {
      const input: HookInput = {
        tool: 'edit',
        content: 'const x = 42;',
        filePath: 'src/foo.ts',
      };
      const result = matchRules(input, rules);
      expect(result).toBeUndefined();
    });

    it('handles empty content', () => {
      const input: HookInput = { tool: 'bash', command: 'pnpm test' };
      const result = matchRules(input, []);
      expect(result).toBeUndefined();
    });

    it('prioritizes first matching rule', () => {
      // Both rules would match, first should win
      const input: HookInput = {
        tool: 'edit',
        content: 'console.log("TODO")',
        filePath: 'src/foo.ts',
      };
      const result = matchRules(input, rules);
      expect(result?.action).toBe('deny'); // denTDD pattern
    });
  });

  describe('matchString', () => {
    it('matches against raw string', () => {
      const rules: Rule[] = [{
        pattern: /secret/,
        action: 'deny',
        message: 'secret detected',
      }];
      const result = matchString('this contains a secret', rules);
      expect(result).toEqual({ action: 'deny', message: 'secret detected' });
    });

    it('respects fileFilter', () => {
      const rules: Rule[] = [{
        pattern: /test/,
        action: 'warn',
        message: 'test keyword',
        fileFilter: (p) => p.includes('source'),
      }];
      expect(matchString('test', rules, 'spec/test.ts')).toBeUndefined();
      expect(matchString('test', rules, 'src/source.ts')).toBeDefined();
    });
  });
});