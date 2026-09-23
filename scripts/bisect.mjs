#!/usr/bin/env node

/**
 * Git bisect convenience script for CryptoDuels.
 *
 * Runs `git bisect run` with the worker test suite as the failure criterion.
 * When a bug is introduced by a recent commit, this script finds the first
 * bad commit automatically.
 *
 * Usage:
 *   # Start a bisect session
 *   npm run bisect start HEAD~50
 *
 *   # Mark known-bad and known-good commits
 *   npm run bisect bad <commit-hash>  # current (bad) commit
 *   npm run bisect good <commit-hash>  # known-good commit (e.g. main)
 *
 *   # Run the bisect
 *   npm run bisect run
 *
 * The script runs `pnpm --filter worker run test:run` as the test command.
 * A non-zero exit = bad commit; zero = good commit.
 *
 * See: systematic-debugging SKILL.md §git-bisect
 */

import { execSync } from 'child_process';
import { program } from 'commander';
import { spawnSync } from 'child_process';
import process from 'process';

const TEST_CMD = 'pnpm --filter worker run test:run';

program
  .description('Git bisect convenience script for CryptoDuels')
  .command('start', 'Start a bisect session (alias for git bisect start)')
  .command(
    'run',
    'Run the bisect test — executes ' + TEST_CMD,
  )
  .command(
    'status',
    'Show current bisect status',
  )
  .parse(process.argv);

const subcommand = process.argv[2];

if (subcommand === 'run') {
  console.log('Running bisect test:', TEST_CMD);
  const result = spawnSync('pnpm', ['--filter', 'worker', 'run', 'test:run'], {
    stdio: 'inherit',
  });
  process.exit(result.status ?? 1);
}

if (subcommand === 'status') {
  execSync('git bisect status', { stdio: 'inherit' });
  process.exit(0);
}

// Default: start a bisect session with known good/bad from args
const knownGood = process.argv[3];
if (knownGood) {
  console.log(`Starting bisect between ${knownGood} and HEAD`);
  execSync(`git bisect start`, { stdio: 'inherit' });
  execSync(`git bisect good ${knownGood}`, { stdio: 'inherit' });
  console.log('Marked', knownGood, 'as good. Now mark HEAD as bad with:');
  console.log('  git bisect bad');
} else {
  console.log('CryptoDuels git bisect helper');
  console.log('');
  console.log('Usage:');
  console.log('  node scripts/bisect.mjs start <good-commit>   # Start bisect with known good commit');
  console.log('  node scripts/bisect.mjs run                   # Run bisect test (worker tests)');
  console.log('  node scripts/bisect.mjs status                # Show bisect status');
  console.log('  git bisect good <commit>                      # Mark a commit as good');
  console.log('  git bisect bad                                # Mark current HEAD as bad');
  console.log('  git bisect reset                              # End bisect session');
  console.log('');
  console.log('The bisect test runs: pnpm --filter worker run test:run');
  process.exit(0);
}