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
 *
 * When `.git` is absent (CI container, Docker build, exported snapshot) git
 * hooks are a dev-checkout convenience and the installer exits 0 with a warning
 * instead of failing the build.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = process.cwd();
const gitRef = resolve(projectRoot, '.git');
const hooksDir = resolve(gitRef, 'hooks');

// CI containers, Docker builds, or exported snapshots have no `.git`.
// Git hooks are a dev-checkout convenience and must never fail an install.
if (!existsSync(gitRef)) {
  console.warn('[install-hooks] No .git directory found — skipping git hooks installation.');
  process.exit(0);
}

const isWorktree = existsSync(gitRef) && !existsSync(hooksDir);

if (isWorktree) {
  // Hooks live in the common dir already; nothing to install here.
  process.exit(0);
}

// The hook list comes from package.json: one source of truth, so a newly wired
// hook cannot be installed-but-unverified.
const packageJson = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf8'));
const expectedHooks = Object.keys(packageJson['simple-git-hooks'] ?? {});
if (expectedHooks.length === 0) {
  console.error('[install-hooks] package.json declares no "simple-git-hooks" entries.');
  process.exit(1);
}

const cliPath = resolve(projectRoot, 'node_modules', 'simple-git-hooks', 'cli.js');
// Forward only real CLI arguments. simple-git-hooks reads argv[2] as a custom
// config path, so forwarding this script's own path (slice(1)) made it load the
// installer as the config, find no hook keys, and DELETE every installed hook
// while still printing success. slice(2) leaves argv[2] empty, so the hook
// config resolves from package.json as intended.
const child = spawnSync(process.execPath, [cliPath, ...process.argv.slice(2)], {
  cwd: projectRoot,
  stdio: 'inherit',
});
if (child.error) {
  console.error(`[install-hooks] Failed to run ${cliPath}: ${child.error.message}`);
  process.exit(1);
}
if (child.status !== 0) {
  process.exit(child.status ?? 1);
}

// The CLI reports success even when it installed nothing (or removed hooks), so
// trust the filesystem instead of its exit code.
const missing = expectedHooks.filter((hook) => !existsSync(resolve(hooksDir, hook)));
if (missing.length > 0) {
  console.error(
    `[install-hooks] Reported success but these hooks are not installed: ${missing.join(', ')}. ` +
      'Check the "simple-git-hooks" entry in package.json.',
  );
  process.exit(1);
}

process.exit(0);
