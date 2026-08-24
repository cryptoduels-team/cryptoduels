#!/usr/bin/env node
/**
 * Git hooks installer wrapper.
 *
 * simple-git-hooks@2.x builds the hook dir as `<projectRoot>/.git/hooks`
 * (simple-git-hooks.js `_getHooksDirPath`). In a normal checkout that works
 * because `.git` is a directory. In a git worktree `.git` is a pointer FILE to
 * the main repo's gitdir, so that path cannot be mkdir'd -> ENOTDIR noise on
 * every `pnpm install` under Orca worktrees.
 *
 * Git resolves hooks for a worktree from the shared common dir
 * (`git rev-parse --git-path hooks`), where a normal checkout already installs
 * them. So in a worktree the hooks are already active and there is nothing to
 * write: we skip silently. In a normal checkout we delegate to the real CLI.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = process.cwd();
const gitRef = resolve(projectRoot, '.git');
const isWorktree = existsSync(gitRef) && !existsSync(resolve(gitRef, 'hooks'));

if (isWorktree) {
  // Hooks live in the common dir already; nothing to install here.
  process.exit(0);
}

const cliPath = resolve(projectRoot, 'node_modules', 'simple-git-hooks', 'cli.js');
const child = spawnSync(process.execPath, [cliPath, ...process.argv.slice(1)], {
  cwd: projectRoot,
  stdio: 'inherit',
});
if (child.error) {
  console.error(`[install-hooks] Failed to run ${cliPath}: ${child.error.message}`);
  process.exit(1);
}
process.exit(child.status ?? 1);