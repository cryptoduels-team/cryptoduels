import { registerHook } from '../lib/registry';
import { matchString, type Rule } from '../lib/patterns';
import type { HookConfig, HookInput, HookResult } from '../types';

const DESTRUCTIVE_RULES: Rule[] = [
  // 1. Root deletion: rm -rf /, rm -rf ~, rm -rf /*
  {
    pattern: /\brm\s+-rf?\s+(?:\/|\/~?|\/\*|~(?:\s|$))/,
    action: 'deny',
    message: 'Root filesystem deletion detected. This command is destructive and unrecoverable.',
  },

  // 2. Force push to main/master.
  // Anchored + bounded by separators + main/master as complete ref segment,
  // so chained commands and feature/main are not blocked.
  {
    pattern: /^(?=[^;&|]*--force)git\s+push\b[^;&|]*(?:(?<=origin\/)|(?<![\w/]))(?:main|master)(?![\w-])/,
    action: 'deny',
    message: 'Force push to protected branch (main/master) detected. Use a feature branch and PR instead.',
  },

  // 3. Hard reset on main/master (same anchoring/ref-segment rules)
  {
    pattern: /^git\s+reset\s+--hard\b[^;&|]*(?:(?<=origin\/)|(?<![\w/]))(?:main|master)(?![\w-])/,
    action: 'deny',
    message: 'Destructive git reset on protected branch detected. Use revert instead.',
  },

  // 4. Fork bombs
  {
    pattern: /:\(\s*\)\s*\{[^}]*:[|&][^}]*\};?\s*:/,
    action: 'deny',
    message: 'Fork bomb detected. This would crash your system by exhausting process resources.',
  },

  // 5. npm publish without --dry-run
  {
    pattern: /^npm\s+publish\b(?!.*--dry-run\b)/,
    action: 'deny',
    message: 'npm publish detected. Use --dry-run first to preview what would be published.',
  },

  // 6. node -e with destructive modules
  {
    pattern: /node\s+-[eep].*\b(?:rmSync|execSync|spawnSync|child_process)\b/,
    action: 'deny',
    message: 'Destructive eval detected. node -e with child_process/rmSync can delete files silently.',
  },

  // 7. DROP TABLE in inline SQL
  {
    pattern: /\bDROP\s+TABLE\s+\w+/i,
    action: 'deny',
    message: 'DROP TABLE detected in inline SQL. This is irreversible — use migrations instead.',
  },

  // 8. sh -c with destructive operations
  {
    pattern: /sh\s+-c\s+["'].*\b(?:rm\s+-rf|dd\s+if=|mkfs\.|>\/dev\/sda|of=\/dev\/sda)\b/i,
    action: 'deny',
    message: 'Destructive shell command detected. sh -c with disk wipe or root deletion is dangerous.',
  },

  // 9. python -c with destructive modules
  {
    pattern: /python\s+-c\s+["'].*\b(?:os\.(?:remove|unlink)|shutil\.rmtree|subprocess\s*(?:\.run|\.call|\.Popen))\b/i,
    action: 'deny',
    message: 'Destructive python eval detected. python -c with os.remove/shutil.rmtree can delete files silently.',
  },

  // 10. ruby -e with destructive operations
  {
    pattern: /ruby\s+-[eep]\s+["'].*\b(?:File\s*\.\s*(?:delete|unlink)|FileUtils\s*\.\s*rm_rf|system\s*\()/i,
    action: 'deny',
    message: 'Destructive ruby eval detected. ruby -e with File.delete/FileUtils.rm_rf can delete files silently.',
  },

  // 11. Node fs: rmdirSync, unlinkSync, renameSync
  {
    pattern: /\b(?:fs\.)?(?:rmdirSync|unlinkSync|renameSync)\s*\(/,
    action: 'deny',
    message: 'Synchronous file system mutation detected. rmdirSync/unlinkSync/renameSync can delete or rename files unexpectedly.',
  },

  // 12. writeFileSync targeting .env files
  {
    pattern: /writeFileSync.*\.env/i,
    action: 'deny',
    message: 'writeFileSync targeting .env file detected. Modifying environment files programmatically is dangerous.',
  },

  // 13. Python: os.unlink, pathlib unlink
  {
    pattern: /(?:os\.unlink|pathlib.*\.unlink)\s*\(/,
    action: 'deny',
    message: 'Python file deletion detected. os.unlink/pathlib.unlink removes files without confirmation.',
  },

  // 14. Python: os.system, os.popen
  {
    pattern: /(?:os\.system|os\.popen)\s*\(/,
    action: 'deny',
    message: 'Python shell execution detected. os.system/os.popen can execute arbitrary system commands.',
  },

  // 15. Python: File::Path::rmtree (Perl)
  {
    pattern: /File::Path\s*::\s*rmtree\s*\(/,
    action: 'deny',
    message: 'Perl recursive directory deletion detected. File::Path::rmtree is irreversible.',
  },

  // 16. eval() inside inline node/bun execution (`node -e "eval(...)"`).
  //     Scoped to inline executors so legitimate eval() in shell/git
  //     commands (e.g. `git commit -m "eval(1+1)"`) is not a false
  //     positive. Static-content eval() in edited files is already
  //     covered by secrets-guard (pre-edit, dynamic-content only).
  {
    pattern:
      /\b(?:node|bun|tsx)\s+(?:-e|--eval|--input-type)\s*["'][^"']*\beval\s*\(/i,
    action: 'deny',
    message: 'eval() in inline node/bun execution detected. This is a security risk — use safe alternatives.',
  },

  // 17. Function constructor (JS/TS)
  {
    pattern: /\bnew\s+Function\s*\(/,
    action: 'deny',
    message: 'Function constructor detected. Equivalent to eval — use safe alternatives.',
  },

  // 18. bash -c and dash -c with destructive ops
  {
    pattern: /\b(?:bash|dash)\s+-c\s+["'].*\b(?:rm\s+-rf|dd\s+if=|mkfs\.|>\/dev\/sda)\b/i,
    action: 'deny',
    message: 'Destructive bash/dash command detected. bash -c with disk wipe or root deletion is dangerous.',
  },
];

function check(input: HookInput): HookResult {
  const command = input.command ?? '';
  if (!command) return { action: 'allow' };

  const result = matchString(command, DESTRUCTIVE_RULES);
  return result ?? { action: 'allow' };
}

export const destructiveCommandGuardHook: HookConfig = {
  name: 'destructive-command-guard',
  events: ['pre-bash'],
  hook: check,
  isSecurityGuard: true,
};

registerHook(destructiveCommandGuardHook);

