import { describe, it, expect } from 'vitest';
import { destructiveCommandGuardHook } from '../hooks/destructive-command-guard';
import type { HookInput } from '../types';

describe('destructive-command-guard', () => {
  // ── Happy paths ──────────────────────────────────────────

  it('allows safe commands like git add', async () => {
    const input: HookInput = { tool: 'bash', command: 'git add .' };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows build commands like pnpm build', async () => {
    const input: HookInput = { tool: 'bash', command: 'pnpm build' };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows git push to feature branches', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push origin feature/my-feature',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows git reset on non-protected branch', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git reset --hard origin/feature',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows npm publish with --dry-run', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'npm publish --dry-run',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Root deletion ────────────────────────────────────────

  it('denies rm -rf /', async () => {
    const input: HookInput = { tool: 'bash', command: 'rm -rf /' };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/root|deletion/i);
  });

  it('denies rm -rf ~', async () => {
    const input: HookInput = { tool: 'bash', command: 'rm -rf ~' };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies rm -rf /*', async () => {
    const input: HookInput = { tool: 'bash', command: 'rm -rf /*' };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Force push to protected branches ─────────────────────

  it('denies git push --force to main', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push --force origin main',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/force|push/i);
  });

  it('denies git push --force to master', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push --force origin master',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Hard reset on protected branches ─────────────────────

  it('denies git reset --hard on main', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git reset --hard origin/main',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/reset|destructive/i);
  });

  it('denies git reset --hard on master', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git reset --hard origin/master',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Regression (review/hooks-enterprise-2026-08-01 R1): ──
  // The old patterns /git\s+push\s+.*--force.*\b(main|master)\b/ and
  // /git\s+reset\s+--hard.*\b(main|master)\b/ used .* which crosses
  // command separators (; && |) and matches branch segments like
  // feature/main or main-branch. Anchored + ref-segment fixes below.

  it('allows force push to feature branch then chained command referencing main', async () => {
    const input: HookInput = {
      tool: 'bash',
      command:
        'git push --force -u origin fix/hooks-guard 2>&1; gh pr create --base main',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows force push to feature/main (not protected main)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push --force origin feature/main',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows reset --hard on feature/main (not protected main)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git reset --hard origin/feature/main',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('denies force push to main even with a redirect', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'git push --force origin main 2>&1 | Select-Object -Last 3',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Fork bombs ───────────────────────────────────────────

  it('denies fork bomb :(){ :|:& };:', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: ':(){ :|:& };:',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/fork|bomb|resource/i);
  });

  // ── npm publish without dry-run ──────────────────────────

  it('denies npm publish without --dry-run', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'npm publish',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/dry.run/i);
  });

  // ── node -e destructive eval ─────────────────────────────

  it('denies node -e with execSync', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: `node -e "execSync('rm -rf /')"`,
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/eval|destructive/i);
  });

  // ── DROP TABLE inline ────────────────────────────────────

  it('denies DROP TABLE in inline SQL', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: `psql -c "DROP TABLE users"`,
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/drop|table|sql/i);
  });

  // ── Edge cases ───────────────────────────────────────────

  it('handles empty command gracefully', async () => {
    const input: HookInput = { tool: 'bash' };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows commands that look similar but are safe', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'rm -rf ./node_modules',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Inline eval guard — sh, python, ruby ─────────────────

  it('denies sh -c with rm -rf', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'sh -c "rm -rf /tmp/data"',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/root|deletion|eval|destructive/i);
  });

  it('denies sh -c with dd disk wipe', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'sh -c "dd if=/dev/zero of=/dev/sda"',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies python -c with os.remove', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "python -c \"import os; os.remove('/etc/passwd')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies python -c with shutil.rmtree', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "python -c \"import shutil; shutil.rmtree('/var')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies python -c with subprocess.run rm -rf', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "python -c \"import subprocess; subprocess.run(['rm', '-rf', '/'])\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies ruby -e with File.delete', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "ruby -e \"File.delete('/etc/shadow')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies ruby -e with FileUtils.rm_rf', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "ruby -e \"require 'fileutils'; FileUtils.rm_rf('/')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('allows sh -c with echo (safe)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'sh -c "echo hello"',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows python -c with print (safe)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "python -c \"print('hello')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows ruby -e with puts (safe)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "ruby -e \"puts 'hello'\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows node -e with console.log (safe)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "node -e \"console.log('test')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Inline eval guard — new patterns ──────────────────────

  it('denies fs.rmdirSync', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "node -e \"fs.rmdirSync('/tmp/data', { recursive: true })\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/rmdirSync|unlinkSync|renameSync|file system/i);
  });

  it('denies fs.unlinkSync', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "node -e \"fs.unlinkSync('/etc/shadow')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies fs.renameSync', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "node -e \"fs.renameSync('old', 'new')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies writeFileSync targeting .env', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "node -e \"fs.writeFileSync('.env', 'KEY=secret')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/\.env|writeFile/i);
  });

  it('denies os.unlink in python', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "python -c \"import os; os.unlink('/etc/passwd')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/python|destructive/i);
  });

  it('denies pathlib.Path.unlink', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "python -c \"from pathlib import Path; Path('/tmp/foo').unlink()\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies os.system', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "python -c \"import os; os.system('rm -rf /')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/shell|system|execution/i);
  });

  it('denies os.popen', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "python -c \"import os; os.popen('cat /etc/passwd')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies File::Path::rmtree (Perl)', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "perl -e 'File::Path::rmtree(q{/var/data})'",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/rmtree|recursive|deletion/i);
  });

  it('denies eval() call', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "node -e \"eval('dangerous code')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/eval/i);
  });

  it('denies new Function()', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "node -e \"new Function('return 1')()\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/Function constructor/i);
  });

  it('denies bash -c with rm -rf', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'bash -c "rm -rf /tmp/data"',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/bash|destructive/i);
  });

  it('denies dash -c with rm -rf', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'dash -c "rm -rf /tmp/data"',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('allows node -e without destructive patterns', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: "node -e \"console.log('hello')\"",
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── #908: npm publish with additional patterns (deny) ─────────────────

  it('denies npm publish with --tag', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'npm publish --tag beta',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/dry.run/i);
  });

  it('denies npm publish with tagged version and extra flags', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'npm publish --tag latest --access public',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/dry.run/i);
  });

  it('denies npm publish scoped package', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'npm publish @scope/pkg',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/dry.run/i);
  });

  it('npm publish scoped package with --dry-run does not match deny rule', async () => {
    const input: HookInput = {
      tool: 'bash',
      command: 'npm publish @scope/pkg --dry-run',
    };
    const result = await destructiveCommandGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });
});