#!/usr/bin/env node
// Run Cucumber BDD specs with tsx loader for TypeScript step definitions.
// Pass through CI flags: --tags, --format, --dry-run, --parallel, etc.
// Cucumber 13 requires --import tsx + --require-module tsx on CLI for TS support.

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')

// CLI overrides (tags, format, dry-run, parallel, etc.)
const cliArgs = process.argv.slice(2)

const result = spawnSync(
  'node',
  [
    '--import', 'tsx',
    'node_modules/@cucumber/cucumber/bin/cucumber.js',
    '--require', 'specs/support/**/*.ts',
    '--require', 'specs/step-definitions/**/*.ts',
    '--require', 'apps/worker/tests/bdd-helpers.ts',
    'specs/features/**/*.feature',
    ...cliArgs,
  ],
  { cwd: root, stdio: 'inherit' }
)

process.exit(result.status ?? 1)